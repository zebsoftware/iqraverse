import { fail, uuid, withOwner } from '../attempts/practice-persistence.mjs';
import { listInput, proposalInput, appendProposal } from './nsct-admin-core.mjs';
const code='NSCT_PREP_2026';
export const meta={id:true,batchId:true,sourceRecordId:true,sourcePage:true,sourceSection:true,sourceQuestionNo:true,parserOutcome:true,reviewStatus:true,issues:true,topicId:true,difficulty:true,questionVersionId:true};
export async function requireAdmin(tx,userId){
 const role=await tx.user.findFirst({where:{id:userId,status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'admin'}}}},select:{id:true}});
 if(!role)fail('FORBIDDEN','Administrator required');
}
const sourceScope={batch:{status:'completed',source:{code}}};
function run(prisma,auth,fn){return withOwner(prisma,auth,async(tx,userId)=>{await requireAdmin(tx,userId);return fn(tx,userId);});}
export function sources(prisma,auth){return run(prisma,auth,async tx=>{
 const rows=await tx.source.findMany({where:{code},select:{id:true,code:true,title:true,rightsStatus:true,importBatches:{select:{id:true,status:true,expectedCount:true}}}});
 for(const s of rows)for(const b of s.importBatches){const groups=await tx.importStagingRecord.groupBy({by:['parserOutcome','reviewStatus'],where:{batchId:b.id},_count:{_all:true}});b.counts=groups.map(g=>({parserOutcome:g.parserOutcome,reviewStatus:g.reviewStatus,count:g._count._all}));}
 return rows;
});}
export function records(prisma,auth,query){const q=listInput(query);return run(prisma,auth,async tx=>{
 const where={...sourceScope,batchId:q.batchId,...(q.parserOutcome?{parserOutcome:q.parserOutcome}:{}),...(q.reviewStatus?{reviewStatus:q.reviewStatus}:{})};
 if(q.cursor&&!await tx.importStagingRecord.findFirst({where:{...where,id:q.cursor},select:{id:true}}))fail('VALIDATION_ERROR','Invalid cursor for this filter');
 const rows=await tx.importStagingRecord.findMany({where:{...where,...(q.cursor?{id:{gt:q.cursor}}:{})},orderBy:{id:'asc'},take:q.limit+1,select:meta});
 return {items:rows.slice(0,q.limit),nextCursor:rows.length>q.limit?rows[q.limit-1].id:null};
});}
export function detail(prisma,auth,id){if(!uuid(id))fail('VALIDATION_ERROR','Invalid record ID');return run(prisma,auth,async tx=>{
 const r=await tx.importStagingRecord.findFirst({where:{...sourceScope,id},select:{...meta,payload:true}});if(!r)fail('NOT_FOUND','Record not found');return r;
});}
export function propose(prisma,auth,id,body){if(!uuid(id))fail('VALIDATION_ERROR','Invalid record ID');const p=proposalInput(body);return run(prisma,auth,async(tx,userId)=>{
 await tx.$queryRaw`SELECT id FROM import_staging_records WHERE id = ${id}::uuid FOR UPDATE`;
 const r=await tx.importStagingRecord.findFirst({where:{...sourceScope,id}});if(!r)fail('NOT_FOUND','Record not found');
 const topic=await tx.topic.findFirst({where:{id:p.topicId,chapter:{subject:{syllabusVersion:{edition:'annexure-a-v1',status:{in:['draft','published']},variant:{code:'IT_GRADUATES',exam:{code:'NSCT'}}}}}},select:{id:true}});if(!topic)fail('VALIDATION_ERROR','Topic outside NSCT edition');
 const payload=appendProposal(r,p,userId);await tx.importStagingRecord.update({where:{id},data:{payload}});
 return {id,revision:payload.reviewProposals.length,reviewStatus:'quarantined',published:false};
});}
