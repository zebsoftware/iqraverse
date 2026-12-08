// Synthetic integration test. Never run against production.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {provisionalSource,provisionalBatch} from '../src/attempts/provisional-bank.mjs';
import {createPractice,savePractice,submitPractice} from '../src/attempts/practice-persistence.mjs';
import {getProgress} from '../src/attempts/analytics-persistence.mjs';
const u=new URL(process.env.DATABASE_URL||'http://invalid');
assert.ok(process.env.CI==='true'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.pathname==='/iqraverse_ci'&&!u.search,'CI-only isolated database required');
const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
const hash=x=>createHash('sha256').update(x).digest('hex');
const rollback=new Error('Intentional synthetic fixture rollback');
try {
  assert.equal((await db.$queryRaw`SELECT current_database() AS name`)[0].name,'iqraverse_ci');
  assert.equal(await db.question.count(),0,'Run before assessment fixture seeding');
  process.env.NODE_ENV='production';
  process.env.STUDENT_PROVISIONAL_BANK_ENABLED='1';
  try {
    await db.$transaction(async tx=>{
      // Exercise real SQL and Prisma queries while rolling back all fixture writes.
      const isolated={ $transaction: fn=>fn(tx) };
      const s=await tx.syllabusVersion.findFirst({where:{edition:'annexure-a-v1',status:'published',variant:{isActive:true,exam:{isActive:true,code:'NSCT'}}},include:{subjects:{include:{chapters:{include:{topics:true}}}}}});
      assert.ok(s,'Published CI syllabus required');
      const topic=s.subjects.flatMap(x=>x.chapters.flatMap(c=>c.topics)).find(t=>t.name==='Wireless Networks');
      assert.ok(topic,'Wireless Networks topic required');
      async function user(role){return tx.user.create({data:{email:'ci-progress-'+randomUUID()+'@example.invalid',passwordHash:'synthetic-not-used',emailVerifiedAt:new Date(),profile:{create:{displayName:'Synthetic CI only'}},roles:{create:{role:{connect:{name:role}}}}}});}
      const author=await user('admin'),reviewer=await user('admin'),student=await user('student'),other=await user('student');
      async function session(u){const f=await tx.authSessionFamily.create({data:{userId:u.id,transport:'native',expiresAt:new Date(Date.now()+3600000)}});return {user:{id:u.id},familyId:f.id};}
      const auth=await session(student),otherAuth=await session(other);
      const checksum=hash('Synthetic CI-only provisional dataset'),now=new Date();
      const source=await tx.source.create({data:{code:provisionalSource,version:1,title:'Synthetic CI only',checksum,rightsStatus:'authorized',reviewedAt:now,reviewedById:reviewer.id,rightsEvidence:'Synthetic CI-only fixture, not real content approval'}});
      await tx.importBatch.create({data:{id:provisionalBatch,sourceId:source.id,createdById:author.id,inputChecksum:checksum,parserVersion:'private-raw-v1',status:'completed',expectedCount:3,completedAt:now}});
      const options=['Correct synthetic answer','Wrong one','Wrong two','Wrong three'];
      for(let n=1;n<=3;n++){
        const recordId='CI-progress-'+n,prompt='Synthetic CI question '+n,fingerprint=hash(prompt);
        const q=await tx.question.create({data:{topicId:topic.id,scope:'platform'}});
        const v=await tx.questionVersion.create({data:{questionId:q.id,sourceId:source.id,sourceRecordId:recordId,version:1,prompt,optionsJson:options.map((label,i)=>({id:'ABCD'[i],label})),answerKeyJson:{optionId:'A'},explanation:'',marks:1,fingerprint,status:'draft',isCurrent:false,difficulty:'easy',format:'single_select'}});
        await tx.importStagingRecord.create({data:{batchId:provisionalBatch,sourceRecordId:recordId,parserOutcome:'valid',reviewStatus:'pending',fingerprint,topicId:topic.id,questionVersionId:v.id,difficulty:'easy',payload:{recordId,prompt,options,correctIndex:0,difficulty:'easy'}}});
      }
      const req={variantId:s.variantId,topicIds:[topic.id],difficulty:'easy',count:3};
      const read=async(mode='practice',owner=auth)=>{
        const r=await getProgress(isolated,owner,s.variantId,{syllabusVersionId:s.id,mode});
        const t=r.topics.find(x=>x.topicId===topic.id);
        assert.ok(t);assert.equal(t.distinctAnswered,0);assert.equal(t.accuracy,null);assert.equal(t.status,'unassessed');return t.provisional;
      };
      assert.deepEqual(await read(),{distinctAnswered:0,accuracy:null});
      const first=await createPractice(isolated,auth,req,randomUUID());
      assert.ok(first.items.every(i=>i.contentQuality==='provisional'));
      for(const item of first.items)await savePractice(isolated,auth,first.id,item.id,{answer:'B'});
      assert.deepEqual(await read(),{distinctAnswered:0,accuracy:null},'Active attempt does not count');
      const result=await submitPractice(isolated,auth,first.id);
      assert.equal(result.provisionalQuestionCount,3);assert.equal(result.earnedMarks,0);
      assert.deepEqual(await read(),{distinctAnswered:3,accuracy:0});
      assert.deepEqual(await read('all'),{distinctAnswered:3,accuracy:0});
      assert.deepEqual(await read('mock'),{distinctAnswered:0,accuracy:null});
      assert.deepEqual(await read('practice',otherAuth),{distinctAnswered:0,accuracy:null});
      await delay(15);
      const again=await createPractice(isolated,auth,req,randomUUID());
      await savePractice(isolated,auth,again.id,again.items[0].id,{answer:'A'});
      await submitPractice(isolated,auth,again.id);
      const repeated=await read();assert.equal(repeated.distinctAnswered,3);assert.ok(Math.abs(repeated.accuracy-100/3)<1e-9);
      process.env.STUDENT_PROVISIONAL_BANK_ENABLED='0';assert.equal(await read(),undefined);
      throw rollback;
    },{timeout:120000});
    assert.fail('Synthetic fixture must roll back');
  }catch(e){if(e!==rollback)throw e;}
  assert.equal(await db.question.count(),0,'Synthetic records must not persist');
  console.log('PASS PostgreSQL: provisional quiz submission, incorrect answers, repeat deduplication, unanswered exclusion, owner/mode isolation and verified performance unchanged');
}finally{await db.$disconnect();}
