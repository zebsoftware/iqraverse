import {Controller,Post,Get,Req,HttpCode,Inject,HttpException} from '@nestjs/common';
import {AuthService} from './auth.service.js';
import {VerificationService} from './verification.service.js';
import {PrismaService} from '../prisma/prisma.service.js';
import {studentConfig,studentRoute} from './student-release-policy.mjs';
import {takeAuthBudget} from './production-rate.mjs';
import {issueVerification} from './production-verification.mjs';
import {createHash} from 'node:crypto';
import {z} from 'zod';
const err=(status,code,message)=>new HttpException({code,message},status);
const emailSchema=z.string().trim().toLowerCase().max(254).pipe(z.email());
const password=z.string().min(8).max(1024);
const token=z.string().regex(/^[a-f0-9]{64}$/);
const schemas={register:z.object({email:emailSchema,password,displayName:z.string().trim().min(1).max(200)}).strict(),login:z.object({email:emailSchema,password}).strict(),refresh:z.object({refreshToken:token}).strict(),logout:z.object({refreshToken:token}).strict(),'verify-email':z.object({token}).strict(),'resend-verification':z.object({email:emailSchema}).strict()};
const nativeSession=s=>({accessToken:s.accessToken,refreshToken:s.refreshToken,expiresIn:s.expiresIn,user:s.user});
export class ProductionStudentAuthController {
 constructor(auth,verify,prisma){this.auth=auth;this.verify=verify;this.prisma=prisma;}
 async access(req){const m=/^Bearer ([^\s]+)$/i.exec(req.headers.authorization||'');if(!m)throw err(401,'UNAUTHENTICATED','Invalid session');const a=await this.auth.validateAccessToken(m[1]);if(a.transport!=='native')throw err(401,'UNAUTHENTICATED','Invalid session');return a;}
 async input(req,operation){
  const cfg=studentConfig();
  if(studentRoute(req.method,req.path,req.headers,cfg)!=='auth')throw err(403,'TRANSPORT_DENIED','Transport denied');
  const parsed=schemas[operation].safeParse(req.body);
  const body=parsed.success?parsed.data:null;
  const identity=body?.email??body?.refreshToken??body?.token;
  if(!await takeAuthBudget(this.prisma,operation,identity,cfg.rateSecret))throw err(429,'RATE_LIMITED','Too many requests');
  if(!body)throw err(400,'VALIDATION_ERROR','Invalid request');
  return {body,cfg};
 }
 async register(req){
  const {body,cfg}=await this.input(req,'register');
  const user=await this.auth.register(body);
  try{await issueVerification(this.prisma,user.email,cfg);}catch{throw err(503,'SERVICE_UNAVAILABLE','Verification delivery unavailable; request resend');}
  return user;
 }
 async login(req){const {body}=await this.input(req,'login');return nativeSession(await this.auth.login(body,'native'));}
 async refresh(req){const {body}=await this.input(req,'refresh');return nativeSession(await this.auth.refresh(body.refreshToken,'native'));}
 async resend(req){
  const {body,cfg}=await this.input(req,'resend-verification');
  // Same outward response for missing, verified, cooldown and delivery-failure accounts.
  try{await issueVerification(this.prisma,body.email,cfg);}catch{}
  return {message:'If verification is required, an email will be sent'};
 }
 async verifyEmail(req){const {body}=await this.input(req,'verify-email');return this.verify.verifyToken(body.token);}
 async logout(req){
  const {body}=await this.input(req,'logout'),a=await this.access(req),hash=createHash('sha256').update(body.refreshToken).digest('hex');
  await this.prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM users WHERE id=${a.user.id}::uuid FOR UPDATE`;
   await tx.$queryRaw`SELECT id FROM auth_session_families WHERE id=${a.familyId}::uuid FOR UPDATE`;
   const record=await tx.refreshSession.findUnique({where:{tokenHash:hash},include:{family:true}});
   const now=new Date();
   if(!record||record.familyId!==a.familyId||record.family.userId!==a.user.id||record.family.transport!=='native'||record.rotatedAt||record.revokedAt||record.family.revokedAt||record.expiresAt<=now||record.family.expiresAt<=now)throw err(401,'UNAUTHENTICATED','Invalid session');
   await tx.authSessionFamily.update({where:{id:a.familyId},data:{revokedAt:now}});
  });
  return {message:'Logged out successfully'};
 }
 async me(req){return (await this.access(req)).user;}
}
Controller()(ProductionStudentAuthController);
Inject(AuthService)(ProductionStudentAuthController,undefined,0);Inject(VerificationService)(ProductionStudentAuthController,undefined,1);Inject(PrismaService)(ProductionStudentAuthController,undefined,2);
for(const [method,path,status] of [['register','register',201],['login','login',200],['refresh','refresh',200],['logout','logout',200],['verifyEmail','verify-email',200],['resend','resend-verification',200]]){
 const p=ProductionStudentAuthController.prototype,d=Object.getOwnPropertyDescriptor(p,method);
 Post('auth/'+path)(p,method,d);HttpCode(status)(p,method,d);Req()(p,method,0);
}
const p=ProductionStudentAuthController.prototype,d=Object.getOwnPropertyDescriptor(p,'me');Get('me')(p,'me',d);Req()(p,'me',0);
