// Shared transaction-scoped access check for answer-revealing non-mock activities.
export function fail(code,message){throw Object.assign(new Error(message),{code});}
export function uuid(x){return typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);}
export async function withStudyAccess(prisma,auth,fn){
 const userId=auth?.user?.id, familyId=auth?.familyId;
 if(!uuid(userId)||!uuid(familyId))fail('UNAUTHENTICATED','Access token required');
 return prisma.$transaction(async tx=>{
  const rows=await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  if(!rows.length)fail('UNAUTHENTICATED','Account unavailable');
  await tx.$queryRaw`SELECT id FROM auth_session_families WHERE id = ${familyId}::uuid FOR UPDATE`;
  const family=await tx.authSessionFamily.findFirst({where:{id:familyId,userId,revokedAt:null,expiresAt:{gt:new Date()},user:{status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null}}}},select:{id:true,transport:true}});
  if(!family||(process.env.NODE_ENV==='production'&&!['web','native'].includes(family.transport)))fail('UNAUTHENTICATED','Session unavailable');
  // Fail closed for mock conflicts, including expired-but-unfinalized mocks; mock engine handles expiry later.
  if(await tx.attempt.findFirst({where:{userId,mode:'mock',status:'active'},select:{id:true}}))fail('ACTIVE_SECURE_MOCK','Finish secure mock first');
  return fn(tx,userId,familyId);
 },{timeout:15000});
}
