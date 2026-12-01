// Real NestJS HTTP controllers and PostgreSQL, simulated provider and reviewed-edge headers.
// No public listener or TLS trust claim; this runs only in an isolated CI runner.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import http from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {seedCiAssessments} from './ci-assessment-fixtures.mjs';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
const u=new URL(process.env.DATABASE_URL||'http://invalid');
assert.ok(process.env.CI==='true'&&['localhost','127.0.0.1'].includes(u.hostname)&&u.pathname==='/iqraverse_ci'&&!u.search,'CI database required');
const fixtures=process.argv.includes('--assessments')?await seedCiAssessments():null;
const publicMode=process.argv.includes('--public'),teamMode=process.argv.includes('--team-only');
const teamEmail='ci-'+randomUUID()+'@example.invalid';
assert.ok(!(publicMode&&fixtures)&&!(teamMode&&(publicMode||fixtures)),'Run public-mode and assessment rehearsals separately');
const port=3017,host=(publicMode||teamMode)?'iqraverse-production-c4667bc0.up.railway.app':'ci-isolated.up.railway.app',webOrigin='https://web.example.invalid',proxy=randomBytes(32).toString('hex');
const env={...process.env,NODE_ENV:'production',PORT:String(port),IQRAVERSE_CI_HTTP:'1',RAILWAY_HEALTH_ONLY:'0',STUDENT_API_STAGE:(publicMode||teamMode)?'dual-viva-v1':'dual-review-v1',AUTH_INGRESS_REVIEWED:'1',AUTH_LOCAL_HTTP:'0',AUTH_LOCAL_NATIVE:'0',AUTH_PUBLIC_HOST:host,AUTH_WEB_ORIGIN:webOrigin,AUTH_WEB_PROXY_SECRET:proxy,RESEND_API_KEY:'re_ci_placeholder_not_real',AUTH_EMAIL_FROM:'test@example.invalid',STUDENT_ASSESSMENTS_ENABLED:fixtures?'1':'0',JWT_ACCESS_SECRET:randomBytes(32).toString('hex'),AUTH_RATE_SECRET:randomBytes(32).toString('hex'),AUTH_OTP_SECRET:randomBytes(32).toString('hex')};
if(publicMode){Object.assign(env,{STUDENT_REGISTRATION_MODE:'public',AUTH_EMAIL_DOMAIN_VERIFIED:'1',STUDENT_CATALOG_ENABLED:'0',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0'});delete env.VIVA_STUDENT_EMAILS;}else if(teamMode){Object.assign(env,{STUDENT_REGISTRATION_MODE:'team-only',AUTH_EMAIL_FROM:'onboarding@resend.dev',AUTH_EMAIL_DOMAIN_VERIFIED:'0',VIVA_STUDENT_EMAILS:teamEmail,RESEND_TEST_RECIPIENT:teamEmail,STUDENT_CATALOG_ENABLED:'0',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0'});}else{delete env.STUDENT_REGISTRATION_MODE;}
const child=fork(fileURLToPath(new URL('./ci-http-child.cjs',import.meta.url)),[],{env,stdio:['ignore','inherit','inherit','ipc']});
const mail=new Map();child.on('message',m=>{if(m?.type==='ci-mail')mail.set(m.purpose,m.token);});
const native={'X-IqraVerse-Client':'native'};
const web={'X-IqraVerse-Client':'web','X-IqraVerse-Web-Proxy':proxy,Origin:webOrigin,'X-IqraVerse-CSRF':'1','Sec-Fetch-Site':'same-origin'};
async function request(path,expected,method='GET',body,access,headers=native){
 const payload=body===undefined?undefined:JSON.stringify(body);
 const r=await new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port,path:'/api/v1'+path,method,headers:{Host:host,'X-Forwarded-Proto':'https',...headers,...(access?{Authorization:'Bearer '+access}:{}),...(payload===undefined?{}:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)})}},res=>{let data='';res.setEncoding('utf8');res.on('data',c=>{data+=c;if(data.length>2e6)res.destroy(Error('Oversized response'));});res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,data}));});
  req.on('error',reject);req.setTimeout(20000,()=>req.destroy(Error('Timeout')));req.end(payload);
 });
 if(expected!==null)assert.equal(r.status,expected,method+' '+path+' returned '+r.status);
 return {status:r.status,headers:r.headers,body:JSON.parse(r.data)};
}
const email=teamMode?teamEmail:'ci-'+randomUUID()+'@example.invalid',password=randomBytes(20).toString('hex'),newPassword=randomBytes(20).toString('hex');
async function token(purpose){for(let i=0;i<20;i++){if(mail.has(purpose))return mail.get(purpose);await delay(100);}throw Error('Mock email missing');}
try{
 let ready=false;
 for(let i=0;i<30;i++){if(child.exitCode!==null)throw Error('Server exited');try{if((await request('/health',null)).status===200){ready=true;break;}}catch{}await delay(1000);}
 assert.ok(ready,'CI server did not start');
 await request('/me',401);await request('/admin/sources',403);await request('/exams/variants',fixtures?401:503);
 await request('/auth/register',403,'POST',{email,password,displayName:'CI student'},undefined,{...native,Origin:webOrigin});
 if(teamMode){await request('/auth/register',403,'POST',{email:'ci-'+randomUUID()+'@another.example.invalid',password,displayName:'Outside allowlist'});await request('/learning/lessons/'+randomUUID(),503);await request('/attempts/mock',503,'POST',{blueprintId:randomUUID()});await request('/attempts/custom',503,'POST',{});}
 const reg=await request('/auth/register',201,'POST',{email,password,displayName:'CI student'});assert.deepEqual(reg.body.roles,['student']);assert.equal(reg.body.email,email);
 await request('/auth/login',401,'POST',{email,password});
 const verify=await token('verify');await request('/auth/verify-email',200,'POST',{email,code:verify});await request('/auth/verify-email',400,'POST',{email,code:verify});
 const s=(await request('/auth/login',200,'POST',{email,password})).body;assert.match(s.refreshToken,/^[a-f0-9]{64}$/);assert.ok(s.accessToken);
 assert.equal((await request('/me',200,'GET',undefined,s.accessToken)).body.email,email);
 assert.equal((await request('/me',200,'PATCH',{displayName:'Updated CI student'},s.accessToken)).body.displayName,'Updated CI student');
 const caps=(await request('/capabilities',200,'GET',undefined,s.accessToken)).body;
 assert.equal(caps.mock,Boolean(fixtures));assert.equal(caps.registration,publicMode?'public':teamMode?'team-only':'review');
 const rotated=(await request('/auth/refresh',200,'POST',{refreshToken:s.refreshToken})).body;
 await request('/auth/refresh',401,'POST',{refreshToken:s.refreshToken});
 await request('/me',401,'GET',undefined,rotated.accessToken);
 const next=(await request('/auth/login',200,'POST',{email,password})).body;
 const ws=await request('/auth/login',200,'POST',{email,password},undefined,web);
 assert.ok(ws.body.accessToken&&!Object.hasOwn(ws.body,'refreshToken'));const cookie=ws.headers['set-cookie']?.[0];assert.ok(cookie&&/HttpOnly/i.test(cookie)&&/Secure/i.test(cookie)&&/SameSite=Strict/i.test(cookie));const cookieValue=cookie.split(';')[0];
 await request('/me',401,'GET',undefined,ws.body.accessToken);
 const wrefresh=await request('/auth/refresh',200,'POST',{},undefined,{...web,Cookie:cookieValue});assert.ok(!Object.hasOwn(wrefresh.body,'refreshToken'));
 await request('/auth/forgot-password',200,'POST',{email});
 const reset=await token('reset');await request('/auth/reset-password',200,'POST',{token:reset,password:newPassword});await request('/auth/reset-password',400,'POST',{token:reset,password:newPassword});
 await request('/me',401,'GET',undefined,next.accessToken);
 await request('/auth/refresh',401,'POST',{refreshToken:next.refreshToken});
 await request('/auth/login',401,'POST',{email,password});
 const final=(await request('/auth/login',200,'POST',{email,password:newPassword})).body;
 if(fixtures){
  const a=final.accessToken,v=fixtures.variantId,topic=fixtures.topicId,lesson=fixtures.lessonId;
  const req=(p,status,method='GET',body,headers={})=>request(p,status,method,body,a,{...native,...headers});
  const subjects=(await req('/exams/variants/'+v+'/subjects',200)).body;assert.equal(subjects.length,10);assert.equal(subjects.reduce((n,s)=>n+s.topics.length,0),149);
  assert.equal((await req('/learning/topics/'+topic+'/lessons',200)).body[0].id,lesson);
  assert.equal((await req('/learning/lessons/'+lesson,200)).body.bodyText,'Test content only.');
  const key=()=>({'Idempotency-Key':randomUUID()});
  const p=(await req('/attempts/custom',201,'POST',{variantId:v,topicIds:[topic],difficulty:'mixed',count:1},key())).body;
  assert.equal(p.items.length,1);assert.ok(!('correctOptionId' in p.items[0]));
  await req('/attempts/'+p.id+'/answers/'+p.items[0].id,200,'PUT',{answer:'A'});
  assert.equal((await req('/attempts/'+p.id+'/submit',200,'POST')).body.earnedMarks,1);
  const idem=key(),payload={blueprintId:fixtures.blueprintId};
  const m=(await req('/attempts/mock',201,'POST',payload,idem)).body;
  assert.equal(m.items.length,100);assert.equal(new Set(m.items.map(x=>x.id)).size,100);
  assert.ok(m.items.every(i=>!('correctOptionId' in i)&&!('explanation' in i)));
  assert.equal((await req('/attempts/mock',201,'POST',payload,idem)).body.id,m.id);
  await req('/attempts/mock',409,'POST',payload,key());
  await req('/learning/lessons/'+lesson,409);await req('/attempts/'+m.id+'/result',409);await req('/progress/'+v,409);
  await req('/attempts/'+m.id+'/answers/'+m.items[0].id,200,'PUT',{answer:'A'});
  const event=()=>({eventId:randomUUID(),type:'screen_away'}),e=event(),ep='/attempts/'+m.id+'/integrity-events';
  assert.equal((await req(ep,200,'POST',e)).body.integrity.countedViolations,1);
  assert.equal((await req(ep,200,'POST',e)).body.integrity.countedViolations,1);
  assert.equal((await req(ep,200,'POST',event())).body.integrity.countedViolations,2);
  assert.equal((await req(ep,200,'POST',event())).body.completionReason,'violation_limit');
  const result=(await req('/attempts/'+m.id+'/result',200)).body;
  assert.equal(result.earnedMarks,1);assert.equal(result.subjectBreakdown.length,10);assert.equal(result.subjectBreakdown.reduce((n,s)=>n+s.totalQuestions,0),100);
  assert.equal((await req('/progress/'+v+'?mode=all',200)).body.topics.length,149);
  assert.ok((await req('/attempts?variantId='+v,200)).body.items.length>=2);
  assert.equal((await req('/learning/lessons/'+lesson,200)).body.id,lesson);
  const lost=(await req('/attempts/mock',201,'POST',payload,key())).body;
  await req('/attempts/'+lost.id+'/answers/'+lost.items[0].id,200,'PUT',{answer:'A'});
  await req('/attempts/'+lost.id+'/integrity-events',200,'POST',event());
  const replacement=(await request('/auth/login',200,'POST',{email,password:newPassword})).body;
  const nr=(path,status,method='GET',body)=>request(path,status,method,body,replacement.accessToken);
  assert.equal((await nr('/attempts/mock/recovery',200)).body.attempt.attemptId,lost.id);
  await nr('/attempts/'+lost.id,403);await nr('/attempts/'+lost.id+'/result',403);
  await nr('/learning/lessons/'+lesson,409);
  await nr('/attempts/'+lost.id+'/recover',401,'POST',{action:'finalize_saved_answers',password:'incorrect-password'});
  const recoverBody={action:'finalize_saved_answers',password:newPassword};
  const recovered=await Promise.all([nr('/attempts/'+lost.id+'/recover',200,'POST',recoverBody),nr('/attempts/'+lost.id+'/recover',200,'POST',recoverBody)]);
  for(const x of recovered){assert.equal(x.body.result.earnedMarks,1);assert.equal(x.body.result.completionReason,'user_submit');assert.equal(x.body.result.integrity.countedViolations,1);assert.equal(x.body.result.integrity.flagged,false);}
  assert.equal((await nr('/attempts/'+lost.id+'/result',200)).body.attemptId,lost.id);
  await nr('/learning/lessons/'+lesson,200);
  await req('/attempts/'+lost.id+'/answers/'+lost.items[0].id,401,'PUT',{answer:'B'});
  const auditDb=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
  try{assert.equal(await auditDb.auditEvent.count({where:{targetId:lost.id,action:'mock_session_recovery'}}),1);}finally{await auditDb.$disconnect();}
  await request('/auth/logout',200,'POST',{refreshToken:replacement.refreshToken},replacement.accessToken);
  console.log('PASS audited lost-session finalization: reauthentication, old session revocation, concurrent recovery idempotence, unchanged violation count, result access and study unlock');
  console.log('PASS HTTP: published syllabus, reviewed-state test lesson, practice scoring, full mock, idempotency, integrity dedup, subject results, progress and restored learning access');
 }
 if(!fixtures)await request('/auth/logout',200,'POST',{refreshToken:final.refreshToken},final.accessToken);
 await request('/me',401,'GET',undefined,final.accessToken);
 if(publicMode){
  // The exact production host configuration is exercised locally with a fake provider,
  // two unrelated synthetic email domains and no configured allowlist.
  const second='ci-'+randomUUID()+'@another.example.invalid';
  const secondPassword=randomBytes(20).toString('hex');
  await request('/auth/register',400,'POST',{email:'not-an-email',password:secondPassword,displayName:'Invalid email'});
  await request('/auth/register',400,'POST',{email:second,password:secondPassword,displayName:'Escalation attempt',roles:['admin']});
  mail.delete('verify');
  const reg2=await request('/auth/register',201,'POST',{email:second,password:secondPassword,displayName:'Public student'});
  assert.deepEqual(reg2.body.roles,['student']);
  await request('/auth/login',401,'POST',{email:second,password:secondPassword});
  const code2=await token('verify');assert.match(code2,/^\d{6}$/);
  await request('/auth/verify-email',400,'POST',{email:second,code:code2==='000000'?'000001':'000000'});
  await request('/auth/verify-email',200,'POST',{email:second,code:code2});
  const secondSession=(await request('/auth/login',200,'POST',{email:second,password:secondPassword})).body;
  assert.equal((await request('/me',200,'GET',undefined,secondSession.accessToken)).body.email,second);
  await request('/admin/sources',403,'GET',undefined,secondSession.accessToken);
  await request('/auth/logout',200,'POST',{refreshToken:secondSession.refreshToken},secondSession.accessToken);
  // Existing privileged accounts must not obtain student sessions even with valid credentials.
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
  const adminEmail='ci-'+randomUUID()+'@example.invalid',adminPassword=randomBytes(20).toString('hex');
  try{await db.user.create({data:{email:adminEmail,passwordHash:await argon2.hash(adminPassword,{type:argon2.argon2id}),emailVerifiedAt:new Date(),profile:{create:{displayName:'CI-only privileged account'}},roles:{create:{role:{connect:{name:'admin'}}}}}});}finally{await db.$disconnect();}
  await request('/auth/login',401,'POST',{email:adminEmail,password:adminPassword});
  console.log('PASS public registration: no allowlist, independent email domains, OTP, student-only accounts, privileged account and admin route denial');
 }
 console.log('PASS HTTP: registration, simulated email, verify, native/web login, transport isolation, cookie rotation, refresh replay, recovery and logout');
}finally{child.kill('SIGTERM');}
