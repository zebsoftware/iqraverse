// Consolidated operator-run release, not a deployment service. Never manufactures approvals.
import 'dotenv/config';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {studentConfig,registrationMode} from '../src/auth/student-release-policy.mjs';
const host='iqraverse-production-c4667bc0.up.railway.app',root=dirname(fileURLToPath(import.meta.url));
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const digest=b=>createHash('sha256').update(b).digest('hex');
const reference=x=>typeof x==='string'&&x.trim().length>=10&&x.length<=500;
const email=x=>typeof x==='string'&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(x)&&x.length<=254;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function readJson(file,max=20*1024*1024){const bytes=readFileSync(file);check(bytes.length<=max,'Private input too large');return {bytes,data:JSON.parse(bytes.toString('utf8'))};}
function pinned(entry,dir){check(entry&&typeof entry.file==='string'&&hex(entry.sha256),'Manifest path and SHA-256 required');const file=resolve(dir,entry.file);const x=readJson(file);check(digest(x.bytes)===entry.sha256,'Manifest SHA-256 differs from review');return {...entry,file,data:x.data};}
export function validatePlan(p,mode='public',testRecipient=null){
 check(p&&p.version===1&&email(p.operatorEmail),'Versioned private plan and existing admin operator required');
 check(reference(p.backupReference)&&reference(p.ciReference),'Backup and exact green CI evidence required');
 check(p.ingress&&reference(p.ingress.reference)&&p.ingress.privateNetworkTrusted===true&&p.ingress.noPublicDatabase===true&&p.ingress.forwardingReviewed===true,'Actual ingress/network review evidence required');
 check(['public','team-only'].includes(mode)&&p.mail&&reference(p.mail.reference),'Registration mode and actual mail review evidence required');
 if(mode==='public')check(p.mail.verifiedDomain===true&&p.mail.independentInboxDelivery===true,'Verified sender and real independent inbox delivery evidence required');
 else if(testRecipient)check(p.mail.permittedInboxDelivery===true&&email(p.mail.permittedRecipient)&&p.mail.permittedRecipient.trim().toLowerCase()===testRecipient,'Actual delivery to the configured permitted Resend inbox required');
 else check(p.mail.verifiedDomain===true&&p.mail.permittedInboxDelivery===true,'Actual permitted inbox delivery and sender verification required');
 check(p.mockRecoveryApproval===undefined||p.mockRecoveryApproval===null||reference(p.mockRecoveryApproval),'Mock recovery review reference invalid');
 for(const k of ['questions','learningSources','learningBatches'])check(Array.isArray(p[k])&&p[k].length<=50,'Invalid manifest collection');
 for(const e of [...p.questions,...p.learningSources,...p.learningBatches])check(e&&typeof e.file==='string'&&hex(e.sha256),'Pinned private input required');
 for(const e of p.learningSources)check(email(e.operatorEmail),'Source reviewer required');
 for(const e of p.learningBatches)check(email(e.ownerEmail)&&email(e.reviewerEmail)&&e.ownerEmail.trim().toLowerCase()!==e.reviewerEmail.trim().toLowerCase()&&typeof e.reviewNotes==='string'&&e.reviewNotes.trim().length>=20&&e.reviewNotes.length<=4000&&e.allLessonsHumanReviewed===true,'Independent review of every included lesson required');
 for(const k of ['syllabusApproval','blueprintApproval'])check(p[k]===null||reference(p[k]),'Approval reference or null required');
 return p;
}
function command(name,args=[],env={}){
 const r=spawnSync(process.execPath,[resolve(root,name),...args],{cwd:resolve(root,'..'),env:{...process.env,...env},encoding:'utf8',timeout:180000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']});
 check(r.status===0&&!r.error,'Release step failed: '+name);
 return r.stdout;
}
function jsonCommand(name,args=[],env={}){return JSON.parse(command(name,args,env));}
function probe(protocol,method,path,headers={}){
 const transport=protocol==='https:'?https:http;
 return new Promise((res,rej)=>{
  const r=transport.request({hostname:host,method,path,headers,timeout:12000},s=>{
   let body='';s.setEncoding('utf8');s.on('data',x=>{body+=x;if(body.length>65536)s.destroy(Error('Oversized probe'));});s.on('error',rej);s.on('end',()=>res({status:s.statusCode,location:s.headers.location,body}));
  });r.on('timeout',()=>r.destroy(Error('Probe timeout')));r.on('error',rej);r.end();
 });
}
export async function checkIngress(){
 const path='/api/v1/health',normal=await probe('https:','GET',path);
 check(normal.status===200&&JSON.parse(normal.body).status==='ok','HTTPS health failed');
 // Never send real credentials over HTTP. Do not follow redirects.
 const redirects=[];
 for(const method of ['GET','POST']){
  const r=await probe('http:',method,path,{'X-Forwarded-Proto':'https'});
  const target=r.location?new URL(r.location,'http://'+host+path):null;
  const safe=[301,302,307,308].includes(r.status)&&target?.protocol==='https:'&&target.hostname===host;
  check(safe||[400,403,405,426].includes(r.status),'Plain HTTP not redirected or rejected');
  redirects.push({method,status:r.status});
 }
 const admin=await probe('https:','GET','/api/v1/admin/sources',{'X-IqraVerse-Client':'native'});
 check([403,404].includes(admin.status),'Administrative route unexpectedly exposed');
 // Health-only does not expose received headers. Operator's actual review is required;
 // these external probes are not evidence of the private network boundary/header overwrite.
 return {httpsHealth:true,plaintextChecks:redirects,adminBlocked:true,forwardingOverwrite:'operator-reviewed-not-observable-here'};
}
async function inventory(db){
 const r=jsonCommand('check-production-readiness.mjs');
 const s=await db.syllabusVersion.findFirst({where:{edition:'annexure-a-v1',variant:{code:'IT_GRADUATES',exam:{code:'NSCT'}}},select:{id:true}});
 let lessonCount=0,blueprintPublished=false;
 if(s){
  const lessons=await db.curriculumLesson.findMany({where:{status:'published',topic:{chapter:{subject:{syllabusVersionId:s.id,syllabusVersion:{status:'published',variant:{isActive:true,exam:{isActive:true}}}}}},resourceVersion:{reviewStatus:'approved',reviewedAt:{not:null},reviewedById:{not:null},reviewNotes:{not:null},source:{rightsStatus:'authorized',reviewedAt:{not:null},reviewedById:{not:null},rightsEvidence:{not:null}}}},select:{resourceVersion:{select:{reviewedById:true,reviewNotes:true,resource:{select:{ownerId:true}},source:{select:{rightsEvidence:true}}}}}});
  lessonCount=lessons.filter(l=>l.resourceVersion.reviewedById!==l.resourceVersion.resource.ownerId&&l.resourceVersion.reviewNotes?.trim()&&l.resourceVersion.source.rightsEvidence?.trim()).length;
  blueprintPublished=Boolean(await db.blueprint.findFirst({where:{syllabusVersionId:s.id,code:'NSCT_FULL',version:1,status:'published'},select:{id:true}}));
 }
 return {...r,lessonCount,blueprintPublished};
}
export function activationFlags(r,mockRecoveryApproved=false){
 const catalog=r.rolesReady===true&&r.migrationFailures===0&&r.syllabus?.publishedAndActive===true&&r.subjectCount===10&&r.topicCount===149&&r.weightsMatch===true;
 return {STUDENT_CATALOG_ENABLED:catalog?'1':'0',STUDENT_LEARNING_ENABLED:catalog&&r.lessonCount>0?'1':'0',STUDENT_PRACTICE_ENABLED:catalog&&r.totalEligible>0?'1':'0',
 STUDENT_ASSESSMENTS_ENABLED:catalog&&r.mockQuotaCoverage===true&&r.blueprintPublished===true&&mockRecoveryApproved?'1':'0'};
}
async function main(){
 const [mode,planPath,confirm,...rest]=process.argv.slice(2),apply=mode==='--apply';
 check(!rest.length&&planPath&&((mode==='--check'&&!confirm)||(apply&&confirm==='--confirm-reviewed-production-release')),'Use --check plan.json or --apply plan.json --confirm-reviewed-production-release');
 check(process.env.NODE_ENV==='production'&&process.env.AUTH_PUBLIC_HOST===host&&process.env.DATABASE_URL,'Existing production backend environment required');
 if(apply)check(process.env.RAILWAY_HEALTH_ONLY==='1','Restrict public API during publication');
 const url=new URL(process.env.DATABASE_URL);
 check(['postgres:','postgresql:'].includes(url.protocol)&&!['localhost','127.0.0.1','::1'].includes(url.hostname)&&!/(?:ci|demo|test|staging)(?:$|[_-])/i.test(url.pathname.slice(1)),'Production database required');
 const registration=registrationMode(process.env);
 check(['public','team-only'].includes(registration),'Production registration mode required');
 const plannedEnv={...process.env,RAILWAY_HEALTH_ONLY:'0',AUTH_INGRESS_REVIEWED:'1',STUDENT_REGISTRATION_MODE:registration,STUDENT_CATALOG_ENABLED:'0',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0',STUDENT_ASSESSMENTS_ENABLED:'0'};
 const cfg=studentConfig(plannedEnv);
 const path=resolve(planPath),plan=validatePlan(readJson(path,1024*1024).data,registration,cfg.mailTestRecipient),dir=dirname(path);
 const qs=plan.questions.map(e=>pinned(e,dir)),sources=plan.learningSources.map(e=>pinned(e,dir)),batches=plan.learningBatches.map(e=>pinned(e,dir));
 const baseEnv={NSCT_RELEASE_OPERATOR_EMAIL:plan.operatorEmail.trim().toLowerCase(),NSCT_SYLLABUS_APPROVAL_REFERENCE:plan.syllabusApproval||'',NSCT_BLUEPRINT_APPROVAL_REFERENCE:plan.blueprintApproval||''};
 // Planned configuration was validated without changing live settings.
 const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
 try{
  const actual=(await db.$queryRaw`SELECT current_database() AS name`)[0].name;
  check(actual===decodeURIComponent(url.pathname.slice(1)),'Unexpected database name');
  const ingress=await checkIngress(),before=await inventory(db);
  check(before.rolesReady&&before.migrationFailures===0&&before.subjectCount===10&&before.topicCount===149&&before.weightsMatch,'Database prerequisites failed');
  for(const q of qs)jsonCommand('release-private-nsct.mjs',['--check',q.file]);
  for(const b of batches)jsonCommand('manage-learning.mjs',['--check',b.file]);
  const stages=[];
  if(apply){
   if(plan.syllabusApproval){jsonCommand('publish-nsct-catalog.mjs',['--check'],baseEnv);stages.push({syllabus:jsonCommand('publish-nsct-catalog.mjs',['--apply','--confirm-reviewed-syllabus'],baseEnv)});}
   for(const q of qs){check(digest(readFileSync(q.file))===q.sha256,'Question manifest changed');stages.push({questions:jsonCommand('release-private-nsct.mjs',['--apply',q.file,'--confirm-human-reviewed'],baseEnv)});}
   for(const s of sources){check(digest(readFileSync(s.file))===s.sha256,'Source manifest changed');jsonCommand('manage-learning.mjs',['--register-source',s.file,'--confirm-rights'],{LEARNING_OPERATOR_EMAIL:s.operatorEmail});}
   for(const b of batches){
    check(digest(readFileSync(b.file))===b.sha256,'Lesson manifest changed');
    const owner={LEARNING_OPERATOR_EMAIL:b.ownerEmail};jsonCommand('manage-learning.mjs',['--apply',b.file,'--confirm-rights'],owner);
    let published=0;
    for(const l of b.data.lessons){
     const row=await db.curriculumLesson.findFirst({where:{code:l.code,version:l.version,topic:{code:l.topicCode,chapter:{subject:{syllabusVersion:{edition:'annexure-a-v1',variant:{code:'IT_GRADUATES',exam:{code:'NSCT'}}}}}}},select:{id:true}});
     check(row,'Staged reviewed lesson missing');
     const expected=digest(JSON.stringify([l.title,l.summary,l.bodyText]));
     jsonCommand('manage-learning.mjs',['--publish',row.id,'--confirm-human-reviewed'],{LEARNING_OPERATOR_EMAIL:b.reviewerEmail,LEARNING_REVIEW_NOTES:b.reviewNotes.trim(),LEARNING_EXPECTED_CHECKSUM:expected});published++;
    }stages.push({lessonsPublishedOrAlreadyPublished:published});
   }
   const current=await inventory(db);
   if(plan.blueprintApproval&&current.mockQuotaCoverage){
    jsonCommand('publish-nsct-reviewed.mjs',['--check'],baseEnv);
    stages.push({blueprint:jsonCommand('publish-nsct-reviewed.mjs',['--apply','--confirm-reviewed-release'],baseEnv)});
   }
  }
  const report=await inventory(db),flags=activationFlags(report,reference(plan.mockRecoveryApproval));
  const activation={STUDENT_REGISTRATION_MODE:registration,AUTH_EMAIL_DOMAIN_VERIFIED:cfg.mailTestRecipient?'0':'1',AUTH_INGRESS_REVIEWED:'1',RAILWAY_HEALTH_ONLY:'0',...flags};
  studentConfig({...process.env,...activation});
  console.log(JSON.stringify({mode:apply?'apply':'read-only',ingress,stages,report,activation,notice:'Apply variables only after successful exact-commit CI and genuine operator-reviewed evidence. Mocks require exact quotas, published blueprint and actual review of the audited recovery policy. No environment variables changed by this script.'},null,2));
 }finally{await db.$disconnect();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Consolidated release stopped. Check private evidence, manifest integrity, ingress, DB prerequisites and individual operation status; earlier completed transactions are preserved. Do not activate services from a failed run.');process.exitCode=1;});
