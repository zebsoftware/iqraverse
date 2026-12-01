import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePlan,activationFlags} from './consolidated-production-release.mjs';
const base={version:1,operatorEmail:'operator@example.invalid',backupReference:'CI test backup record',ciReference:'CI test exact SHA',ingress:{reference:'CI test ingress record',privateNetworkTrusted:true,noPublicDatabase:true,forwardingReviewed:true},mail:{reference:'CI test delivery record',verifiedDomain:true,independentInboxDelivery:true},syllabusApproval:null,blueprintApproval:null,questions:[],learningSources:[],learningBatches:[]};
test('plan refuses missing actual evidence fields and incomplete approvals',()=>{
 assert.equal(validatePlan(base),base);
 for(const p of [{backupReference:''},{ingress:{...base.ingress,forwardingReviewed:false}},{mail:{...base.mail,independentInboxDelivery:false}},{questions:[{file:'unreviewed.json'}]},{learningBatches:[{file:'lesson.json',sha256:'a'.repeat(64),ownerEmail:'a@example.invalid',reviewerEmail:'a@example.invalid',reviewNotes:'Synthetic review notes only',allLessonsHumanReviewed:true}]}])assert.throws(()=>validatePlan({...base,...p}));
});
test('activation is per-service, never assumes mock availability',()=>{
 const r={rolesReady:true,migrationFailures:0,syllabus:{publishedAndActive:true},subjectCount:10,topicCount:149,weightsMatch:true,lessonCount:0,totalEligible:0,mockQuotaCoverage:false,blueprintPublished:false};
 assert.deepEqual(activationFlags(r),{STUDENT_CATALOG_ENABLED:'1',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0',STUDENT_ASSESSMENTS_ENABLED:'0'});
 assert.deepEqual(activationFlags({...r,lessonCount:50,totalEligible:100,mockQuotaCoverage:true,blueprintPublished:true}),{STUDENT_CATALOG_ENABLED:'1',STUDENT_LEARNING_ENABLED:'1',STUDENT_PRACTICE_ENABLED:'1',STUDENT_ASSESSMENTS_ENABLED:'0'});
 assert.deepEqual(activationFlags({...r,migrationFailures:1,lessonCount:50,totalEligible:100}),{STUDENT_CATALOG_ENABLED:'0',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0',STUDENT_ASSESSMENTS_ENABLED:'0'});
});

test('team-only accepts evidence for exactly the configured permitted inbox, without custom domain',()=>{
 const recipient='team@example.invalid',p={...base,mail:{reference:'Actual permitted inbox record',permittedInboxDelivery:true,permittedRecipient:recipient,verifiedDomain:false}};
 assert.equal(validatePlan(p,'team-only',recipient),p);
 assert.throws(()=>validatePlan(p,'public'));
 assert.throws(()=>validatePlan(p,'team-only','other@example.invalid'));
 assert.throws(()=>validatePlan({...p,mail:{...p.mail,permittedInboxDelivery:false}},'team-only',recipient));
 assert.throws(()=>validatePlan(p,'team-only',null));
});

test('mock activation requires explicit recovery review, published blueprint and coverage',()=>{
 const r={rolesReady:true,migrationFailures:0,syllabus:{publishedAndActive:true},subjectCount:10,topicCount:149,weightsMatch:true,lessonCount:50,totalEligible:100,mockQuotaCoverage:true,blueprintPublished:true};
 assert.equal(activationFlags(r,true).STUDENT_ASSESSMENTS_ENABLED,'1');
 assert.equal(activationFlags(r,false).STUDENT_ASSESSMENTS_ENABLED,'0');
 assert.equal(activationFlags({...r,blueprintPublished:false},true).STUDENT_ASSESSMENTS_ENABLED,'0');
 assert.equal(activationFlags({...r,mockQuotaCoverage:false},true).STUDENT_ASSESSMENTS_ENABLED,'0');
});
