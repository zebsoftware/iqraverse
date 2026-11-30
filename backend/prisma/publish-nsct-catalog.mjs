// Publish only the curriculum, independently of question and mock readiness.
import {NSCT_QUOTAS} from '../src/attempts/nsct-mock-production-core.mjs';
import {pathToFileURL} from 'node:url';
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
export async function publishCatalog(tx,{apply,email,evidence}){
 check(typeof email==='string'&&email.trim().length>3&&typeof evidence==='string'&&evidence.trim().length>=10&&evidence.length<=500,'Explicit operator identity and review evidence required');
 await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(37123001)`;
 const s=await tx.syllabusVersion.findFirst({where:{edition:'annexure-a-v1',variant:{code:'IT_GRADUATES',exam:{code:'NSCT'}}},include:{variant:{include:{exam:true}},subjects:{include:{chapters:{include:{topics:true}}}}}});
 check(s&&['draft','published'].includes(s.status),'Canonical syllabus unavailable');
 check(s.subjects.length===10&&new Set(s.subjects.map(x=>x.code)).size===10&&s.subjects.every(x=>Number(x.weightage)===NSCT_QUOTAS[x.code]&&x.chapters.length===1)&&s.subjects.reduce((n,x)=>n+x.chapters.reduce((a,c)=>a+c.topics.length,0),0)===149,'Canonical counts or weights differ');
 check(!await tx.syllabusVersion.count({where:{variantId:s.variantId,status:'published',id:{not:s.id}}}),'Another edition published');
 const operator=await tx.user.findFirst({where:{email,status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'admin'}}}},select:{id:true}});
 check(operator&&typeof evidence==='string'&&evidence.trim().length>=10&&evidence.length<=500,'Verified admin and documented curriculum review required');
 if(s.status==='published'){
  check(s.variant.isActive&&s.variant.exam.isActive,'Existing publication inconsistent');return {published:true,alreadyPublished:true,databaseChanged:false};
 }
 if(!apply)return {ready:true,subjectCount:10,topicCount:149,databaseChanged:false};
 const now=new Date();
 await tx.syllabusVersion.update({where:{id:s.id},data:{status:'published',publishedAt:now}});
 await tx.examVariant.update({where:{id:s.variantId},data:{isActive:true}});
 await tx.exam.update({where:{id:s.variant.examId},data:{isActive:true}});
 await tx.auditEvent.create({data:{actorId:operator.id,action:'publish',targetType:'syllabus',targetId:s.id,evidenceReference:evidence}});
 return {published:true,subjectCount:10,topicCount:149,databaseChanged:true};
}
async function main(){
 await import('dotenv/config');
 const [mode,confirm,...rest]=process.argv.slice(2);
 check(!rest.length&&((mode==='--check'&&!confirm)||(mode==='--apply'&&confirm==='--confirm-reviewed-syllabus')),'Use --check or --apply --confirm-reviewed-syllabus');
 check(process.env.RAILWAY_HEALTH_ONLY==='1'&&process.env.DATABASE_URL,'Keep restricted mode during content changes');
 const email=process.env.NSCT_RELEASE_OPERATOR_EMAIL?.trim().toLowerCase(),evidence=process.env.NSCT_SYLLABUS_APPROVAL_REFERENCE?.trim();
 const {PrismaClient}=await import('@prisma/client'),{PrismaPg}=await import('@prisma/adapter-pg');
 const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
 try{console.log(JSON.stringify(await db.$transaction(tx=>publishCatalog(tx,{apply:mode==='--apply',email,evidence}),{isolationLevel:'Serializable',timeout:60000})));}finally{await db.$disconnect();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Curriculum publication refused. Check canonical dataset and actual review records.');process.exitCode=1;});
