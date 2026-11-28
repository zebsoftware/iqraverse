import 'dotenv/config';import {randomUUID} from 'node:crypto';import assert from 'node:assert/strict';import http from 'node:http';
if(process.env.NODE_ENV==='production'||process.env.AUTH_LOCAL_HTTP!=='1'||process.env.AUTH_LOCAL_NATIVE!=='1')throw Error('Enable local auth and native flags first');
const email=process.argv[2];const password=process.env.IQRAVERSE_TEST_PASSWORD;if(email!=='student@example.com'||!password)throw Error('Supply local test email and IQRAVERSE_TEST_PASSWORD environment variable');
const port=Number(process.env.PORT||3001);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');const base=`http://127.0.0.1:${port}/api/v1`;
const native={'X-IqraVerse-Client':'native'};
// Use node:http, not fetch: fetch adds Sec-Fetch-Mode and is rejected by native transport.
async function call(path,status,{headers={},body,access,method}={}){
  const h={...headers};const payload=body===undefined?undefined:JSON.stringify(body);
  if(payload!==undefined){h['Content-Type']='application/json';h['Content-Length']=Buffer.byteLength(payload);}
  if(access)h.Authorization=`Bearer ${access}`;
  const r=await new Promise((resolve,reject)=>{
    const req=http.request(base+path,{method:method??(payload===undefined?'GET':'POST'),headers:h},res=>{
      let raw='';res.setEncoding('utf8');res.on('data',chunk=>{raw+=chunk;if(raw.length>1024*1024)res.destroy(new Error('Response too large'));});
      res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,raw,cookie:res.headers['set-cookie']?.[0]}));
    });req.on('error',reject);req.setTimeout(10000,()=>req.destroy(new Error('HTTP request timed out')));req.end(payload);
  });
  let data;try{data=JSON.parse(r.raw);}catch{throw new Error(`${path} returned non-JSON HTTP ${r.status}`);}
  const code=typeof data?.code==='string'&&/^[A-Z_0-9]{1,80}$/.test(data.code)?` (${data.code})`:'';
  assert.equal(r.status,status,`${path} HTTP ${r.status}${code}; expected ${status}`);
  return {data,cookie:r.cookie};
}
// This test intentionally persists a practice attempt on the dedicated local student.
const topicId='e1bbbba4-f4af-4001-bbd8-66b8c61b4a74';
let session,attemptId;
function checkPublic(a){
 assert.equal(a.items.length,1);const item=a.items[0];
 for(const key of ['correctAnswer','correctOptionId','answerKeyJson','explanation','isCorrect','earnedMarks']) assert.ok(!Object.hasOwn(item,key),`Premature disclosure: ${key}`);
 assert.ok(!Object.hasOwn(a,'resultSnapshot'),'Premature result snapshot');
 return item;
}
try {
 session=(await call('/auth/login',200,{headers:native,body:{email,password}})).data;
 assert.ok(session.accessToken&&session.refreshToken,'Missing login tokens');
 const access=session.accessToken;
 const api=async(path,status,opts={})=>(await call(path,status,{...opts,access})).data;
 assert.equal((await api('/me',200)).email,email);console.log('PASS student login');
 const variants=await api('/exams/variants',200);
 const variant=variants.find(v=>v.examCode==='NSCT');assert.ok(variant,'NSCT is not published');
 const subjects=await api(`/exams/variants/${variant.id}/subjects`,200);
 assert.ok(subjects.some(s=>s.topics.some(t=>t.id===topicId)),'Approved local fixture topic not found');
 console.log('PASS published NSCT catalog and topic');
 const body={variantId:variant.id,topicIds:[topicId],difficulty:'mixed',count:1,formats:['single_select']};
 const headers={'Idempotency-Key':randomUUID()};
 const a=await api('/attempts/custom',201,{headers,body});attemptId=a.id;
 assert.ok(attemptId);assert.equal(a.status,'active');const item=checkPublic(a);
 assert.equal(item.prompt,'A file transfer must deliver bytes in order and retransmit lost data. Which transport protocol supplies these properties?','Expected original TCP fixture; this test assumes it is the only eligible question in the topic');
 const correct=item.options.find(o=>o.label==='TCP');assert.ok(correct,'TCP fixture option missing');
 const replay=await api('/attempts/custom',201,{headers,body});assert.equal(replay.id,attemptId);
 const path=`/attempts/${attemptId}`;await api(`${path}/result`,409);checkPublic(await api(path,200));
 console.log('PASS quiz creation, idempotent replay and pre-submit answer protection');
 await api(`${path}/answers/${item.id}`,400,{method:'PUT',body:{answer:'not-an-option'}});
 await api(`${path}/answers/${item.id}`,200,{method:'PUT',body:{answer:correct.id}});
 const saved=await api(path,200);checkPublic(saved);assert.ok(saved.savedAnswers.some(x=>x.itemId===item.id&&x.answer===correct.id));
 console.log('PASS invalid option rejection and saved answer retrieval');
 const result=await api(`${path}/submit`,200,{method:'POST'});
 assert.equal(result.attemptId,attemptId);assert.equal(result.earnedMarks,1);assert.equal(result.availableMarks,1);assert.equal(result.objectiveCorrect,1);assert.equal(result.review[0].correctAnswer,correct.id);
 assert.deepEqual(await api(`${path}/result`,200),result);assert.deepEqual(await api(`${path}/submit`,200,{method:'POST'}),result);
 await api(`${path}/answers/${item.id}`,409,{method:'PUT',body:{answer:correct.id}});
 console.log('PASS grading (1/1), result retrieval and immutable finalization');
 const history=await api(`/attempts?variantId=${variant.id}&mode=practice`,200);assert.ok(history.items.some(x=>x.attemptId===attemptId));
 const progress=await api(`/progress/${variant.id}?mode=practice`,200);const topic=progress.topics.find(t=>t.topicId===topicId);
 assert.ok(topic&&topic.distinctAnswered>=1,'Progress did not include graded question');
 if(topic.distinctAnswered===1){assert.equal(topic.accuracy,100);assert.equal(topic.status,'insufficient');}
 console.log('PASS student history and topic progress');
 await api('/auth/logout',200,{headers:native,body:{refreshToken:session.refreshToken}});await api('/me',401);session=null;
 console.log('PASS logout and revoked access');console.log(`PASS NSCT practice end-to-end; saved test attempt ${attemptId}`);
}finally{
 if(session)try{await call('/auth/logout',200,{headers:native,body:{refreshToken:session.refreshToken},access:session.accessToken});}catch{console.error('Test session cleanup failed. Revoke it locally.');}
 if(attemptId)console.log(`Local student test attempt retained: ${attemptId}`);
}
