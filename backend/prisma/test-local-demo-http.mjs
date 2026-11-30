import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {assertDemo} from '../src/security/demo-mode.mjs';
assertDemo();
const email='student@example.invalid',password=process.env.IQRAVERSE_DEMO_PASSWORD,port=Number(process.env.PORT||3001);
assert.ok(password&&Number.isInteger(port)&&port>0&&port<=65535);
const base='http://127.0.0.1:'+port+'/api/v1';
let session,active;
async function req(path,status,method='GET',body,headers={},access=session?.accessToken){
 const payload=body===undefined?undefined:JSON.stringify(body);
 const h={...headers,...(access?{Authorization:'Bearer '+access}:{}),...(payload===undefined?{}:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)})};
 const response=await new Promise((resolve,reject)=>{
  const r=http.request(base+path,{method,headers:h},s=>{let raw='';s.setEncoding('utf8');s.on('data',c=>{raw+=c;if(raw.length>2*1024*1024)s.destroy(Error('Oversized response'));});s.on('error',reject);s.on('end',()=>resolve({status:s.statusCode,raw}));});
  r.on('error',reject);r.setTimeout(60000,()=>r.destroy(Error('Request timeout')));r.end(payload);
 });
 assert.equal(response.status,status,path+' returned HTTP '+response.status);
 return JSON.parse(response.raw);
}
const native={'X-IqraVerse-Client':'native'};
const idempotent=()=>({'Idempotency-Key':randomUUID()});
try {
 assert.equal((await req('/health',200)).status,'ok');
 await req('/exams/variants',401);
 session=await req('/auth/login',200,'POST',{email,password},native);
 assert.equal((await req('/me',200)).email,email);
 const variants=await req('/exams/variants',200);
 const v=variants.find(x=>x.examCode==='NSCT');assert.ok(v);
 const subjects=await req('/exams/variants/'+v.id+'/subjects',200);
 assert.equal(subjects.length,10);assert.equal(subjects.reduce((n,s)=>n+s.topics.length,0),149);
 const blueprints=await req('/exams/variants/'+v.id+'/blueprints',200);
 const b=blueprints.find(x=>x.name.includes('DEMO'));assert.ok(b);assert.equal(b.sections.reduce((n,s)=>n+s.quota,0),100);
 let lesson,topic;
 for(const s of subjects){for(const t of s.topics){const rows=await req('/learning/topics/'+t.id+'/lessons',200);if(rows.length){lesson=rows[0];topic=t;break;}}if(lesson)break;}
 assert.ok(lesson,'At least one sample lesson required');
 assert.ok((await req('/learning/lessons/'+lesson.id,200)).bodyText.startsWith('DEMO ONLY'));
 const practice=await req('/attempts/custom',201,'POST',{variantId:v.id,topicIds:[topic.id],difficulty:'mixed',count:1},idempotent());
 assert.equal(practice.items.length,1);assert.ok(!('correctOptionId' in practice.items[0]));
 await req('/attempts/'+practice.id+'/answers/'+practice.items[0].id,200,'PUT',{answer:practice.items[0].options[0].id});
 const pr=await req('/attempts/'+practice.id+'/submit',200,'POST');assert.equal(pr.availableMarks,1);
 const key=idempotent();
 const mock=await req('/attempts/mock',201,'POST',{blueprintId:b.id},key);active=mock.id;
 assert.equal(mock.items.length,100);assert.equal(new Set(mock.items.map(i=>i.id)).size,100);
 assert.equal(Date.parse(mock.deadlineAt)-Date.parse(mock.startedAt),7200000);
 assert.ok(mock.items.every(i=>!('correctOptionId' in i)&&!('explanation' in i)&&!('answerKeyJson' in i)));
 assert.equal((await req('/attempts/mock',201,'POST',{blueprintId:b.id},key)).id,mock.id);
 assert.equal((await req('/learning/lessons/'+lesson.id,409)).code,'ACTIVE_SECURE_MOCK');
 assert.equal((await req('/learning/topics/'+topic.id+'/lessons',409)).code,'ACTIVE_SECURE_MOCK');
 await req('/attempts/'+active+'/result',409);
 await req('/attempts/'+active+'/answers/'+mock.items[0].id,200,'PUT',{answer:mock.items[0].options[0].id});
 const event=()=>({eventId:randomUUID(),type:'screen_away'});
 const ev=event(),ep='/attempts/'+active+'/integrity-events';
 assert.equal((await req(ep,200,'POST',ev)).integrity.countedViolations,1);
 assert.equal((await req(ep,200,'POST',ev)).integrity.countedViolations,1);
 assert.equal((await req(ep,200,'POST',event())).integrity.countedViolations,2);
 const last=await req(ep,200,'POST',event());assert.equal(last.status,'submitted');assert.equal(last.completionReason,'violation_limit');
 const result=await req('/attempts/'+active+'/result',200);active=undefined;
 assert.equal(result.availableMarks,100);assert.equal(result.objectiveAnswered,1);
 assert.equal(result.subjectBreakdown.length,10);assert.equal(result.subjectBreakdown.reduce((n,s)=>n+s.totalQuestions,0),100);
 assert.equal(result.subjectBreakdown.reduce((n,s)=>n+s.earnedMarks,0),result.earnedMarks);
 assert.equal((await req('/learning/lessons/'+lesson.id,200)).id,lesson.id);
 console.log('PASS local HTTP: auth, 149 topics, lesson access, custom practice, 100-item mock, idempotency, mock lesson lock, integrity event deduplication, subject results, restored access');
} finally{
 if(active&&session)try{await req('/attempts/'+active+'/submit',200,'POST');}catch{console.error('Demo attempt still active; finish using same session before rerunning.');}
 if(session)try{await req('/auth/logout',200,'POST',{refreshToken:session.refreshToken},native);}catch{console.error('Demo logout failed');}
}
