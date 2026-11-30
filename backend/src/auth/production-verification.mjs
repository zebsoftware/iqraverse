import {randomBytes,createHash} from 'node:crypto';
const sha=v=>createHash('sha256').update(v).digest('hex');
export async function sendVerification(email,token,config,send=fetch){
 const response=await send('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+config.mailKey,'Content-Type':'application/json','Idempotency-Key':'iqraverse-verification-'+sha(token)},body:JSON.stringify({from:config.emailFrom,to:[email],subject:'Verify your IqraVerse email',text:'If you just registered for IqraVerse, enter this one-time token in the application within one hour. Do not share it with anyone. If you did not register, ignore this email.\n\n'+token})});
 // Do not log provider response, API key, recipient or token.
 if(!response.ok)throw Error('Verification delivery unavailable');
}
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
