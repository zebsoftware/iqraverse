// Private text lesson draft import and independent publication review.
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
function validateLearningManifest(m){
 const check=(v,msg)=>{if(!v)throw Error(msg);};
 const text=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max&&!v.includes('\0');
 check(m&&m.edition==='annexure-a-v1'&&Array.isArray(m.lessons)&&m.lessons.length>0&&m.lessons.length<=500,'Expected NSCT draft manifest');
 const keys=new Set();
 for(const l of m.lessons){
  check(l&&typeof l.topicCode==='string'&&/^[A-Z_]+-\d{2}$/.test(l.topicCode)&&typeof l.code==='string'&&/^[A-Z0-9][A-Z0-9_-]{0,59}$/.test(l.code),'Invalid topic or lesson code');
  check(Number.isSafeInteger(l.version)&&l.version>=1&&l.version<=100000&&Number.isSafeInteger(l.sortOrder)&&l.sortOrder>=0&&l.sortOrder<=100000,'Invalid lesson version/order');
  check(text(l.title,1,200)&&text(l.summary,1,2000)&&text(l.bodyText,1,50000),'Invalid text lesson');
  check(typeof l.sourceCode==='string'&&/^[A-Z][A-Z0-9_]{3,79}$/.test(l.sourceCode)&&Number.isSafeInteger(l.sourceVersion)&&l.sourceVersion>=1,'Source reference required');
  check(Object.keys(l).every(k=>['topicCode','code','version','sortOrder','title','summary','bodyText','sourceCode','sourceVersion'].includes(k)),'Unknown lesson field (no publication flags)');
  const key=JSON.stringify([l.topicCode,l.code,l.version]);check(!keys.has(key),'Repeated lesson version');keys.add(key);
 }
 return m;
}
function selfTest(){
 let count=0;
 const row={topicCode:'OS-01',code:'INTRO',version:1,sortOrder:0,title:'Introduction',summary:'Learning objective',bodyText:'Original lesson text',sourceCode:'NSCT_LESSON_AUTHOR',sourceVersion:1};
 const m={edition:'annexure-a-v1',lessons:[row]};validateLearningManifest(m);count++;
 for(const bad of [{...m,lessons:[]},{...m,lessons:[row,row]},{...m,lessons:[{...row,sourceCode:''}]},{...m,lessons:[{...row,version:0}]},{...m,lessons:[{...row,topicCode:'bad'}]},{...m,lessons:[{...row,bodyText:''}]},{...m,lessons:[{...row,status:'published'}]},{...m,lessons:[{...row,bodyText:'x'.repeat(50001)}]}]){
  let denied=false;try{validateLearningManifest(bad)}catch{denied=true}
  if(!denied)throw Error('Expected invalid manifest denial');count++;
 }
 return count;
}
const check=(v,msg)=>{if(!v)throw Error(msg);};
const checksum=l=>createHash('sha256').update(JSON.stringify([l.title,l.summary,l.bodyText])).digest('hex');
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const lock=tx=>tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(37123001)`;
async function admin(tx,email){
 const user=await tx.user.findFirst({where:{email:email.trim().toLowerCase(),status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'admin'}}}},select:{id:true}});
 check(user,'Verified active admin required');return user.id;
}
function authorized(source){return source?.rightsStatus==='authorized'&&source.reviewedAt&&source.reviewedById&&source.rightsEvidence?.trim();}
async function registerSource(tx,data,email){
 await lock(tx);const reviewer=await admin(tx,email);
 const key={code:data.code,version:data.version};
 const old=await tx.source.findUnique({where:{code_version:key}});
 if(old){check(authorized(old)&&old.title===data.title&&old.rightsEvidence===data.rightsEvidence&&old.reviewedById===reviewer,'Source exists with different or revoked rights');return {sourceId:old.id,alreadyRegistered:true};}
 const s=await tx.source.create({data:{...key,title:data.title,rightsEvidence:data.rightsEvidence,rightsStatus:'authorized',reviewedById:reviewer,reviewedAt:new Date()}});
 await tx.auditEvent.create({data:{id:randomUUID(),actorId:reviewer,action:'authorize_source',targetType:'source',targetId:s.id,evidenceReference:'Private learning source approval record'}});
 return {sourceId:s.id,alreadyRegistered:false};
}
async function stage(tx,m,email){
 await lock(tx);const ownerId=await admin(tx,email);
 const topics=await tx.topic.findMany({where:{chapter:{subject:{syllabusVersion:{edition:m.edition,status:{in:['draft','published']},variant:{code:'IT_GRADUATES',exam:{code:'NSCT'}}}}}},select:{id:true,code:true}});
 const byCode=new Map(topics.map(t=>[t.code,t.id]));check(topics.length===149&&byCode.size===149,'Expected canonical 149 topics');
 let created=0,existing=0;
 for(const l of m.lessons){
  const topicId=byCode.get(l.topicCode);check(topicId,'Topic not found');
  const source=await tx.source.findUnique({where:{code_version:{code:l.sourceCode,version:l.sourceVersion}}});check(authorized(source),'Documented source rights required before import');
  const code='curriculum:'+topicId+':'+l.code;
  let resource=await tx.resource.findUnique({where:{code}});
  if(!resource)resource=await tx.resource.create({data:{code,ownerId}});
  check(resource.ownerId===ownerId,'Resource ownership differs; contact backend operator');
  const key={topicId,code:l.code,version:l.version};
  const old=await tx.curriculumLesson.findUnique({where:{topicId_code_version:key},include:{resourceVersion:true}});
  if(old){const v=old.resourceVersion;check(v.resourceId===resource.id&&v.sourceId===source.id&&v.version===l.version&&v.checksum===checksum(l)&&v.title===l.title&&v.summary===l.summary&&v.bodyText===l.bodyText&&old.sortOrder===l.sortOrder,'Existing lesson version differs; create a new version');existing++;continue;}
  const v=await tx.resourceVersion.create({data:{resourceId:resource.id,sourceId:source.id,version:l.version,title:l.title,summary:l.summary,bodyText:l.bodyText,checksum:checksum(l)}});
  const lesson=await tx.curriculumLesson.create({data:{...key,resourceVersionId:v.id,sortOrder:l.sortOrder}});
  await tx.auditEvent.create({data:{id:randomUUID(),actorId:ownerId,action:'stage',targetType:'curriculum_lesson',targetId:lesson.id}});
  created++;
 }
 return {created,existing,published:0};
}
async function publish(tx,id,email,notes,expectedChecksum){
 await lock(tx);const reviewer=await admin(tx,email);
 const l=await tx.curriculumLesson.findUnique({where:{id},include:{topic:{include:{chapter:{include:{subject:{include:{syllabusVersion:{include:{variant:{include:{exam:true}}}}}}}}}},resourceVersion:{include:{resource:true,source:true}}}});
 check(l,'Lesson required');
 const v=l.resourceVersion,s=l.topic.chapter.subject.syllabusVersion;
 if(expectedChecksum!==undefined)check(v.checksum===expectedChecksum&&v.checksum===checksum(v),'Reviewed lesson checksum differs');
 if(expectedChecksum!==undefined&&l.status==='published'){check(v.reviewStatus==='approved'&&v.reviewedById===reviewer&&v.reviewNotes===notes&&v.resource.ownerId!==reviewer&&authorized(v.source)&&s.status==='published'&&s.variant.isActive&&s.variant.exam.isActive,'Existing publication differs from review');return {published:true,lessonId:l.id,version:l.version,alreadyPublished:true};}
 check(l.status==='draft','Draft lesson required');
 check(s.status==='published'&&s.variant.isActive&&s.variant.exam.isActive,'Published active syllabus required');
 check(v.reviewStatus==='draft'&&v.resource.ownerId!==reviewer&&authorized(v.source),'Independent reviewer and approved source required');
 check(v.checksum===checksum(v),'Draft content checksum changed');
 const old=await tx.curriculumLesson.findFirst({where:{topicId:l.topicId,code:l.code,status:'published'}});
 check(!old||old.version<l.version,'Cannot replace a newer published lesson');
 const now=new Date();
 await tx.resourceVersion.update({where:{id:v.id},data:{reviewStatus:'approved',reviewedById:reviewer,reviewedAt:now,reviewNotes:notes}});
 if(old)await tx.curriculumLesson.update({where:{id:old.id},data:{status:'archived'}});
 await tx.curriculumLesson.update({where:{id:l.id},data:{status:'published',publishedAt:now}});
 await tx.auditEvent.create({data:{id:randomUUID(),actorId:reviewer,action:'publish',targetType:'curriculum_lesson',targetId:l.id,evidenceReference:'Independent learning content review recorded on resource version'}});
 return {published:true,lessonId:l.id,version:l.version};
}
async function main(){
 const [mode,arg,flag,...rest]=process.argv.slice(2);
 if(mode==='--self-test'){console.log('Learning manifest assertions passed:',selfTest());return;}
 check(!rest.length&&arg&&['--check','--apply','--register-source','--publish'].includes(mode),'Usage: --check file | --apply file --confirm-rights | --register-source source.json --confirm-rights | --publish lesson-uuid --confirm-human-reviewed');
 let manifest,source;
 if(['--check','--apply','--register-source'].includes(mode)){
  const raw=readFileSync(arg);check(raw.length<=20*1024*1024,'Input too large');
  const data=JSON.parse(raw.toString('utf8'));
  if(mode==='--register-source'){
   source=data;check(source&&typeof source.code==='string'&&/^[A-Z][A-Z0-9_]{3,79}$/.test(source.code)&&!source.code.startsWith('NSCT_ORIGINAL_FIXTURE')&&Number.isSafeInteger(source.version)&&source.version>0&&typeof source.title==='string'&&source.title.trim().length>=4&&source.title.length<=300&&typeof source.rightsEvidence==='string'&&source.rightsEvidence.trim().length>=20&&source.rightsEvidence.length<=2000,'Invalid rights reference');
  }else manifest=validateLearningManifest(data);
 }
 if(mode==='--check'){check(!flag,'Unexpected flag');console.log(JSON.stringify({valid:manifest.lessons.length,byTopic:Object.fromEntries([...new Set(manifest.lessons.map(l=>l.topicCode))].map(k=>[k,manifest.lessons.filter(l=>l.topicCode===k).length])),databaseChanged:false}));return;}
 await import('dotenv/config');
 const email=process.env.LEARNING_OPERATOR_EMAIL;
 check(process.env.DATABASE_URL&&email,'Database and verified operator email required');
 check(process.env.NODE_ENV!=='production'||process.env.RAILWAY_HEALTH_ONLY==='1','Keep public production API restricted during release');
 check((mode==='--apply'||mode==='--register-source')?flag==='--confirm-rights':flag==='--confirm-human-reviewed'&&uuid(arg),'Explicit review/rights confirmation required');
 const notes=process.env.LEARNING_REVIEW_NOTES?.trim();
 if(mode==='--publish')check(notes&&notes.length>=20&&notes.length<=4000,'Private human review notes required');
 const {PrismaClient}=await import('@prisma/client');const {PrismaPg}=await import('@prisma/adapter-pg');
 const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
 try{
  const value=await db.$transaction(tx=>mode==='--register-source'?registerSource(tx,source,email):mode==='--apply'?stage(tx,manifest,email):publish(tx,arg,email,notes,process.env.LEARNING_EXPECTED_CHECKSUM),{isolationLevel:'Serializable',timeout:120000});
  console.log(JSON.stringify(value));
 }finally{await db.$disconnect();}
}
main().catch(()=>{console.error('Learning operation failed. Review input, source authorization, operator and database privately.');process.exitCode=1;});
