// Authorize source reuse separately from individual answer verification.
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
const [email,evidence,confirm,...rest]=process.argv.slice(2);
if(process.env.NODE_ENV!=='production'||process.env.RAILWAY_HEALTH_ONLY!=='1'||process.env.RAILWAY_ENVIRONMENT_NAME!=='production'||!email||!evidence||evidence.trim().length<20||evidence.length>500||confirm!=='--confirm-actual-reuse-rights'||rest.length)throw Error('Restricted production and actual source permission reference required');
const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
try{
 console.log(await db.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(37123001)`;
 const actor=await tx.user.findFirst({where:{email:email.toLowerCase(),status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'admin'}}}}});
 if(!actor)throw Error('Verified administrator required');
 const batch=await tx.importBatch.findUnique({where:{id:'5f080a08-7760-4685-a4f1-0f576173b7bd'},include:{source:true}});
 if(!batch||batch.status!=='completed'||batch.parserVersion!=='private-raw-v1'||batch.source.code!=='NSCT_PREP_2026_PRIVATE_STAGING'||batch.source.checksum!==batch.inputChecksum)throw Error('Unexpected staging source');
 if(batch.source.rightsStatus==='authorized'){if(batch.source.rightsEvidence!==evidence||batch.source.reviewedById!==actor.id)throw Error('Existing authorization differs');return {alreadyAuthorized:true};}
 if(batch.source.rightsStatus!=='pending')throw Error('Source not pending');
 await tx.source.update({where:{id:batch.sourceId},data:{rightsStatus:'authorized',rightsEvidence:evidence,reviewedAt:new Date(),reviewedById:actor.id}});
 await tx.auditEvent.create({data:{actorId:actor.id,action:'authorize_provisional_source',targetType:'source',targetId:batch.sourceId,evidenceReference:evidence}});
 return {sourceAuthorized:true,individualQuestionsApproved:false};
 },{isolationLevel:'Serializable'}));
}finally{await db.$disconnect();}
