import {randomBytes,createHash} from 'node:crypto';
import {sendAccountMail} from './account-mail.mjs';
const sha=v=>createHash('sha256').update(v).digest('hex');
export function sendVerification(email,token,config,send=fetch){return sendAccountMail(email,token,config,'verification',send);}
export async function issueVerification(prisma,email,config){
 const issued=await prisma.$transaction(async tx=>{
  const candidate=await tx.user.findUnique({where:{email},select:{id:true}});
  if(!candidate)return null;
  await tx.$queryRaw`SELECT id FROM users WHERE id=${candidate.id}::uuid FOR UPDATE`;
  const user=await tx.user.findFirst({where:{id:candidate.id,email,status:'active',emailVerifiedAt:null,roles:{some:{revokedAt:null,role:{name:'student'}},none:{revokedAt:null,role:{name:{not:'student'}}}}},select:{id:true}});
  if(!user)return null;
  const now=new Date();
  if(await tx.verificationToken.findFirst({where:{userId:user.id,createdAt:{gt:new Date(now.getTime()-60000)}},select:{id:true}}))return null;
  // Invalidate previous active tokens before issuing a fresh one.
  await tx.verificationToken.updateMany({where:{userId:user.id,usedAt:null},data:{usedAt:now}});
  const token=randomBytes(32).toString('hex');
  const record=await tx.verificationToken.create({data:{userId:user.id,tokenHash:sha(token),expiresAt:new Date(now.getTime()+3600000)}});
  return {id:record.id,token};
 });
 if(!issued)return;
 try{await sendVerification(email,issued.token,config);}
 catch{
  // Permit a later resend; never verify an account on delivery failure.
  await prisma.verificationToken.updateMany({where:{id:issued.id,usedAt:null},data:{usedAt:new Date()}});
  throw Error('Verification delivery unavailable');
 }
}
