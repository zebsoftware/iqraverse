import 'dotenv/config';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {assertDemo} from '../src/security/demo-mode.mjs';
import {NSCT_QUOTAS,NSCT_DURATION_SECONDS} from '../src/attempts/nsct-mock-production-core.mjs';
const rows=[1,2].flatMap(v=>JSON.parse(readFileSync(new URL('./fixtures/nsct-original-v'+v+'.json',import.meta.url),'utf8')));
const hash=v=>createHash('sha256').update(v).digest('hex');
const check=(v,msg)=>{if(!v)throw Error(msg);};
assert.equal(rows.length,100);assert.equal(new Set(rows.map(r=>r.prompt)).size,100);
for(const [code,n] of Object.entries(NSCT_QUOTAS))assert.equal(rows.filter(r=>r.section===code).length,n);
for(const r of rows)check(r.options.length===4&&Number.isInteger(r.correctIndex)&&r.correctIndex>=0&&r.correctIndex<4,'Invalid fixture');
const sourceCode='NSCT_DEMO_FIXTURE';
const emails=['student@example.invalid','demo-owner@example.invalid','demo-reviewer@example.invalid'];
async function main(){
 assertDemo();
 check(process.argv[2]==='--confirm-local-demo','Explicit local demo confirmation required');
 const password=process.env.IQRAVERSE_DEMO_PASSWORD;
 check(typeof password==='string'&&password.length>=16&&password.length<=128,'Set a private demo password (16–128 characters)');
 const {PrismaClient}=await import('@prisma/client');
 const {PrismaPg}=await import('@prisma/adapter-pg');
 const argon2=await import('argon2');
 const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
 try{
 const summary=await db.$transaction(async tx=>{
  check((await tx.$queryRaw`SELECT current_database() AS name`)[0]?.name==='iqraverse_demo','Wrong database');
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(37123001)`;
  check(await tx.user.count()===0&&await tx.question.count()===0&&await tx.resource.count()===0&&await tx.blueprint.count()===0,'Demo seed requires a new empty demo database; never overwrites data');
  const syllabus=await tx.syllabusVersion.findFirst({where:{edition:'annexure-a-v1',status:'draft',variant:{code:'IT_GRADUATES',exam:{code:'NSCT'}}},include:{variant:true,subjects:{include:{chapters:{include:{topics:true}}}}}});
  check(syllabus&&syllabus.subjects.length===10&&syllabus.subjects.every(s=>Number(s.weightage)===NSCT_QUOTAS[s.code]),'Seed roles and canonical draft syllabus first');
  const topics=new Map(syllabus.subjects.flatMap(s=>s.chapters.flatMap(c=>c.topics.map(t=>[t.code,t]))));
  check(topics.size===149,'Expected 149 canonical topics');
  const [student,owner,reviewer]=await (async()=>{
   const users=[];
   for(let i=0;i<emails.length;i++){
    const p=i===0?password:randomBytes(32).toString('hex');
    users.push(await tx.user.create({data:{email:emails[i],passwordHash:await argon2.hash(p,{type:argon2.argon2id}),emailVerifiedAt:new Date(),profile:{create:{displayName:['Demo student','Synthetic demo author','Synthetic demo reviewer'][i]}},roles:{create:{role:{connect:{name:i===0?'student':'admin'}}}}}}));
   }return users;
  })();
  const now=new Date(),checksum=hash(JSON.stringify(rows));
  const source=await tx.source.create({data:{code:sourceCode,version:1,title:'Public development fixtures — DEMO ONLY',checksum,rightsStatus:'authorized',reviewedById:reviewer.id,reviewedAt:now,rightsEvidence:'Synthetic local test fixture authorization; no human release review or production rights claim.'}});
  const batch=await tx.importBatch.create({data:{sourceId:source.id,createdById:owner.id,inputChecksum:checksum,parserVersion:'demo-fixture-v1',status:'processing',expectedCount:100}});
  for(const r of rows){
   const topic=topics.get(r.topicCode);check(topic,'Missing topic mapping');
   const q=await tx.question.create({data:{topicId:topic.id,scope:'platform'}});
   const fingerprint=hash(JSON.stringify([r.prompt.normalize('NFC').trim().toLowerCase(),r.options.map(o=>o.normalize('NFC').trim().toLowerCase()).sort()]));
   const payload={prompt:r.prompt,optionsJson:r.options.map((label,i)=>({id:'ABCD'[i],label})),answerKeyJson:{optionId:'ABCD'[r.correctIndex]},explanation:r.explanation,marks:1};
   const v=await tx.questionVersion.create({data:{...payload,questionId:q.id,version:1,sourceId:source.id,sourceRecordId:r.recordId,difficulty:r.difficulty,format:'single_select',fingerprint,status:'approved',isCurrent:true,shuffleOptions:false}});
   await tx.moderationReview.create({data:{questionVersionId:v.id,reviewerId:reviewer.id,decision:'approve',notes:'SYNTHETIC DEMO STATE ONLY. Not independent human approval. Never release.'}});
   await tx.importStagingRecord.create({data:{batchId:batch.id,sourceRecordId:r.recordId,sourceSection:r.section,parserOutcome:'valid',reviewStatus:'approved',payload,issues:[],fingerprint,topicId:topic.id,difficulty:r.difficulty,questionVersionId:v.id}});
  }
  await tx.importBatch.update({where:{id:batch.id},data:{status:'completed',completedAt:now}});
  const lessonSource=await tx.source.create({data:{code:'NSCT_DEMO_LESSONS',version:1,title:'Original demo study snippets',rightsStatus:'authorized',reviewedById:reviewer.id,reviewedAt:now,rightsEvidence:'Original sample text for isolated local demonstration only. Not Mazhar’s prepared lesson collection.'}});
  // Ten small demo examples; not a substitute for the user's 50 prepared lessons.
  for(const r of rows.slice(0,10)){
   const topic=topics.get(r.topicCode),title='DEMO: '+topic.name,summary='Sample study note for local integration testing.',bodyText='DEMO ONLY — '+r.explanation;
   const resource=await tx.resource.create({data:{code:'demo:'+topic.code,ownerId:owner.id}});
   const v=await tx.resourceVersion.create({data:{resourceId:resource.id,sourceId:lessonSource.id,version:1,title,summary,bodyText,checksum:hash(JSON.stringify([title,summary,bodyText])),reviewStatus:'approved',reviewedById:reviewer.id,reviewedAt:now,reviewNotes:'Synthetic demo review state; no human publication approval.'}});
   await tx.curriculumLesson.create({data:{topicId:topic.id,code:'DEMO',version:1,resourceVersionId:v.id,sortOrder:1,status:'published',publishedAt:now}});
  }
  await tx.syllabusVersion.update({where:{id:syllabus.id},data:{status:'published',publishedAt:now}});
  await tx.examVariant.update({where:{id:syllabus.variantId},data:{isActive:true}});
  await tx.exam.update({where:{id:syllabus.variant.examId},data:{isActive:true}});
  const b=await tx.blueprint.create({data:{variantId:syllabus.variantId,syllabusVersionId:syllabus.id,code:'NSCT_DEMO',name:'NSCT full mock (DEMO — proposed platform policy)',version:1,durationSeconds:NSCT_DURATION_SECONDS,isFullLength:true,scoringPolicy:{correct:1,incorrect:0,unanswered:0},integrityPolicy:{required:true,version:'secure-v1',violationLimit:3,graceSeconds:3},status:'draft',evidenceReference:'DEMO ONLY: proposed platform target, not official release evidence',reviewedById:reviewer.id,reviewedAt:now}});
  await tx.blueprintSection.createMany({data:syllabus.subjects.map(s=>({blueprintId:b.id,syllabusVersionId:syllabus.id,subjectId:s.id,quota:NSCT_QUOTAS[s.code],formats:['single_select']}))});
  await tx.blueprint.update({where:{id:b.id},data:{status:'published',publishedAt:now}});
  return {mode:'LOCAL_DEMO_ONLY',student:student.email,subjects:10,topics:149,fixtureQuestions:100,sampleLessons:10,blueprintId:b.id,productionEligible:0};
 },{isolationLevel:'Serializable',timeout:120000});
 console.log(JSON.stringify(summary,null,2));
 }finally{await db.$disconnect();}
}
if(process.argv.includes('--check-fixtures'))console.log(JSON.stringify({questions:rows.length,quotas:NSCT_QUOTAS,uniquePrompts:new Set(rows.map(r=>r.prompt)).size}));
else main().catch(()=>{console.error('Demo seed failed. Check dedicated local database, migrations, roles, draft syllabus and password. No partial seed committed.');process.exitCode=1;});
