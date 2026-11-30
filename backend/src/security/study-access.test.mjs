import test from 'node:test';
import assert from 'node:assert/strict';
import {withStudyAccess} from './study-access.mjs';
import {listLessons,getLesson} from '../learning/learning-persistence.mjs';
const userId='00000000-0000-4000-8000-000000000001',familyId='00000000-0000-4000-8000-000000000002',id='00000000-0000-4000-8000-000000000003',other='00000000-0000-4000-8000-000000000004';
const auth={user:{id:userId},familyId};
const row={id,topicId:id,code:'INTRO',version:1,sortOrder:1,resourceVersion:{title:'Example',summary:'Summary',bodyText:'Original lesson',reviewedById:other,reviewNotes:'Independent review',resource:{ownerId:userId},source:{title:'Original material',rightsEvidence:'Private rights reference'}}};
function fake({active=false,family=true,owner=true,lesson=row,topic=true}={}){
 const calls=[];
 const tx={
  $queryRaw:async(parts,...values)=>{calls.push(parts.join('?'));return parts.join('').includes('FROM users')?(owner?[{id:userId}]:[]):[{id:familyId}];},
  authSessionFamily:{findFirst:async()=>family?{id:familyId,transport:'native'}:null},
  attempt:{findFirst:async({where})=>{calls.push(where);return active?{id:other}:null;}},
  topic:{findFirst:async()=>topic?{id}:null},
  curriculumLesson:{findMany:async({where})=>{calls.push(where);return lesson?[lesson]:[];},findFirst:async({where})=>{calls.push(where);return lesson;}}
 };
 return {calls,db:{$transaction:async(fn)=>fn(tx)}};
}
test('active mock blocks lesson list and content on any session of account',async()=>{
 const f=fake({active:true});
 await assert.rejects(listLessons(f.db,auth,id),{code:'ACTIVE_SECURE_MOCK'});
 await assert.rejects(getLesson(f.db,auth,id),{code:'ACTIVE_SECURE_MOCK'});
 assert.ok(f.calls.filter(x=>x?.mode==='mock').every(x=>x.userId===userId&&!('sessionFamilyId' in x)));
 assert.ok(!f.calls.some(x=>x?.resourceVersion));
});
test('shared transaction locks owner and session before allowing study',async()=>{
 const f=fake();assert.equal(await withStudyAccess(f.db,auth,async()=>42),42);
 assert.match(f.calls[0],/FROM users/);assert.match(f.calls[1],/FROM auth_session_families/);
});
test('revoked session and missing owner fail closed',async()=>{
 await assert.rejects(getLesson(fake({family:false}).db,auth,id),{code:'UNAUTHENTICATED'});
 await assert.rejects(getLesson(fake({owner:false}).db,auth,id),{code:'UNAUTHENTICATED'});
});
test('list excludes private notes, body and rights evidence',async()=>{
 const f=fake();const out=await listLessons(f.db,auth,id);
 assert.deepEqual(out,[{id,topicId:id,code:'INTRO',version:1,sortOrder:1,title:'Example',summary:'Summary'}]);
 const where=f.calls.find(x=>x?.resourceVersion);
 assert.equal(where.status,'published');assert.equal(where.resourceVersion.reviewStatus,'approved');assert.equal(where.resourceVersion.source.rightsStatus,'authorized');
});
test('detail returns safe approved text only',async()=>{
 const out=await getLesson(fake().db,auth,id);
 assert.equal(out.bodyText,'Original lesson');assert.equal(out.sourceTitle,'Original material');
 assert.ok(!('rightsEvidence' in out)&&!('reviewNotes' in out)&&!('reviewedById' in out));
});
test('self-review and missing rights evidence fail closed',async()=>{
 const self={...row,resourceVersion:{...row.resourceVersion,reviewedById:userId}};
 await assert.rejects(getLesson(fake({lesson:self}).db,auth,id),{code:'NOT_FOUND'});
 const noRights={...row,resourceVersion:{...row.resourceVersion,source:{...row.resourceVersion.source,rightsEvidence:' '}}};
 assert.deepEqual(await listLessons(fake({lesson:noRights}).db,auth,id),[]);
});
test('invalid IDs and unpublished/missing topics are rejected',async()=>{
 await assert.rejects(getLesson(fake().db,auth,'bad'),{code:'VALIDATION_ERROR'});
 await assert.rejects(listLessons(fake({topic:false}).db,auth,id),{code:'NOT_FOUND'});
});
