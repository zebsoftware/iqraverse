// Explicit opt-in; applies to all authenticated students, not registration mode.
export const provisionalEnabled=()=>process.env.NODE_ENV==='production'&&process.env.STUDENT_PROVISIONAL_BANK_ENABLED==='1';
export const provisionalSource='NSCT_PREP_2026_PRIVATE_STAGING';
export const provisionalBatch='5f080a08-7760-4685-a4f1-0f576173b7bd';
export const provisionalWhere={status:'draft',isCurrent:false,version:1,source:{code:provisionalSource,version:1,rightsStatus:'authorized',reviewedAt:{not:null},reviewedById:{not:null},rightsEvidence:{not:null}},stagingRecords:{some:{batchId:provisionalBatch,reviewStatus:'pending',parserOutcome:'valid',batch:{status:'completed',parserVersion:'private-raw-v1'}}}};
export const provisionalTrail={where:{batchId:provisionalBatch,reviewStatus:'pending',parserOutcome:'valid',batch:{status:'completed',parserVersion:'private-raw-v1'}},include:{batch:true}};
export function provisionalEligible(r){
 if(!provisionalEnabled()||r.status!=='draft'||r.isCurrent!==false||r.version!==1||r.source?.code!==provisionalSource||r.source.version!==1||r.source.rightsStatus!=='authorized'||!r.source.reviewedAt||!r.source.reviewedById||!r.source.rightsEvidence?.trim())return false;
 return r.stagingRecords?.some(s=>{
 const q=s.payload,a=q?.correctIndex??q?.sourceCorrectIndex;
 return s.batchId===provisionalBatch&&s.reviewStatus==='pending'&&s.parserOutcome==='valid'&&s.batch.status==='completed'&&s.batch.parserVersion==='private-raw-v1'&&s.batch.sourceId===r.sourceId&&s.batch.inputChecksum===r.source.checksum&&s.topicId===r.question.topicId&&s.sourceRecordId===r.sourceRecordId&&q?.recordId===r.sourceRecordId&&q.prompt===r.prompt&&q.difficulty===r.difficulty&&Number.isInteger(a)&&a>=0&&a<4&&r.answerKeyJson?.optionId==='ABCD'[a]&&Array.isArray(q.options)&&q.options.length===4&&r.optionsJson?.length===4&&q.options.every((v,i)=>r.optionsJson[i]?.id==='ABCD'[i]&&r.optionsJson[i]?.label===v)&&r.explanation===(q.explanation||'');
 })===true;
}
export function eligibleQuality(r,scope){
 const provisional=scope?.allowProvisional===true&&r.provisional===true&&r.status==='draft'&&r.isCurrent===false;
 const reviewed=r.status==='approved'&&r.isCurrent===true;
 return (provisional||reviewed)&&r.rightsStatus==='authorized'&&r.rightsReviewed===true;
}
export const displayExplanation=r=>r.explanation?.trim()?r.explanation:'Explanation not available; source answer pending verification.';
