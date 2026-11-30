import {randomInt,randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import {sendAccountMail} from './account-mail.mjs';
const hash=(secret,id,email,code)=>createHmac('sha256',secret).update(JSON.stringify(['verify-v2',id,email,code])).digest('hex');
const student={status:'active',emailVerifiedAt:null,roles:{some:{revokedAt:null,role:{name:'student'}},none:{revokedAt:null,role:{name:{not:'student'}}}}};
export function sendVerification(email,code,config,send=fetch,requestId=randomUUID()){return sendAccountMail(email,code,config,'verification',send,requestId);}
export async function issueVerification(db,email,cfg,send=sendVerification){
 const issued=await db.$transaction(async tx=>{
  const candidate=await tx.user.findUnique({where:{email},select:{id:true}});
  if(!candidate)return null;
  await tx.$queryRaw`SELECT id FROM users WHERE id=${candidate.id}::uuid FOR UPDATE`;
  const u=await tx.user.findFirst({where:{id:candidate.id,email,...student},select:{id:true}});
  if(!u)return null;
  const now=new Date();
  if(await tx.verificationToken.findFirst({where:{userId:u.id,createdAt:{gt:new Date(now.getTime()-60000)}},select:{id:true}}))return null;
  await tx.verificationToken.updateMany({where:{userId:u.id,usedAt:null},data:{usedAt:now}});
  const id=randomUUID(),code=String(randomInt(1000000)).padStart(6,'0');
  await tx.verificationToken.create({data:{id,userId:u.id,tokenHash:hash(cfg.otpSecret,id,email,code),expiresAt:new Date(now.getTime()+600000),otpVersion:2}});
  return {id,code};
 });
 if(!issued)return;
 try{await send(email,issued.code,cfg,fetch,issued.id);}
 catch{await db.verificationToken.updateMany({where:{id:issued.id,usedAt:null},data:{usedAt:new Date()}});throw Error('Verification delivery unavailable');}
}
export async function consumeVerification(db,email,code,cfg){
 if(typeof email!=='string'||typeof code!=='string'||!/^\d{6}$/.test(code))return false;
 return db.$transaction(async tx=>{
  const candidate=await tx.user.findUnique({where:{email},select:{id:true}});
  if(!candidate)return false;
  await tx.$queryRaw`SELECT id FROM users WHERE id=${candidate.id}::uuid FOR UPDATE`;
  const u=await tx.user.findFirst({where:{id:candidate.id,email,...student},select:{id:true}});
  if(!u)return false;
  const now=new Date();
  const r=await tx.verificationToken.findFirst({where:{userId:u.id,otpVersion:2,usedAt:null,expiresAt:{gt:now},failedAttempts:{lt:5}},orderBy:[{createdAt:'desc'},{id:'desc'}]});
  if(!r)return false;
  const equal=timingSafeEqual(Buffer.from(r.tokenHash,'hex'),Buffer.from(hash(cfg.otpSecret,r.id,email,code),'hex'));
  if(!equal){await tx.verificationToken.update({where:{id:r.id},data:{failedAttempts:{increment:1},...(r.failedAttempts>=4?{usedAt:now}:{})}});return false;}
  await tx.verificationToken.updateMany({where:{userId:u.id,usedAt:null},data:{usedAt:now}});
  await tx.user.update({where:{id:u.id},data:{emailVerifiedAt:now}});
  return true;
 });
}
