// Pure secure mock transition policy. NOT HTTP-wired.
// DB caller must lock owner, then attempt, read accepted event under lock,
// persist event + count + grading + terminal state atomically, and commit expiry
// before returning rejectAfterCommit. Use DB/server time, never request timestamps.
// Client reports are advisory, not proof of cheating. Grace is client coalescing policy.
function fail(code){throw Object.assign(Error(code),{code});}
export function mockTransition(attempt,actor,request,serverNow,alreadyAccepted=false){
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 if(!actor?.userId||!actor?.sessionFamilyId)fail('UNAUTHENTICATED');
 if(!attempt||attempt.userId!==actor.userId||attempt.mode!=='mock')fail('NOT_FOUND');
 if(attempt.sessionFamilyId!==actor.sessionFamilyId)fail('FORBIDDEN');
 const p=attempt.integrityPolicy;
 if(p?.required!==true||typeof p.version!=='string'||!p.version||!Number.isInteger(p.violationLimit)||p.violationLimit<1||
  !Number.isInteger(p.graceSeconds)||p.graceSeconds<0||!Number.isInteger(attempt.countedViolations)||attempt.countedViolations<0||
  !['active','submitted','expired'].includes(attempt.status)||!Number.isFinite(serverNow)||!Number.isFinite(attempt.deadlineMs))fail('INVALID_SNAPSHOT');
 if(!request||!['read','save','submit','integrity','expire'].includes(request.action))fail('VALIDATION_ERROR');
 const event=request.action==='integrity';
 if(event&&(!uuid(request.eventId)||request.type!=='screen_away'||Object.keys(request).some(k=>!['action','eventId','type'].includes(k))))fail('VALIDATION_ERROR');
 const unchanged={status:attempt.status,completionReason:attempt.completionReason??null,countedViolations:attempt.countedViolations,flagged:attempt.flagged===true,acceptEvent:false,finalize:false,allowSave:false};
 const finish=(status,reason,extra={})=>({...unchanged,status,completionReason:reason,finalize:true,...extra});
 if(attempt.status!=='active'){
  if(event&&!alreadyAccepted||request.action==='save')fail('ATTEMPT_FINALIZED');
  return unchanged;
 }
 // The caller must commit expiry before returning an error for late writes.
 if(serverNow>=attempt.deadlineMs)return finish('expired','deadline',{rejectAfterCommit:request.action==='save'||(event&&!alreadyAccepted)?'ATTEMPT_FINALIZED':null});
 if(event){
  if(alreadyAccepted)return unchanged;
  if(attempt.countedViolations>=p.violationLimit)fail('INVALID_SNAPSHOT');
  const count=attempt.countedViolations+1;
  if(count>=p.violationLimit)return finish('submitted','violation_limit',{countedViolations:count,flagged:true,acceptEvent:true});
  return {...unchanged,countedViolations:count,acceptEvent:true};
 }
 if(request.action==='submit')return finish('submitted','user_submit');
 if(request.action==='save')return {...unchanged,allowSave:true};
 return unchanged;
}
function selfTest(){
 let tests=0;const eq=(a,b)=>{if(a!==b)throw Error('Transition assertion failed');tests++;};const rejects=(fn,code)=>{try{fn()}catch(e){eq(e.code,code);return;}throw Error('Expected rejection');};
 const actor={userId:'u',sessionFamilyId:'s'},a={...actor,mode:'mock',status:'active',deadlineMs:1000,integrityPolicy:{required:true,version:'secure-v1',violationLimit:3,graceSeconds:3},countedViolations:0,flagged:false};
 const ev={action:'integrity',eventId:'01234567-89ab-4def-8123-456789abcdef',type:'screen_away'};
 eq(mockTransition(a,actor,ev,100).countedViolations,1);
 eq(mockTransition({...a,countedViolations:1},actor,ev,100,true).countedViolations,1);
 eq(mockTransition({...a,countedViolations:1},actor,ev,100,true).acceptEvent,false);
 const last=mockTransition({...a,countedViolations:2},actor,ev,100);
 eq(last.finalize,true);eq(last.flagged,true);eq(last.completionReason,'violation_limit');eq(last.countedViolations,3);
 const done={...a,status:'submitted',completionReason:last.completionReason,countedViolations:3,flagged:true};
 eq(mockTransition(done,actor,ev,101,true).finalize,false);
 rejects(()=>mockTransition(done,actor,ev,101),'ATTEMPT_FINALIZED');
 const expired=mockTransition(a,actor,ev,1000);
 eq(expired.status,'expired');eq(expired.acceptEvent,false);eq(expired.finalize,true);eq(expired.rejectAfterCommit,'ATTEMPT_FINALIZED');
 eq(mockTransition(a,actor,{action:'save'},999).allowSave,true);
 eq(mockTransition(a,actor,{action:'save'},1000).allowSave,false);
 eq(mockTransition(a,actor,{action:'submit'},1000).completionReason,'deadline');
 eq(mockTransition(a,actor,{action:'submit'},999).completionReason,'user_submit');
 rejects(()=>mockTransition(a,{...actor,sessionFamilyId:'other'},ev,1),'FORBIDDEN');
 rejects(()=>mockTransition(a,{...actor,userId:'other'},ev,1),'NOT_FOUND');
 rejects(()=>mockTransition(a,actor,{...ev,count:999},1),'VALIDATION_ERROR');
 return tests;
}
if(process.argv.includes('--self-test'))console.log('Mock transition assertions passed:',selfTest());
