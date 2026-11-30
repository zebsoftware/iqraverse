// Offline production-only release tool for PRIVATE, individually human-reviewed items.
// Never commit input manifest, answer keys, credentials or private review evidence.
// --apply creates approved versions but does not publish the syllabus or enable public APIs.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
function validateManifest(m){
  const need=(v,n)=>typeof v==='string'&&v.trim().length>=n&&v.length<=12000;
  const check=(v,msg)=>{if(!v)throw Error(msg);};
  check(m&&m.edition==='annexure-a-v1'&&need(m.sourceCode,4)&&/^[A-Z][A-Z0-9_]{3,79}$/.test(m.sourceCode)&&!m.sourceCode.startsWith('NSCT_ORIGINAL_FIXTURE'),'Invalid production source');
  check(Number.isSafeInteger(m.sourceVersion)&&m.sourceVersion>0&&need(m.title,4)&&need(m.rightsEvidence,20),'Source rights evidence required');
  check(need(m.sourceReviewerEmail,5)&&Array.isArray(m.questions)&&m.questions.length>0&&m.questions.length<=500,'Reviewer and 1–500 reviewed questions required');
  const ids=new Set();
  for(const q of m.questions){
    check(q&&need(q.recordId,1)&&q.recordId.length<=100&&!ids.has(q.recordId),'Duplicate or invalid source record');
    ids.add(q.recordId);
    check(typeof q.topicCode==='string'&&/^[A-Z_]+-\d{2}$/.test(q.topicCode)&&['easy','medium','hard'].includes(q.difficulty),'Invalid topic or difficulty');
    check(need(q.prompt,4)&&need(q.explanation,8)&&Array.isArray(q.options)&&q.options.length===4&&q.options.every(v=>need(v,1)&&v.length<=3000)&&new Set(q.options.map(v=>v.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase())).size===4,'Invalid question content');
    check(Number.isInteger(q.correctIndex)&&q.correctIndex>=0&&q.correctIndex<4&&need(q.reviewerEmail,5)&&need(q.reviewNotes,20)&&q.decision==='approve','Explicit individual human approval required');
  }
  return m;
}
function selfTest(){
 const q={recordId:'1',topicCode:'OS-01',difficulty:'easy',prompt:'Test prompt?',options:['A','B','C','D'],correctIndex:1,explanation:'Explanation for test',reviewerEmail:'reviewer@example.com',reviewNotes:'Human checked topic, key and explanation.',decision:'approve'};
 const m={edition:'annexure-a-v1',sourceCode:'PRIVATE_BANK',sourceVersion:1,title:'Reviewed bank',rightsEvidence:'Documented reuse authorization reference',sourceReviewerEmail:'reviewer@example.com',questions:[q]};
 validateManifest(m);let tests=1;
 for(const bad of [{...m,sourceCode:'NSCT_ORIGINAL_FIXTURE'},{...m,rightsEvidence:''},{...m,questions:[q,q]},{...m,questions:[{...q,decision:'pending'}]},{...m,questions:[{...q,correctIndex:4}]},{...m,questions:[{...q,options:['A',' a ','B','C']}]}]){
  let rejected=false;try{validateManifest(bad)}catch{rejected=true}if(!rejected)throw Error('Expected rejection');tests++;
 }
 return tests;
}
const hash=v=>createHash('sha256').update(v).digest('hex');
const norm=v=>v.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
const fingerprint=q=>hash(JSON.stringify([norm(q.prompt),q.options.map(norm).sort()]));
const check=(v,msg)=>{if(!v)throw Error(msg);};
async function release(db,m,checksum,operatorEmail){
 return db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(37123001)`;
  async function reviewer(email){
   const user=await tx.user.findFirst({where:{email:email.trim().toLowerCase(),status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'admin'}}}},select:{id:true}});
   check(user,'A named reviewer/operator is not a verified active admin');return user.id;
  }
  const operator=await reviewer(operatorEmail),sourceReviewer=await reviewer(m.sourceReviewerEmail);
  const syllabus=await tx.syllabusVersion.findFirst({where:{edition:m.edition,status:{in:['draft','published']},variant:{code:'IT_GRADUATES',exam:{code:'NSCT'}}},select:{id:true}});
  check(syllabus,'Seeded NSCT syllabus required');
  const topics=await tx.topic.findMany({where:{chapter:{subject:{syllabusVersionId:syllabus.id}}},select:{id:true,code:true}});
  const topicMap=new Map(topics.map(t=>[t.code,t.id]));check(topics.length===149&&topicMap.size===149,'Expected 149 NSCT topics');
  const publicFixtures=[1,2].flatMap(v=>JSON.parse(readFileSync(new URL('./fixtures/nsct-original-v'+v+'.json',import.meta.url),'utf8')));
  const publicKeys=new Set(publicFixtures.map(fingerprint)),publicPrompts=new Set(publicFixtures.map(q=>norm(q.prompt)));
  const planned=[],seen=new Set();
  for(const q of m.questions){
   const fp=fingerprint(q);check(!seen.has(fp)&&!publicKeys.has(fp)&&!publicPrompts.has(norm(q.prompt)),'Duplicate or public development fixture rejected');seen.add(fp);
   check(topicMap.has(q.topicCode),'Question outside seeded syllabus');
   const reviewerId=await reviewer(q.reviewerEmail);
   planned.push({q,fp,reviewerId,topicId:topicMap.get(q.topicCode),payload:{prompt:q.prompt,optionsJson:q.options.map((label,i)=>({id:'ABCD'[i],label})),answerKeyJson:{optionId:'ABCD'[q.correctIndex]},explanation:q.explanation,marks:1}});
  }
  const key={code:m.sourceCode,version:m.sourceVersion};
  const existing=await tx.source.findUnique({where:{code_version:key}});
  if(existing){
    check(existing.checksum===checksum&&existing.rightsStatus==='authorized'&&existing.reviewedById===sourceReviewer&&existing.rightsEvidence===m.rightsEvidence,'Existing source differs; use new source version after review');
    const batch=await tx.importBatch.findUnique({where:{sourceId_inputChecksum_parserVersion:{sourceId:existing.id,inputChecksum:checksum,parserVersion:'private-reviewed-v1'}}});
    check(batch?.status==='completed'&&batch.expectedCount===planned.length,'Incomplete existing release');
    const records=await tx.importStagingRecord.findMany({where:{batchId:batch.id},include:{questionVersion:{include:{question:true,reviews:true}}}});
    check(records.length===planned.length,'Existing release incomplete');
    const byId=new Map(records.map(r=>[r.sourceRecordId,r]));
    for(const p of planned){
      const r=byId.get(p.q.recordId),v=r?.questionVersion;
      check(r?.reviewStatus==='approved'&&r.parserOutcome==='valid'&&r.fingerprint===p.fp&&r.topicId===p.topicId&&r.difficulty===p.q.difficulty&&isDeepStrictEqual(r.payload,p.payload)&&v?.sourceId===existing.id&&v.status==='approved'&&v.isCurrent&&v.question.topicId===p.topicId&&v.question.scope==='platform'&&v.prompt===p.q.prompt&&v.explanation===p.q.explanation&&v.difficulty===p.q.difficulty&&Number(v.marks)===1&&isDeepStrictEqual(v.optionsJson,p.payload.optionsJson)&&isDeepStrictEqual(v.answerKeyJson,p.payload.answerKeyJson)&&v.reviews.some(x=>x.reviewerId===p.reviewerId&&x.decision==='approve'&&x.notes===p.q.reviewNotes),'Existing released record differs');
    }
    return {alreadyReleased:planned.length,newlyReleased:0,syllabusPublished:false};
  }
  const fingerprints=planned.map(p=>p.fp);
  check(await tx.questionVersion.count({where:{fingerprint:{in:fingerprints}}})===0,'Duplicate question version exists');
  check(await tx.importStagingRecord.count({where:{fingerprint:{in:fingerprints}}})===0,'Duplicate staged question exists');
  const source=await tx.source.create({data:{...key,title:m.title,checksum,rightsStatus:'authorized',rightsEvidence:m.rightsEvidence,reviewedById:sourceReviewer,reviewedAt:new Date()}});
  const batch=await tx.importBatch.create({data:{sourceId:source.id,createdById:operator,inputChecksum:checksum,parserVersion:'private-reviewed-v1',expectedCount:planned.length,status:'processing'}});
  for(const p of planned){
    const question=await tx.question.create({data:{topicId:p.topicId,scope:'platform'}});
    const v=await tx.questionVersion.create({data:{...p.payload,questionId:question.id,version:1,sourceId:source.id,sourceRecordId:p.q.recordId,difficulty:p.q.difficulty,fingerprint:p.fp,status:'approved',isCurrent:true,format:'single_select',shuffleOptions:false}});
    await tx.moderationReview.create({data:{questionVersionId:v.id,reviewerId:p.reviewerId,decision:'approve',notes:p.q.reviewNotes}});
    await tx.importStagingRecord.create({data:{batchId:batch.id,sourceRecordId:p.q.recordId,sourceSection:p.q.topicCode.split('-')[0],parserOutcome:'valid',reviewStatus:'approved',payload:p.payload,issues:[],fingerprint:p.fp,topicId:p.topicId,difficulty:p.q.difficulty,questionVersionId:v.id}});
  }
  await tx.importBatch.update({where:{id:batch.id},data:{status:'completed',completedAt:new Date()}});
  return {alreadyReleased:0,newlyReleased:planned.length,syllabusPublished:false};
 },{isolationLevel:'Serializable',timeout:120000});
}
async function main(){
 const [cmd,path,flag,...rest]=process.argv.slice(2);
 if(cmd==='--self-test'){console.log('Private release manifest assertions passed:',selfTest());return;}
 check((cmd==='--check'||cmd==='--apply')&&path&&!rest.length,'Usage: --check <private.json> OR --apply <private.json> --confirm-human-reviewed');
 const raw=readFileSync(path);check(raw.length<=10*1024*1024,'Manifest too large');
 const m=validateManifest(JSON.parse(raw.toString('utf8')));
 if(cmd==='--check'){check(!flag,'Unexpected option');console.log(JSON.stringify({validated:m.questions.length,sourceVersion:m.sourceVersion,checksum:hash(raw),databaseChanged:false}));return;}
 check(flag==='--confirm-human-reviewed','Operator must confirm human approvals and rights were checked outside this script');
 await import('dotenv/config');
 check(process.env.NODE_ENV==='production'&&process.env.RAILWAY_HEALTH_ONLY==='1'&&process.env.DATABASE_URL&&process.env.NSCT_RELEASE_OPERATOR_EMAIL,'Run only in restricted production environment with verified admin operator configured');
 const {PrismaClient}=await import('@prisma/client');const {PrismaPg}=await import('@prisma/adapter-pg');
 const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
 try{console.log(JSON.stringify(await release(db,m,hash(raw),process.env.NSCT_RELEASE_OPERATOR_EMAIL)));}finally{await db.$disconnect();}
}
main().catch(()=>{console.error('Private release failed. Review input, database and approval records privately. No partial transaction committed.');process.exitCode=1;});
