import { fail, uuid } from '../attempts/practice-persistence.mjs';
const levels=['easy','medium','hard'];
const outcomes=['valid','malformed','duplicate'];
const states=['quarantined','pending','approved','rejected'];
const bad=()=>fail('VALIDATION_ERROR','Invalid review input');
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const bounded=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
export function listInput(q={}){
 if(!plain(q)||Object.keys(q).some(k=>!['batchId','cursor','limit','parserOutcome','reviewStatus'].includes(k))||!uuid(q.batchId)||q.cursor!==undefined&&!uuid(q.cursor)||q.parserOutcome!==undefined&&!outcomes.includes(q.parserOutcome)||q.reviewStatus!==undefined&&!states.includes(q.reviewStatus))bad();
 const limit=q.limit===undefined?25:Number(q.limit);if(!/^[1-9]\d*$/.test(String(q.limit??25))||!Number.isInteger(limit)||limit>100)bad();
 return {batchId:q.batchId,cursor:q.cursor,limit,parserOutcome:q.parserOutcome,reviewStatus:q.reviewStatus};
}
export function proposalInput(p){
 if(!plain(p)||Object.keys(p).some(k=>!['topicId','difficulty','correctOptionId','explanation','notes','expectedRevision'].includes(k))||!uuid(p.topicId)||!levels.includes(p.difficulty)||!['A','B','C','D'].includes(p.correctOptionId)||!bounded(p.explanation,12000)||!bounded(p.notes,4000)||!Number.isSafeInteger(p.expectedRevision)||p.expectedRevision<0)bad();
 return {topicId:p.topicId,difficulty:p.difficulty,correctOptionId:p.correctOptionId,explanation:p.explanation.trim(),notes:p.notes.trim(),expectedRevision:p.expectedRevision};
}
export function appendProposal(record,p,actor,now=new Date()){
 const payload=record.payload;
 if(record.parserOutcome!=='valid'||record.reviewStatus!=='quarantined'||record.questionVersionId||!plain(payload)||!plain(payload.sourcePayload)||!Array.isArray(payload.sourcePayload.options)||payload.sourcePayload.options.length!==4)fail('CONFLICT','Only valid quarantined external records can receive a proposal');
 const history=payload.reviewProposals??[];
 if(!Array.isArray(history)||history.length>=20||history.length!==p.expectedRevision)fail('CONFLICT','Review revision changed or limit reached; reload record');
 const {expectedRevision,...fields}=p;
 return {...payload,reviewProposals:[...history,{...fields,revision:history.length+1,reviewerId:actor,createdAt:now.toISOString()}]};
}
