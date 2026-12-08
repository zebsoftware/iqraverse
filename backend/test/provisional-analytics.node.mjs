import test from 'node:test';
import assert from 'node:assert/strict';
import { provisionalProgress } from '../src/attempts/provisional-analytics.mjs';
import { provisionalSource, provisionalBatch } from '../src/attempts/provisional-bank.mjs';
import { topicPerformance } from '../src/attempts/analytics-core.mjs';
const topics=[{id:'wireless',name:'Wireless Networks'},{id:'other',name:'Other'}];
const fixture = (n) => {
  const id=`v${n}`, questionId=`q${n}`, sourceRecordId=`r${n}`, sourceId='s';
  const options=['One','Two','Three','Four'];
  return {id,questionId,sourceRecordId,sourceId,status:'draft',version:1,isCurrent:false,
    difficulty:'easy',prompt:'A sample question',explanation:'',optionsJson:options.map((label,i)=>({id:'ABCD'[i],label})),answerKeyJson:{optionId:'A'},
    question:{topicId:'wireless'},source:{code:provisionalSource,version:1,rightsStatus:'authorized',reviewedAt:new Date(),reviewedById:'reviewer',rightsEvidence:'authorized',checksum:'hash'},
    stagingRecords:[{batchId:provisionalBatch,reviewStatus:'pending',parserOutcome:'valid',topicId:'wireless',sourceRecordId,batch:{status:'completed',parserVersion:'private-raw-v1',sourceId,inputChecksum:'hash'},payload:{recordId:sourceRecordId,prompt:'A sample question',difficulty:'easy',correctIndex:0,options}}]};
};
const row=(v,isCorrect=false)=>({topicId:v.question.topicId,questionId:v.questionId,versionId:v.id,isCorrect});
function fake(rows,versions){return {$queryRaw:async(strings,...args)=>{assert.match(strings.join('?'),/contentQuality.*provisional/);assert.match(strings.join('?'),/ans\.is_correct IS NOT NULL/);assert.deepEqual(args,['user','variant','edition','practice','practice']);return rows;},questionVersion:{findMany:async q=>{assert.equal(q.where.status,'draft');assert.equal(q.where.question.topic.chapter.subject.syllabusVersionId,'edition');return versions.filter(v=>q.where.id.in.includes(v.id));}}};}
test('provisional analytics excludes disabled flag and course scope',async()=>{
  process.env.NODE_ENV='production';process.env.STUDENT_PROVISIONAL_BANK_ENABLED='0';
  assert.equal(await provisionalProgress({},'user','variant','edition','practice',topics),null);
  process.env.STUDENT_PROVISIONAL_BANK_ENABLED='1';
  assert.equal(await provisionalProgress({},'user','variant','edition','course',topics),null);
});
test('three incorrect eligible answers count without changing verified classification',async()=>{
  process.env.NODE_ENV='production';process.env.STUDENT_PROVISIONAL_BANK_ENABLED='1';
  const versions=[1,2,3].map(fixture);
  const p=await provisionalProgress(fake(versions.map(v=>row(v)),versions),'user','variant','edition','practice',topics);
  assert.deepEqual(p.get('wireless'),{distinctAnswered:3,accuracy:0});
  assert.deepEqual(p.get('other'),{distinctAnswered:0,accuracy:null});
  assert.equal(topicPerformance(topics,[])[0].status,'unassessed');
});
test('repeats count once; bad source, checksum, mapping and unanswered rows do not count',async()=>{
  process.env.NODE_ENV='production';process.env.STUDENT_PROVISIONAL_BANK_ENABLED='1';
  const a=fixture(1),b=fixture(2),c=fixture(3),d=fixture(4),e=fixture(5);
  b.source.rightsStatus='revoked'; c.stagingRecords[0].batch.inputChecksum='wrong';
  const rows=[row(a,true),row(a,false),row(b,true),row(c,true),{...row(d,true),topicId:'other'},row(e,null)];
  const p=await provisionalProgress(fake(rows,[a,b,c,d,e]),'user','variant','edition','practice',topics);
  assert.deepEqual(p.get('wireless'),{distinctAnswered:1,accuracy:100});
  assert.deepEqual(p.get('other'),{distinctAnswered:0,accuracy:null});
});
