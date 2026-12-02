import {Controller,Post,Get,Patch,Req,Res,HttpCode,Inject,HttpException} from '@nestjs/common';
import {AuthService} from './auth.service.js';
import {VerificationService} from './verification.service.js';
import {PrismaService} from '../prisma/prisma.service.js';
import {studentConfig,studentRoute,requestTransport,passwordEmailAllowed} from './student-release-policy.mjs';
import {sessionPresentation} from './production-auth-policy.mjs';
import {refreshInput,REFRESH_COOKIE,COOKIE_OPTIONS} from './web-refresh-credential.mjs';
import {takeAuthBudget} from './production-rate.mjs';
import {issueVerification,consumeVerification} from './production-verification.mjs';
import {requestReset,consumeReset} from './password-recovery.mjs';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {verifyGoogleToken} from './google-identity.mjs';
const err=(status,code,message)=>new HttpException({code,message},status);
const emailSchema=z.string().trim().toLowerCase().max(254).pipe(z.email());
const password=z.string().min(8).max(1024);
const token=z.string().regex(/^[a-f0-9]{64}$/);
const schemas={register:z.object({email:emailSchema,password,displayName:z.string().trim().min(1).max(200)}).strict(),login:z.object({email:emailSchema,password}).strict(),'verify-email':z.object({email:emailSchema,code:z.string().regex(/^\d{6}$/)}).strict(),'resend-verification':z.object({email:emailSchema}).strict(),'forgot-password':z.object({email:emailSchema}).strict(),'reset-password':z.object({token,password:z.string().min(12).max(1024)}).strict()};
function present(s,kind,res){
 const remaining=Math.min(7*24*60*60*1000,s.familyExpiresAt.getTime()-Date.now());
 const p=sessionPresentation(s,s.transport,kind,remaining);
 if(p.cookie)res.cookie(p.cookie.name,p.cookie.value,p.cookie.options);
 return p.body;
}
export class ProductionStudentAuthController {
 constructor(auth,verify,prisma){this.auth=auth;this.verify=verify;this.prisma=prisma;}
 async access(req,kind=req.studentTransport){
  const m=/^Bearer ([^\s]+)$/i.exec(req.headers.authorization||'');
  if(!m||!['web','native'].includes(kind))throw err(401,'UNAUTHENTICATED','Invalid session');
  const a=await this.auth.validateAccessToken(m[1]);
  if(a.transport!==kind)throw err(401,'UNAUTHENTICATED','Invalid session');
  return a;
 }
 async input(req,operation){
  const cfg=studentConfig(),kind=requestTransport(req.method,req.headers,cfg);
  if(!kind||kind!==req.studentTransport||studentRoute(req.method,req.path,req.headers,cfg)!=='auth')throw err(403,'TRANSPORT_DENIED','Transport denied');
  const refreshing=['refresh','logout'].includes(operation);
  const credential=refreshing?refreshInput(kind,req.body,req.headers.cookie):null;
  const parsed=refreshing?null:schemas[operation].safeParse(req.body);
  const body=parsed?.success?parsed.data:null;
  const identity=credential??body?.email??body?.token;
  if(!await takeAuthBudget(this.prisma,operation,identity,cfg.rateSecret))throw err(429,'RATE_LIMITED','Too many requests');
  if(refreshing){
   if(!credential)throw err(401,'UNAUTHENTICATED','Invalid refresh credential');
   return {credential,cfg,kind};
  }
  if(!body)throw err(400,'VALIDATION_ERROR','Invalid request');
  if(body.email&&!passwordEmailAllowed(body.email))throw err(403,'FORBIDDEN','Account not enabled');
  if(cfg.mailTestRecipient&&body.email&&body.email!==cfg.mailTestRecipient&&operation==='register')throw err(503,'SERVICE_UNAVAILABLE','Registration email unavailable');
  return {body,cfg,kind};
 }
 async register(req){
  const {body,cfg}=await this.input(req,'register');
  const user=await this.auth.register(body);
  try{await issueVerification(this.prisma,user.email,cfg);}catch{throw err(503,'SERVICE_UNAVAILABLE','Verification delivery unavailable; request resend');}
  return user;
 }
 async google(req,res){
  const cfg=studentConfig(),kind=requestTransport(req.method,req.headers,cfg);
  if(!cfg.googleEnabled||!kind||kind!==req.studentTransport||studentRoute(req.method,req.path,req.headers,cfg)!=='auth')throw err(403,'TRANSPORT_DENIED','Transport denied');
  if(!await takeAuthBudget(this.prisma,'google',null,cfg.rateSecret))throw err(429,'RATE_LIMITED','Too many requests');
  const parsed=z.object({idToken:z.string().min(100).max(8192),password:password.optional()}).strict().safeParse(req.body);
  if(!parsed.success)throw err(400,'VALIDATION_ERROR','Invalid request');
  let identity;try{identity=await verifyGoogleToken(parsed.data.idToken,cfg.googleClientId);}catch(e){if(e.code==='GOOGLE_UNAVAILABLE')throw err(503,'SERVICE_UNAVAILABLE','Google unavailable');throw err(401,'INVALID_TOKEN','Invalid Google token');}
  if(!await takeAuthBudget(this.prisma,'google-account',identity.sub,cfg.rateSecret))throw err(429,'RATE_LIMITED','Too many requests');
  return present(await this.auth.googleLogin(identity,parsed.data.password,kind),kind,res);
 }
 async login(req,res){const {body,kind}=await this.input(req,'login');return present(await this.auth.login(body,kind),kind,res);}
 async refresh(req,res){const {credential,kind}=await this.input(req,'refresh');return present(await this.auth.refresh(credential,kind),kind,res);}
 async resend(req){
  const {body,cfg}=await this.input(req,'resend-verification');
  // Generic outward response; provider timing is not asserted to be indistinguishable.
  try{await issueVerification(this.prisma,body.email,cfg);}catch{}
  return {message:'If verification is required, an email will be sent'};
 }
 async forgotPassword(req){const {body,cfg}=await this.input(req,'forgot-password');try{await requestReset(this.prisma,body.email,cfg);}catch{}return {message:'If the account is eligible, a recovery email will be sent'};}
 async resetPassword(req){const {body}=await this.input(req,'reset-password');if(!await consumeReset(this.prisma,body.token,body.password))throw err(400,'VALIDATION_ERROR','Invalid or expired reset token');return {message:'Password reset successfully'};}
 async verifyEmail(req){const {body,cfg}=await this.input(req,'verify-email');if(!await consumeVerification(this.prisma,body.email,body.code,cfg))throw err(400,'INVALID_TOKEN','Invalid or expired verification code');return {message:'Email verified successfully'};}
 async logout(req,res){
  const {credential,kind}=await this.input(req,'logout'),a=await this.access(req,kind),hash=createHash('sha256').update(credential).digest('hex');
  await this.prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM users WHERE id=${a.user.id}::uuid FOR UPDATE`;
   await tx.$queryRaw`SELECT id FROM auth_session_families WHERE id=${a.familyId}::uuid FOR UPDATE`;
   const record=await tx.refreshSession.findUnique({where:{tokenHash:hash},include:{family:true}});
   const now=new Date();
   if(!record||record.familyId!==a.familyId||record.family.userId!==a.user.id||record.family.transport!==kind||record.rotatedAt||record.revokedAt||record.family.revokedAt||record.expiresAt<=now||record.family.expiresAt<=now)throw err(401,'UNAUTHENTICATED','Invalid session');
   await tx.authSessionFamily.update({where:{id:a.familyId},data:{revokedAt:now}});
  });
  if(kind==='web')res.clearCookie(REFRESH_COOKIE,COOKIE_OPTIONS);
  return {message:'Logged out successfully'};
 }
 async me(req){return (await this.access(req)).user;}
 async capabilities(req){await this.access(req);const c=studentConfig();return {catalog:c.catalog,learning:c.learning,practice:c.practice,mock:c.assessments,registration:c.registration,googleSignIn:c.googleEnabled,mockRecovery:c.assessments?'finalize_saved_answers':null};}
 async updateMe(req){const a=await this.access(req);const parsed=z.object({displayName:z.string().trim().min(1).max(200)}).strict().safeParse(req.body);if(!parsed.success)throw err(400,'VALIDATION_ERROR','Invalid profile');return this.prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM users WHERE id=${a.user.id}::uuid FOR UPDATE`;const f=await tx.authSessionFamily.findFirst({where:{id:a.familyId,userId:a.user.id,revokedAt:null,expiresAt:{gt:new Date()}}});if(!f)throw err(401,'UNAUTHENTICATED','Invalid session');await tx.profile.update({where:{userId:a.user.id},data:{displayName:parsed.data.displayName}});return {...a.user,displayName:parsed.data.displayName};});}
}
Controller()(ProductionStudentAuthController);
Inject(AuthService)(ProductionStudentAuthController,undefined,0);Inject(VerificationService)(ProductionStudentAuthController,undefined,1);Inject(PrismaService)(ProductionStudentAuthController,undefined,2);
for(const [method,path,status] of [['register','register',201],['login','login',200],['google','google',200],['refresh','refresh',200],['logout','logout',200],['verifyEmail','verify-email',200],['resend','resend-verification',200],['forgotPassword','forgot-password',200],['resetPassword','reset-password',200]]){
 const p=ProductionStudentAuthController.prototype,d=Object.getOwnPropertyDescriptor(p,method);
 Post('auth/'+path)(p,method,d);HttpCode(status)(p,method,d);Req()(p,method,0);
 if(['login','google','refresh','logout'].includes(method))Res({passthrough:true})(p,method,1);
}
const p=ProductionStudentAuthController.prototype,d=Object.getOwnPropertyDescriptor(p,'me');Get('me')(p,'me',d);Req()(p,'me',0);

for(const [name,path,verb] of [['capabilities','capabilities',Get],['updateMe','me',Patch]]){const p=ProductionStudentAuthController.prototype,d=Object.getOwnPropertyDescriptor(p,name);verb(path)(p,name,d);Req()(p,name,0);}
