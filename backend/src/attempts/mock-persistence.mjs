// Review candidate: DB-backed mock engine, owner/session locks and server deadline.
// No public activation; run transaction and expiry-worker tests before deployment.
import {createHash,randomUUID,randomInt} from 'node:crypto';
import {assembleMock,subjectResults,NSCT_QUOTAS,NSCT_DURATION_SECONDS} from './nsct-mock-production-core.mjs';
import {mockTransition} from './mock-transition.mjs';
import {publicItem,gradePractice} from './practice-core.mjs';
import * as argon2 from 'argon2';
import {takeAuthBudget} from '../auth/production-rate.mjs';
import {studentConfig,studentEmailAllowed} from '../auth/student-release-policy.mjs';
import {provisionalEnabled,provisionalWhere,provisionalTrail,provisionalEligible} from './provisional-bank.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const fail=(code,message=code)=>{throw Object.assign(Error(message),{code});};
const check=(v,code)=>{if(!v)fail(code);};
const include={assessment:{select:{blueprintId:true}},items:{orderBy:{position:'asc'},include:{answer:true}}};
const state=a=>({policy:a.integrityPolicy,countedViolations:a.countedViolations,flagged:a.flagged});
const eventDto=(a,now)=>({attemptId:a.id,status:a.status,integrity:state(a),completionReason:a.completionReason,serverTime:now});
const dto=(a,now)=>({id:a.id,mode:a.mode,status:a.status,variantId:a.variantId,syllabusVersionId:a.syllabusVersionId,blueprintId:a.assessment.blueprintId,startedAt:a.startedAt,deadlineAt:a.deadlineAt,items:a.items.map(i=>publicItem({...i.presentation,id:i.id,marks:Number(i.marks)})),savedAnswers:a.items.filter(i=>i.answer).map(i=>({itemId:i.id,answer:i.answer.answer})),serverTime:now,integrity:state(a),completionReason:a.completionReason});
function result(a){
 check(a.status!=='active'&&a.resultSnapshot&&a.submittedAt,'ATTEMPT_ACTIVE');
 return {...a.resultSnapshot,attemptId:a.id,mode:a.mode,variantId:a.variantId,syllabusVersionId:a.syllabusVersionId,blueprintId:a.assessment.blueprintId,submittedAt:a.submittedAt,integrity:state(a),completionReason:a.completionReason};
}
async function time(tx){return (await tx.$queryRaw`SELECT clock_timestamp() AS now`)[0].now;}
async function withActor(db,auth,fn){
 const userId=auth?.user?.id,sessionFamilyId=auth?.familyId;
 check(uuid(userId)&&uuid(sessionFamilyId),'UNAUTHENTICATED');
 // Lock order is shared with practice and analytics (owner before family/attempt).
 return db.$transaction(async tx=>{
  check((await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`).length===1,'UNAUTHENTICATED');
  check((await tx.$queryRaw`SELECT id FROM auth_session_families WHERE id=${sessionFamilyId}::uuid FOR UPDATE`).length===1,'UNAUTHENTICATED');
  const now=await time(tx);
  const family=await tx.authSessionFamily.findFirst({where:{id:sessionFamilyId,userId,revokedAt:null,expiresAt:{gt:now},user:{status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'student'}},none:{revokedAt:null,role:{name:{not:'student'}}}}}},include:{user:{select:{email:true}}}});
  check(family&&(process.env.NODE_ENV!=='production'||(['web','native'].includes(family.transport)&&studentEmailAllowed(family.user.email))),'UNAUTHENTICATED');
  return fn(tx,{userId,sessionFamilyId},now);
 },{timeout:30000});
}
async function owned(tx,actor,id){
 check(uuid(id),'VALIDATION_ERROR');
 const a=await tx.attempt.findFirst({where:{id,userId:actor.userId,mode:'mock'},include});
 check(a,'NOT_FOUND');check(a.sessionFamilyId===actor.sessionFamilyId,'FORBIDDEN');
 return a;
}
async function finalize(tx,a,t,now){
 const items=a.items.map(i=>({...i.presentation,id:i.id,topicId:i.topicId,marks:Number(i.marks),correctOptionId:i.correctOptionId,explanation:i.explanation}));
 const answers=new Map(a.items.filter(i=>i.answer).map(i=>[i.id,i.answer.answer]));
 const grade=gradePractice(items,answers);
 // Subject DTO extension is proposed; percent uses the shared analytics 0–100 scale.
 const subjectBreakdown=subjectResults(items,answers).map(s=>({...s,accuracy:s.accuracy===null?null:s.accuracy*100}));
 for(const row of grade.review)if(row.submittedAnswer!==null)await tx.attemptAnswer.update({where:{itemId:row.itemId},data:{isCorrect:row.gradingStatus==='correct',earnedMarks:row.earnedMarks}});
 const updated=await tx.attempt.update({where:{id:a.id},data:{status:t.status,submittedAt:now,completionReason:t.completionReason,countedViolations:t.countedViolations,flagged:t.flagged,earnedMarks:grade.earnedMarks,resultSnapshot:{...grade,subjectBreakdown}},include});
 return updated;
}
async function expireExisting(tx,actor,now){
 // Other-session expired attempts may be finalized by server; no result is disclosed to that session.
 const a=await tx.attempt.findFirst({where:{userId:actor.userId,mode:'mock',status:'active'},include});
 if(!a)return null;
 if(a.deadlineAt<=now)return finalize(tx,a,{status:'expired',completionReason:'deadline',countedViolations:a.countedViolations,flagged:a.flagged},now);
 return a;
}
export function createMock(db,auth,body,key){
 check(body&&Object.keys(body).length===1&&uuid(body.blueprintId)&&typeof key==='string'&&key.trim()&&key.length<=128,'VALIDATION_ERROR');
 const blueprintId=body.blueprintId.toLowerCase(),requestHash=createHash('sha256').update(blueprintId).digest('hex');
 return withActor(db,auth,async(tx,actor,now)=>{
  const existing=await expireExisting(tx,actor,now);
  const replay=await tx.idempotencyRecord.findUnique({where:{userId_operation_key:{userId:actor.userId,operation:'mock',key}}});
  if(replay){
    check(replay.requestHash===requestHash,'IDEMPOTENCY_CONFLICT');
    const old=await owned(tx,actor,replay.attemptId);
    return {value:dto(old,now)};
  }
  if(existing?.status==='active')return {error:'ACTIVE_SECURE_MOCK'};
  const b=await tx.blueprint.findFirst({where:{id:blueprintId,status:'published',variant:{isActive:true,exam:{isActive:true,code:'NSCT'}},syllabus:{status:'published'}},include:{sections:{include:{subject:true}}}});
  check(b,'NOT_FOUND');
  const p=b.integrityPolicy,s=b.scoringPolicy;
  check(b.isFullLength&&b.durationSeconds===NSCT_DURATION_SECONDS&&b.difficultyQuotas===null&&b.reviewedAt&&b.reviewedById&&b.evidenceReference?.trim()&&s?.correct===1&&s.incorrect===0&&s.unanswered===0&&p?.required===true&&p.version==='secure-v1'&&p.violationLimit===3&&p.graceSeconds===3&&b.sections.length===10&&b.sections.every(x=>x.quota===NSCT_QUOTAS[x.subject.code]&&x.syllabusVersionId===b.syllabusVersionId&&Array.isArray(x.formats)&&x.formats.length===1&&x.formats[0]==='single_select'),'INVALID_BLUEPRINT');
  if(b.retakeLimit!==null){
    const count=await tx.attempt.count({where:{userId:actor.userId,mode:'mock',assessment:{blueprintId:b.id}}});
    check(count<b.retakeLimit,'RETAKE_LIMIT');
  }
  const rows=await tx.questionVersion.findMany({where:{status:'approved',isCurrent:true,format:'single_select',source:{code:{not:{startsWith:'NSCT_ORIGINAL_FIXTURE'}},rightsStatus:'authorized',reviewedAt:{not:null},reviewedById:{not:null},rightsEvidence:{not:null}},question:{scope:'platform',topic:{chapter:{subject:{syllabusVersionId:b.syllabusVersionId}}}},stagingRecords:{some:{reviewStatus:'approved',parserOutcome:'valid',batch:{status:'completed',parserVersion:'private-reviewed-v1'}}}},include:{source:true,question:{include:{topic:{include:{chapter:{include:{subject:true}}}}}},reviews:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1},stagingRecords:{where:{reviewStatus:'approved',parserOutcome:'valid',batch:{status:'completed',parserVersion:'private-reviewed-v1'}},include:{batch:true}}}});
  const provisional=provisionalEnabled()?await tx.questionVersion.findMany({where:{...provisionalWhere,format:'single_select',question:{scope:'platform',topic:{chapter:{subject:{syllabusVersionId:b.syllabusVersionId}}}}},include:{source:true,question:{include:{topic:{include:{chapter:{include:{subject:true}}}}}},stagingRecords:provisionalTrail}}):[];
  const candidates=[...rows,...provisional.filter(provisionalEligible).map(r=>({...r,provisional:true,reviews:[]}))].map(r=>({...r,topicId:r.question.topicId,subjectCode:r.question.topic.chapter.subject.code,variantId:b.variantId,syllabusVersionId:b.syllabusVersionId,scope:r.question.scope,rightsStatus:r.source.rightsStatus,rightsReviewed:Boolean(r.source.reviewedAt&&r.source.reviewedById&&r.source.rightsEvidence?.trim()),contentReviewed:r.reviews[0]?.decision==='approve'&&r.stagingRecords.some(st=>st.batch.sourceId===r.sourceId&&st.batch.inputChecksum===r.source.checksum&&st.topicId===r.question.topicId&&st.fingerprint===r.fingerprint)}));
  const items=assembleMock(candidates,{published:true,variantId:b.variantId,syllabusVersionId:b.syllabusVersionId,allowProvisional:provisionalEnabled()},randomInt);
  const byCode=new Map(b.sections.map(x=>[x.subject.code,x.subject]));
  const assessment=await tx.assessment.create({data:{variantId:b.variantId,syllabusVersionId:b.syllabusVersionId,blueprintId:b.id,mode:'mock',items:{create:items.map((i,n)=>({questionId:i.questionId,questionVersionId:i.questionVersionId,position:n+1}))}}});
  const startedAt=await time(tx),deadlineAt=new Date(startedAt.getTime()+b.durationSeconds*1000);
  const a=await tx.attempt.create({data:{userId:actor.userId,sessionFamilyId:actor.sessionFamilyId,assessmentId:assessment.id,variantId:b.variantId,syllabusVersionId:b.syllabusVersionId,mode:'mock',startedAt,deadlineAt,availableMarks:100,integrityPolicy:p,items:{create:items.map((i,n)=>{
    const id=randomUUID(),subject=byCode.get(i.subjectCode);
    return {id,questionId:i.questionId,questionVersionId:i.questionVersionId,topicId:i.topicId,position:n+1,marks:i.marks,correctOptionId:i.correctOptionId,explanation:i.explanation,presentation:{...publicItem({...i,id}),subjectId:subject.id,subjectName:subject.name}};
  })}},include});
  await tx.idempotencyRecord.create({data:{userId:actor.userId,operation:'mock',key,requestHash,attemptId:a.id}});
  return {value:dto(a,startedAt)};
 }).then(unwrap);
}
function unwrap(r){if(r.error)fail(r.error);return r.value;}
export function operateMock(db,auth,id,request){
 return withActor(db,auth,async(tx,actor,now)=>{
  // Recovery grants only read access to a finalized result, never the live attempt.
  if(request.action==='result'){
   check(uuid(id),'VALIDATION_ERROR');
   const recovered=await tx.attempt.findFirst({where:{id,userId:actor.userId,mode:'mock',status:{not:'active'}},include});
   if(recovered&&recovered.sessionFamilyId!==actor.sessionFamilyId){
    check(await tx.auditEvent.findFirst({where:{actorId:actor.userId,action:'mock_session_recovery',targetType:'attempt',targetId:id,evidenceReference:'lost-session-v1:'+actor.sessionFamilyId},select:{id:true}}),'FORBIDDEN');
    if(await tx.attempt.findFirst({where:{userId:actor.userId,mode:'mock',status:'active'},select:{id:true}}))return {error:'ACTIVE_SECURE_MOCK'};
    return {value:result(recovered)};
   }
  }
  let a=await owned(tx,actor,id);
  const event=request.action==='integrity';
  const prior=event&&uuid(request.eventId)?await tx.attemptIntegrityEvent.findUnique({where:{attemptId_eventId:{attemptId:id,eventId:request.eventId}}}):null;
  const t=mockTransition({...a,deadlineMs:a.deadlineAt?.getTime()},actor,request.action==='result'?{action:'read'}:request.action==='integrity'?request:{action:request.action},now.getTime(),Boolean(prior));
  if(t.acceptEvent)await tx.attemptIntegrityEvent.create({data:{attemptId:a.id,eventId:request.eventId,sessionFamilyId:actor.sessionFamilyId,type:'screen_away',receivedAt:now}});
  if(t.finalize)a=await finalize(tx,a,t,now);
  else if(t.acceptEvent)a=await tx.attempt.update({where:{id:a.id},data:{countedViolations:t.countedViolations,flagged:t.flagged},include});
  if(t.rejectAfterCommit)return {error:t.rejectAfterCommit};
  if(request.action==='save'){
   check(t.allowSave&&uuid(request.itemId)&&typeof request.answer==='string','VALIDATION_ERROR');
   const i=a.items.find(x=>x.id===request.itemId);
   check(i?.presentation.options.some(o=>o.id===request.answer),'VALIDATION_ERROR');
   await tx.attemptAnswer.upsert({where:{itemId:i.id},create:{itemId:i.id,answer:request.answer,savedAt:now},update:{answer:request.answer,savedAt:now}});
   return {value:{message:'Answer saved'}};
  }
  if(event)return {value:eventDto(a,now)};
  if(request.action==='submit'||request.action==='result'){
   if(a.status==='active')return {error:'ATTEMPT_ACTIVE'};
   if(await tx.attempt.findFirst({where:{userId:actor.userId,mode:'mock',status:'active',id:{not:a.id}},select:{id:true}}))return {error:'ACTIVE_SECURE_MOCK'};
   return {value:result(a)};
  }
  return {value:dto(a,now)};
 }).then(unwrap);
}

// Server-side expiry independent of browser, app and session availability.
// Multiple replicas can race safely; re-read after acquiring the same owner lock.
export async function expireDueMocks(db,limit=50){
 const rows=await db.$queryRaw`SELECT id,user_id AS "userId" FROM attempts WHERE mode='mock' AND status='active' AND deadline_at<=clock_timestamp() ORDER BY deadline_at LIMIT ${limit}`;
 let completed=0,failed=0;
 for(const row of rows){
  try{
   const done=await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${row.userId}::uuid FOR UPDATE`;
    const a=await tx.attempt.findFirst({where:{id:row.id,userId:row.userId,mode:'mock',status:'active'},include});
    const now=await time(tx);
    if(!a||a.deadlineAt>now)return false;
    await finalize(tx,a,{status:'expired',completionReason:'deadline',countedViolations:a.countedViolations,flagged:a.flagged},now);return true;
   },{timeout:30000});
   if(done)completed++;
  }catch{failed++;}
 }
 return {completed,failed};
}

// Explicit submission of saved answers after loss of the original session.
// No active-session transfer, deadline extension or invented integrity event.
export function discoverMockRecovery(db,auth){
 return withActor(db,auth,async(tx,actor,now)=>{
  const scope={userId:actor.userId,mode:'mock',sessionFamilyId:{not:actor.sessionFamilyId}};
  const select={id:true,status:true,deadlineAt:true};
  const a=await tx.attempt.findFirst({where:{...scope,status:'active'},select})??await tx.attempt.findFirst({where:{...scope,status:{not:'active'}},orderBy:{startedAt:'desc'},select});
  return {attempt:a?{attemptId:a.id,status:a.status,deadlineAt:a.deadlineAt,serverTime:now,action:'finalize_saved_answers'}:null};
 });
}
export async function recoverMock(db,auth,id,body){
 check(uuid(id)&&body&&Object.keys(body).length===2&&body.action==='finalize_saved_answers'&&typeof body.password==='string'&&body.password.length>=8&&body.password.length<=1024,'VALIDATION_ERROR');
 check(uuid(auth?.user?.id)&&uuid(auth?.familyId),'UNAUTHENTICATED');
 check(process.env.NODE_ENV==='production','FORBIDDEN');
 const cfg=studentConfig();
 if(!await takeAuthBudget(db,'mock-recovery',auth.user.id,cfg.rateSecret))fail('RATE_LIMITED');
 return withActor(db,auth,async(tx,actor,now)=>{
  const user=await tx.user.findUnique({where:{id:actor.userId},select:{passwordHash:true}});
  check(user&&await argon2.verify(user.passwordHash,body.password),'UNAUTHENTICATED');
  let a=await tx.attempt.findFirst({where:{id,userId:actor.userId,mode:'mock'},include});
  check(a,'NOT_FOUND');check(a.sessionFamilyId!==actor.sessionFamilyId,'FORBIDDEN');
  if(await tx.attempt.findFirst({where:{userId:actor.userId,mode:'mock',status:'active',id:{not:id}},select:{id:true}}))return {error:'ACTIVE_SECURE_MOCK'};
  const evidenceReference='lost-session-v1:'+actor.sessionFamilyId;
  const prior=await tx.auditEvent.findFirst({where:{actorId:actor.userId,action:'mock_session_recovery',targetType:'attempt',targetId:id,evidenceReference},select:{id:true}});
  if(prior){check(a.status!=='active','INVALID_SNAPSHOT');return {value:{recovery:'finalized',result:result(a)}};}
  await tx.$queryRaw`SELECT id FROM auth_session_families WHERE id=${a.sessionFamilyId}::uuid FOR UPDATE`;
  const currentTime=await time(tx);
  // Password hashing may take time: recheck the new session expiry.
  check(await tx.authSessionFamily.findFirst({where:{id:actor.sessionFamilyId,userId:actor.userId,revokedAt:null,expiresAt:{gt:currentTime}},select:{id:true}}),'UNAUTHENTICATED');
  if(a.status==='active'){
   await tx.authSessionFamily.updateMany({where:{id:a.sessionFamilyId,userId:actor.userId,revokedAt:null},data:{revokedAt:currentTime}});
   const expired=a.deadlineAt<=currentTime;
   a=await finalize(tx,a,{status:expired?'expired':'submitted',completionReason:expired?'deadline':'user_submit',countedViolations:a.countedViolations,flagged:a.flagged},currentTime);
  }
  await tx.auditEvent.create({data:{actorId:actor.userId,action:'mock_session_recovery',targetType:'attempt',targetId:id,evidenceReference}});
  return {value:{recovery:'finalized',result:result(a)}};
 }).then(unwrap);
}
