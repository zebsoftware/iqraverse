import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
const [action,actorEmail,targetEmail,evidence,confirm,...extra]=process.argv.slice(2);
if(!['attest','revoke'].includes(action)||!actorEmail||!targetEmail||actorEmail.toLowerCase()===targetEmail.toLowerCase()||!evidence||evidence.trim().length<20||evidence.length>500||confirm!=='--confirm-actual-identity-review'||extra.length)throw Error('Usage: attest|revoke <verified-admin> <other-admin> "<actual identity evidence reference>" --confirm-actual-identity-review');
if(process.env.NODE_ENV!=='production'||process.env.RAILWAY_HEALTH_ONLY!=='1'||process.env.RAILWAY_ENVIRONMENT_NAME!=='production'||!process.env.DATABASE_URL)throw Error('Restricted Railway production required');
const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
try{
 const result=await db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(37123001)`;
  const base={status:'active',roles:{some:{revokedAt:null,role:{name:'admin'}}}};
  const actor=await tx.user.findFirst({where:{...base,email:actorEmail.toLowerCase(),emailVerifiedAt:{not:null}}});
  const target=await tx.user.findFirst({where:{...base,email:targetEmail.toLowerCase()}});
  if(!actor||!target)throw Error('Existing active administrators and email-verified operator required');
  await tx.auditEvent.create({data:{actorId:actor.id,targetId:target.id,targetType:'user',action:'admin.identity.'+action,evidenceReference:evidence.trim()}});
  return {action,target:target.email,emailVerifiedAt:target.emailVerifiedAt,scope:'offline content administration only'};
 },{isolationLevel:'Serializable'});
 console.log(JSON.stringify(result,null,2));
}finally{await db.$disconnect();}
