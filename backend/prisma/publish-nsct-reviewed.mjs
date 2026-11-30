// Run only after migration review and approved private question release.
// Dry run is read-only. --apply requires an actual reviewed evidence reference and operator.
// No approval is created here; no secret bank content is logged.
import {randomUUID} from 'node:crypto';
import {NSCT_QUOTAS,NSCT_DURATION_SECONDS,assembleMock} from '../src/attempts/nsct-mock-production-core.mjs';
import {randomInt} from 'node:crypto';
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const policy={required:true,version:'secure-v1',violationLimit:3,graceSeconds:3};
const scoring={correct:1,incorrect:0,unanswered:0};
async function execute(tx,apply,evidence,operatorEmail){
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(37123001)`;
  const syllabus=await tx.syllabusVersion.findFirst({where:{edition:'annexure-a-v1',variant:{code:'IT_GRADUATES',exam:{code:'NSCT'}}},include:{variant:true,subjects:{include:{chapters:{include:{topics:true}}}}}});
  check(syllabus&&['draft','published'].includes(syllabus.status),'Expected NSCT draft or published syllabus');
  const subjects=syllabus.subjects;
  check(subjects.length===10&&subjects.every(s=>Number(s.weightage)===NSCT_QUOTAS[s.code])&&subjects.reduce((n,s)=>n+s.chapters.reduce((a,c)=>a+c.topics.length,0),0)===149,'Syllabus count or weights differ');
  check(await tx.syllabusVersion.count({where:{variantId:syllabus.variantId,status:'published',id:{not:syllabus.id}}})===0,'Another edition is published');
  const rows=await tx.questionVersion.findMany({where:{status:'approved',isCurrent:true,format:'single_select',source:{code:{not:{startsWith:'NSCT_ORIGINAL_FIXTURE'}},rightsStatus:'authorized',reviewedAt:{not:null},reviewedById:{not:null},rightsEvidence:{not:null}},question:{scope:'platform',topic:{chapter:{subject:{syllabusVersionId:syllabus.id}}}},stagingRecords:{some:{reviewStatus:'approved',parserOutcome:'valid',batch:{status:'completed',parserVersion:'private-reviewed-v1'}}}},include:{source:true,question:{include:{topic:{include:{chapter:{include:{subject:true}}}}}},reviews:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1},stagingRecords:{where:{reviewStatus:'approved',parserOutcome:'valid',batch:{status:'completed',parserVersion:'private-reviewed-v1'}},include:{batch:true}}}});
  const candidates=rows.map(r=>({...r,topicId:r.question.topicId,subjectCode:r.question.topic.chapter.subject.code,variantId:syllabus.variantId,syllabusVersionId:syllabus.id,scope:r.question.scope,rightsStatus:r.source.rightsStatus,rightsReviewed:Boolean(r.source.reviewedAt&&r.source.reviewedById&&r.source.rightsEvidence?.trim()),contentReviewed:r.reviews[0]?.decision==='approve'&&r.stagingRecords.some(st=>st.batch.sourceId===r.sourceId&&st.batch.inputChecksum===r.source.checksum&&st.topicId===r.question.topicId&&st.fingerprint===r.fingerprint)}));
  // assembleMock is the same exact-quota selector intended for live assessment.
  const selected=assembleMock(candidates,{published:true,variantId:syllabus.variantId,syllabusVersionId:syllabus.id},randomInt);
  check(selected.length===100,'Incomplete mock quota');
  const operator=await tx.user.findFirst({where:{email:operatorEmail,status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'admin'}}}},select:{id:true}});
  check(operator,'Verified active administrator required');
  const blueprint=await tx.blueprint.findUnique({where:{variantId_code_version:{variantId:syllabus.variantId,code:'NSCT_FULL',version:1}},include:{sections:true}});
  if(blueprint){
    check(blueprint.status==='published'&&blueprint.syllabusVersionId===syllabus.id&&blueprint.durationSeconds===NSCT_DURATION_SECONDS&&blueprint.isFullLength&&blueprint.retakeLimit===null&&blueprint.difficultyQuotas===null&&blueprint.evidenceReference===evidence&&blueprint.reviewedById===operator.id&&blueprint.scoringPolicy.correct===1&&blueprint.scoringPolicy.incorrect===0&&blueprint.scoringPolicy.unanswered===0&&blueprint.integrityPolicy.required===true&&blueprint.integrityPolicy.version===policy.version&&blueprint.integrityPolicy.violationLimit===3&&blueprint.integrityPolicy.graceSeconds===3&&blueprint.sections.length===10&&blueprint.sections.every(x=>subjects.some(s=>s.id===x.subjectId&&NSCT_QUOTAS[s.code]===x.quota)&&Array.isArray(x.formats)&&x.formats.length===1&&x.formats[0]==='single_select')&&syllabus.status==='published'&&syllabus.variant.isActive,'Existing blueprint differs; do not overwrite');
    return {alreadyPublished:true,blueprintId:blueprint.id,databaseChanged:false};
  }
  check(syllabus.status==='draft'||(syllabus.status==='published'&&syllabus.variant.isActive),'Inconsistent syllabus status');
  check(await tx.blueprint.count({where:{variantId:syllabus.variantId,code:'NSCT_FULL',status:'published'}})===0,'Another blueprint is published');
  if(!apply)return {ready:true,selectedCount:100,subjects:10,proposedDurationSeconds:NSCT_DURATION_SECONDS,databaseChanged:false};
  const now=new Date(),id=randomUUID();
  // Use scalar FKs explicitly; section records are inserted before changing status.
  await tx.blueprint.create({data:{id,variantId:syllabus.variantId,syllabusVersionId:syllabus.id,code:'NSCT_FULL',name:'NSCT Full Mock',version:1,durationSeconds:NSCT_DURATION_SECONDS,isFullLength:true,scoringPolicy:scoring,integrityPolicy:policy,status:'draft',evidenceReference:evidence,reviewedById:operator.id,reviewedAt:now}});
  await tx.blueprintSection.createMany({data:subjects.map(s=>({blueprintId:id,syllabusVersionId:syllabus.id,subjectId:s.id,quota:NSCT_QUOTAS[s.code],formats:['single_select']}))});
  if(syllabus.status==='draft')await tx.syllabusVersion.update({where:{id:syllabus.id},data:{status:'published',publishedAt:now}});
  await tx.examVariant.update({where:{id:syllabus.variantId},data:{isActive:true}});
  await tx.exam.update({where:{id:syllabus.variant.examId},data:{isActive:true}});
  await tx.blueprint.update({where:{id},data:{status:'published',publishedAt:now}});
  await tx.auditEvent.createMany({data:[{id:randomUUID(),actorId:operator.id,action:'publish',targetType:'syllabus',targetId:syllabus.id,evidenceReference:evidence},{id:randomUUID(),actorId:operator.id,action:'publish',targetType:'blueprint',targetId:id,evidenceReference:evidence}]});
  return {published:true,blueprintId:id,syllabusId:syllabus.id,databaseChanged:true};
}
async function main(){
 const [mode,flag,...rest]=process.argv.slice(2);
 check(!rest.length&&((mode==='--check'&&!flag)||(mode==='--apply'&&flag==='--confirm-reviewed-release')),'Usage: --check OR --apply --confirm-reviewed-release');
 await import('dotenv/config');
 const evidence=process.env.NSCT_BLUEPRINT_APPROVAL_REFERENCE?.trim(),email=process.env.NSCT_RELEASE_OPERATOR_EMAIL?.trim().toLowerCase();
 check(process.env.RAILWAY_HEALTH_ONLY==='1'&&process.env.DATABASE_URL&&email&&evidence&&evidence.length>=10&&evidence.length<=500,'Restricted environment, verified operator and approval reference required');
 const {PrismaClient}=await import('@prisma/client');const {PrismaPg}=await import('@prisma/adapter-pg');
 const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
 try{console.log(JSON.stringify(await db.$transaction(tx=>execute(tx,mode==='--apply',evidence,email),{isolationLevel:'Serializable',timeout:120000}),null,2));}finally{await db.$disconnect();}
}
main().catch(e=>{console.error(e.code==='INSUFFICIENT_QUESTION_BANK'?'Publication denied: insufficient privately reviewed questions for exact NSCT quotas.':'Publication failed: check prerequisites and approved evidence privately.');process.exitCode=1;});
