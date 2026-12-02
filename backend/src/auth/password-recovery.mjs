import {randomBytes,createHash} from 'node:crypto';
import * as argon2 from 'argon2';
import {sendAccountMail} from './account-mail.mjs';
const sha=v=>createHash('sha256').update(v).digest('hex');
const eligible={passwordEnabled:true,status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'student'}},none:{revokedAt:null,role:{name:{not:'student'}}}}};
export async function requestReset(db,email,cfg,send=sendAccountMail){
 const issued=await db.$transaction(async tx=>{
  const candidate=await tx.user.findUnique({where:{email},select:{id:true}});
  if(!candidate)return null;
  await tx.$queryRaw`SELECT id FROM users WHERE id=${candidate.id}::uuid FOR UPDATE`;
  const user=await tx.user.findFirst({where:{id:candidate.id,email,...eligible},select:{id:true}});
  if(!user)return null;
  const now=new Date();
  if(await tx.resetToken.findFirst({where:{userId:user.id,createdAt:{gt:new Date(now.getTime()-60000)}},select:{id:true}}))return null;
  await tx.resetToken.updateMany({where:{userId:user.id,usedAt:null},data:{usedAt:now}});
  const token=randomBytes(32).toString('hex');
  const record=await tx.resetToken.create({data:{userId:user.id,tokenHash:sha(token),expiresAt:new Date(now.getTime()+1800000)}});
  return {id:record.id,token};
 });
 if(!issued)return;
 try{await send(email,issued.token,cfg,'password-reset');}
 catch{await db.resetToken.updateMany({where:{id:issued.id,usedAt:null},data:{usedAt:new Date()}});throw Error('Password recovery email unavailable');}
}
export async function consumeReset(db,token,password,hashPassword=p=>argon2.hash(p,{type:argon2.argon2id})){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||typeof password!=='string'||password.length<12||password.length>1024)return false;
 const tokenHash=sha(token);
 const candidate=await db.resetToken.findUnique({where:{tokenHash},select:{userId:true,usedAt:true,expiresAt:true}});
 if(!candidate||candidate.usedAt||candidate.expiresAt<=new Date())return false;
 const passwordHash=await hashPassword(password);
 return db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM users WHERE id=${candidate.userId}::uuid FOR UPDATE`;
  const now=new Date();
  const user=await tx.user.findFirst({where:{id:candidate.userId,...eligible},select:{id:true}});
  if(!user)return false;
  const used=await tx.resetToken.updateMany({where:{tokenHash,userId:user.id,usedAt:null,expiresAt:{gt:now}},data:{usedAt:now}});
  if(used.count!==1)return false;
  await tx.user.update({where:{id:user.id},data:{passwordHash}});
  await tx.resetToken.updateMany({where:{userId:user.id,usedAt:null},data:{usedAt:now}});
  // All sessions revoked. No token returned and no automatic login.
  await tx.authSessionFamily.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:now}});
  return true;
 });
}
