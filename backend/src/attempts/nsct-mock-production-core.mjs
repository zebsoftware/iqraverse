// Server-only NSCT mock assembly and subject result core. Not HTTP-wired.
// Proposed NSCT platform rules: 100 single-select items, 7200 seconds, +1/0/0.
// Requires reviewed blueprint evidence, persisted snapshots, session binding, server timer,
// deduplicated integrity events and owner-locked finalization before release.
import {eligibleQuality,displayExplanation} from './provisional-bank.mjs';
export const NSCT_QUOTAS=Object.freeze({"NETWORKS_CLOUD":10,"PROGRAMMING":10,"DSA":10,"OS":5,"SE":10,"WEB":10,"AI_DATA":10,"CYBER":5,"DATABASES":10,"PROBLEM_SOLVING":20});
export const NSCT_DURATION_SECONDS=7200;
function fail(code,message){throw Object.assign(new Error(message),{code});}
export function assembleMock(candidates,scope,randomIndex){
  if(!scope?.published||typeof scope.variantId!=='string'||typeof scope.syllabusVersionId!=='string'||typeof randomIndex!=='function')fail('VALIDATION_ERROR','Published syllabus required');
  const groups=new Map(Object.keys(NSCT_QUOTAS).map(k=>[k,[]]));
  const seen=new Set();
  for(const c of candidates){
    if(!c||!groups.has(c.subjectCode)||c.variantId!==scope.variantId||c.syllabusVersionId!==scope.syllabusVersionId||
       c.scope!=='platform'||c.format!=='single_select'||!eligibleQuality(c,scope)||
       (c.contentReviewed!==true&&!(scope.allowProvisional===true&&c.provisional===true))||
       !['easy','medium','hard'].includes(c.difficulty)||typeof c.questionId!=='string'||!c.questionId||
       typeof c.id!=='string'||!c.id||typeof c.topicId!=='string'||!c.topicId||seen.has(c.questionId)||
       typeof c.prompt!=='string'||!c.prompt.trim()||typeof c.explanation!=='string'||(!c.explanation.trim()&&c.provisional!==true)||
       Number(c.marks)!==1||!Array.isArray(c.optionsJson)||c.optionsJson.length!==4||
       c.optionsJson.some(o=>typeof o?.id!=='string'||!o.id.trim()||typeof o.label!=='string'||!o.label.trim())||
       new Set(c.optionsJson.map(o=>o.id)).size!==4||
       new Set(c.optionsJson.map(o=>o.label.trim().toLowerCase())).size!==4||
       !c.optionsJson.some(o=>o.id===c.answerKeyJson?.optionId))continue;
    seen.add(c.questionId);
    groups.get(c.subjectCode).push(c);
  }
  function shuffled(values){
    const out=[...values];
    for(let i=out.length-1;i>0;i--){
      const j=randomIndex(i+1);
      if(!Number.isInteger(j)||j<0||j>i)fail('INVALID_RANDOM_SOURCE','Random source invalid');
      [out[i],out[j]]=[out[j],out[i]];
    }
    return out;
  }
  const gaps=Object.entries(NSCT_QUOTAS).filter(([k,n])=>groups.get(k).length<n).map(([k,n])=>({subjectCode:k,required:n,eligible:groups.get(k).length}));
  if(gaps.length)fail('INSUFFICIENT_QUESTION_BANK','Full NSCT quotas cannot be met');
  return shuffled(Object.entries(NSCT_QUOTAS).flatMap(([k,n])=>shuffled(groups.get(k)).slice(0,n))).map(c=>{
    const options=c.optionsJson.map(o=>({id:o.id,label:o.label}));
    return {questionId:c.questionId,questionVersionId:c.id,topicId:c.topicId,subjectCode:c.subjectCode,
      prompt:c.prompt,format:'single_select',options:c.shuffleOptions===true?shuffled(options):options,
      marks:1,correctOptionId:c.answerKeyJson.optionId,explanation:displayExplanation(c),...(c.provisional?{contentQuality:'provisional'}:{})};
  });
}
export function subjectResults(items,answers){
  // Only finalized server snapshots may enter this helper. Caller enforces finalization and ownership.
  if(!Array.isArray(items)||!(answers instanceof Map)||new Set(items.map(i=>i.id)).size!==items.length)fail('INVALID_SNAPSHOT','Invalid items');
  const ids=new Set(items.map(i=>i.id));
  for(const key of answers.keys())if(!ids.has(key))fail('INVALID_SNAPSHOT','Unknown answer item');
  const stats=new Map();
  for(const i of items){
    if(typeof i.id!=='string'||!i.id||typeof i.subjectId!=='string'||!i.subjectId||typeof i.subjectName!=='string'||!i.subjectName.trim()||
       i.marks!==1||!Array.isArray(i.options)||!i.options.some(o=>o.id===i.correctOptionId))fail('INVALID_SNAPSHOT','Invalid grading data');
    const s=stats.get(i.subjectId)??{subjectId:i.subjectId,subjectName:i.subjectName,totalQuestions:0,correct:0,incorrect:0,unanswered:0,availableMarks:0,earnedMarks:0};
    if(s.subjectName!==i.subjectName)fail('INVALID_SNAPSHOT','Inconsistent subject');
    s.totalQuestions++;s.availableMarks++;
    if(!answers.has(i.id))s.unanswered++;
    else{
      const a=answers.get(i.id);
      if(typeof a!=='string'||!i.options.some(o=>o.id===a))fail('INVALID_SNAPSHOT','Invalid answer');
      if(a===i.correctOptionId){s.correct++;s.earnedMarks++;}else s.incorrect++;
    }
    stats.set(i.subjectId,s);
  }
  return [...stats.values()].map(s=>({...s,accuracy:s.correct+s.incorrect===0?null:s.correct/(s.correct+s.incorrect)}));
}
function selfTest(){
  let tests=0;
  const equal=(a,b)=>{if(a!==b)throw Error('Mock core assertion failed');tests++;};
  const rejects=(fn,code)=>{try{fn();}catch(e){equal(e.code,code);return;}throw Error('Expected rejection');};
  const scope={published:true,variantId:'v',syllabusVersionId:'s'};
  const options=[{id:'A',label:'1'},{id:'B',label:'2'},{id:'C',label:'3'},{id:'D',label:'4'}];
  const rows=Object.entries(NSCT_QUOTAS).flatMap(([subjectCode,n])=>Array.from({length:n},(_,i)=>({subjectCode,questionId:subjectCode+i,id:'v'+subjectCode+i,topicId:'t'+subjectCode,variantId:'v',syllabusVersionId:'s',scope:'platform',format:'single_select',status:'approved',isCurrent:true,rightsStatus:'authorized',rightsReviewed:true,contentReviewed:true,difficulty:'medium',prompt:'Q',explanation:'E',marks:1,optionsJson:options,answerKeyJson:{optionId:'A'}})));
  const result=assembleMock(rows,scope,()=>0);
  equal(result.length,100);
  equal(new Set(result.map(i=>i.questionId)).size,100);
  for(const [code,count] of Object.entries(NSCT_QUOTAS))equal(result.filter(i=>i.subjectCode===code).length,count);
  rejects(()=>assembleMock(rows.slice(1),scope,()=>0),'INSUFFICIENT_QUESTION_BANK');
  rejects(()=>assembleMock([{...rows[0],rightsReviewed:false},...rows.slice(1)],scope,()=>0),'INSUFFICIENT_QUESTION_BANK');
  rejects(()=>assembleMock([{...rows[0],contentReviewed:false},...rows.slice(1)],scope,()=>0),'INSUFFICIENT_QUESTION_BANK');
  rejects(()=>assembleMock(rows,{...scope,published:false},()=>0),'VALIDATION_ERROR');
  const items=result.map((i,n)=>({...i,id:String(n),subjectId:i.subjectCode,subjectName:i.subjectCode}));
  const answers=new Map([[items[0].id,'A'],[items[1].id,'B']]);
  const stats=subjectResults(items,answers);
  equal(stats.reduce((n,s)=>n+s.totalQuestions,0),100);
  equal(stats.reduce((n,s)=>n+s.correct,0),1);
  equal(stats.reduce((n,s)=>n+s.incorrect,0),1);
  equal(stats.reduce((n,s)=>n+s.unanswered,0),98);
  equal(stats.reduce((n,s)=>n+s.earnedMarks,0),1);
  equal(stats.filter(s=>s.accuracy===null).length>=8,true);
  rejects(()=>subjectResults(items,new Map([['missing','A']])),'INVALID_SNAPSHOT');
  return tests;
}
if(process.argv.includes('--self-test'))console.log('NSCT mock and subject results assertions passed:',selfTest());
