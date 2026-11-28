import { Controller, Post, Get, HttpCode, Req, Res, Inject, HttpException, UnauthorizedException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader, ApiBody } from '@nestjs/swagger';
import { createHash } from 'node:crypto';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { transport, refreshCredential, sessionResponse, COOKIE, COOKIE_OPTIONS, TransportError } from './local-auth-transport.mjs';
const unauth=()=>new UnauthorizedException({code:'UNAUTHENTICATED',message:'Invalid session'});
function translate(e){if(e instanceof TransportError)throw new HttpException({code:e.code,message:e.message},e.status);throw e;}
async function access(auth,req){const m=/^Bearer ([^\s]+)$/i.exec(req.headers.authorization||'');if(!m)throw unauth();return auth.validateAccessToken(m[1]);}
function noCache(res){res.setHeader('Cache-Control','no-store');}
export class LocalAuthController {
  constructor(auth,prisma){this.auth=auth;this.prisma=prisma;}
  async login(req,res){noCache(res);try{const kind=transport(req);const body=req.body;if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['email','password'].includes(k))||typeof body.email!=='string'||typeof body.password!=='string'||body.email.length>254||body.password.length>1024)throw new TransportError(400,'VALIDATION_ERROR','Invalid login data');return sessionResponse(await this.auth.login(body),kind,res);}catch(e){translate(e);}}
  async refresh(req,res){noCache(res);try{const kind=transport(req);return sessionResponse(await this.auth.refresh(refreshCredential(req,kind)),kind,res);}catch(e){translate(e);}}
  async logout(req,res){noCache(res);try{
    const kind=transport(req), token=refreshCredential(req,kind), actor=await access(this.auth,req);
    const tokenHash=createHash('sha256').update(token).digest('hex');
    await this.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM auth_session_families WHERE id = ${actor.familyId}::uuid FOR UPDATE`;
      const record=await tx.refreshSession.findUnique({where:{tokenHash},include:{family:true}});
      if(!record||record.familyId!==actor.familyId||record.family.userId!==actor.user.id||record.rotatedAt||record.revokedAt||record.family.revokedAt||record.expiresAt<=new Date()||record.family.expiresAt<=new Date())throw unauth();
      await tx.authSessionFamily.update({where:{id:actor.familyId},data:{revokedAt:new Date()}});
    });
    if(kind==='web')res.clearCookie(COOKIE,COOKIE_OPTIONS);
    return {message:'Logged out successfully'};
  }catch(e){translate(e);}}
}
Controller('auth')(LocalAuthController);ApiTags('Auth — local development')(LocalAuthController);
Inject(AuthService)(LocalAuthController,undefined,0);Inject(PrismaService)(LocalAuthController,undefined,1);
for(const name of ['login','refresh','logout']){
  const p=LocalAuthController.prototype,d=Object.getOwnPropertyDescriptor(p,name);
  Post(name)(p,name,d);HttpCode(200)(p,name,d);Req()(p,name,0);Res({passthrough:true})(p,name,1);
  ApiOperation({summary:`Local development ${name}`})(p,name,d);
  ApiHeader({name:'X-IqraVerse-Client',required:true,description:'web or native (local only)'})(p,name,d);
  ApiBody({schema:name==='login'?{type:'object',required:['email','password'],properties:{email:{type:'string'},password:{type:'string'}}}:{type:'object',properties:{refreshToken:{type:'string',description:'Native only'}}}})(p,name,d);
  if(name==='logout')ApiBearerAuth()(p,name,d);
}
export class MeController {constructor(auth){this.auth=auth;}async me(req,res){noCache(res);return (await access(this.auth,req)).user;}}
Controller('me')(MeController);ApiTags('Auth')(MeController);Inject(AuthService)(MeController,undefined,0);
const p=MeController.prototype,d=Object.getOwnPropertyDescriptor(p,'me');Get()(p,'me',d);Req()(p,'me',0);Res({passthrough:true})(p,'me',1);ApiBearerAuth()(p,'me',d);
