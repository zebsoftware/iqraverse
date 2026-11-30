// Synthetic integration records for a disposable CI database ONLY.
import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {createHash,randomUUID} from 'node:crypto';
import * as argon2 from 'argon2';
import {NSCT_QUOTAS} from '../src/attempts/nsct-mock-production-core.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
export async function seedCiAssessments(){
 const u=new URL(process.env.DATABASE_URL||'http://invalid');
 assert.ok(process.env.CI==='true'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.pathname==='/iqraverse_ci'&&!u.search);
 const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
 try{
  assert.equal((await db.$queryRaw`SELECT current_database() AS name`)[0].name,'iqraverse_ci');
  return await db.$transaction(async tx=>{
   assert.equal(await tx.question.count(),0);assert.equal(await tx.blueprint.count(),0);assert.equal(await tx.resource.count(),0);
   const s=await tx.syllabusVersion.findFirst({where:{edition:'annexure-a-v1',status:'published'},include:{variant:true,subjects:{include:{chapters:{include:{topics:true}}}}}});
   assert.ok(s&&s.variant.isActive&&s.subjects.length===10);
   const users=[];
   for(let i=0;i<2;i++)users.push(await tx.user.create({data:{email:'ci-fixture-'+randomUUID()+'@example.invalid',passwordHash:await argon2.hash(randomUUID()),emailVerifiedAt:new Date(),profile:{create:{displayName:'Synthetic CI only'}},roles:{create:{role:{connect:{name:'admin'}}}}}}));
   const [author,reviewer]=users,now=new Date(),checksum=hash('CI synthetic dataset '+randomUUID());
   const source=await tx.source.create({data:{code:'CI_SYNTHETIC_RELEASE_TEST',title:'Synthetic test-only questions — never production',checksum,rightsStatus:'authorized',reviewedAt:now,reviewedById:reviewer.id,rightsEvidence:'Synthetic CI-only state; not human approval or production release.'}});
   const batch=await tx.importBatch.create({data:{sourceId:source.id,createdById:author.id,inputChecksum:checksum,parserVersion:'private-reviewed-v1',status:'completed',expectedCount:100,completedAt:now}});
   let topicId;
   for(const sub of s.subjects){
    const topic=sub.chapters[0].topics[0];topicId??=topic.id;
    for(let i=0;i<NSCT_QUOTAS[sub.code];i++){
     const recordId=sub.code+'-'+i,prompt='CI synthetic item '+recordId,optionsJson=[{id:'A',label:'Correct synthetic option'},{id:'B',label:'Wrong 1'},{id:'C',label:'Wrong 2'},{id:'D',label:'Wrong 3'}],answerKeyJson={optionId:'A'},explanation='Synthetic test explanation.',fingerprint=hash(prompt);
     const q=await tx.question.create({data:{topicId:topic.id,scope:'platform'}});
     const v=await tx.questionVersion.create({data:{questionId:q.id,sourceId:source.id,sourceRecordId:recordId,version:1,prompt,optionsJson,answerKeyJson,explanation,marks:1,fingerprint,status:'approved',isCurrent:true,difficulty:'medium',format:'single_select'}});
     await tx.moderationReview.create({data:{questionVersionId:v.id,reviewerId:reviewer.id,decision:'approve',notes:'Synthetic CI approval state only, not human review.'}});
     await tx.importStagingRecord.create({data:{batchId:batch.id,sourceRecordId:recordId,parserOutcome:'valid',reviewStatus:'approved',fingerprint,topicId:topic.id,questionVersionId:v.id}});
    }
   }
   const resource=await tx.resource.create({data:{code:'ci-synthetic-lesson',ownerId:author.id}});
   const title='Synthetic CI lesson',summary='Test summary',bodyText='Test content only.';
   const rv=await tx.resourceVersion.create({data:{resourceId:resource.id,sourceId:source.id,version:1,title,summary,bodyText,checksum:hash(JSON.stringify([title,summary,bodyText])),reviewStatus:'approved',reviewedAt:now,reviewedById:reviewer.id,reviewNotes:'Synthetic CI state only.'}});
   const lesson=await tx.curriculumLesson.create({data:{topicId,resourceVersionId:rv.id,code:'CI',version:1,sortOrder:1,status:'published',publishedAt:now}});
   const b=await tx.blueprint.create({data:{variantId:s.variantId,syllabusVersionId:s.id,code:'CI_FULL',name:'Synthetic CI full mock',version:1,durationSeconds:7200,isFullLength:true,scoringPolicy:{correct:1,incorrect:0,unanswered:0},integrityPolicy:{required:true,version:'secure-v1',violationLimit:3,graceSeconds:3},status:'draft',reviewedAt:now,reviewedById:reviewer.id,evidenceReference:'Synthetic CI-only policy, not production evidence'}});
   await tx.blueprintSection.createMany({data:s.subjects.map(x=>({blueprintId:b.id,syllabusVersionId:s.id,subjectId:x.id,quota:NSCT_QUOTAS[x.code],formats:['single_select']}))});
   await tx.blueprint.update({where:{id:b.id},data:{status:'published',publishedAt:now}});
   return {variantId:s.variantId,topicId,lessonId:lesson.id,blueprintId:b.id};
  },{timeout:120000});
 }finally{await db.$disconnect();}
}
