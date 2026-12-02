import test from 'node:test';
import assert from 'node:assert/strict';
import {studentConfig,studentRoute,nativeHeaders} from './student-release-policy.mjs';
const env={NODE_ENV:'production',RAILWAY_HEALTH_ONLY:'0',STUDENT_API_STAGE:'native-review-v1',AUTH_INGRESS_REVIEWED:'1',AUTH_LOCAL_HTTP:'0',AUTH_LOCAL_NATIVE:'0',AUTH_PUBLIC_HOST:'staging-example.up.railway.app',RESEND_API_KEY:'re_example_key_not_real',AUTH_EMAIL_FROM:'verify@example.com',AUTH_RATE_SECRET:'a'.repeat(64),JWT_ACCESS_SECRET:'b'.repeat(64),AUTH_OTP_SECRET:'d'.repeat(64),STUDENT_ASSESSMENTS_ENABLED:'0'};
const cfg=studentConfig(env),h={host:cfg.host,'x-forwarded-proto':'https','content-type':'application/json','x-iqraverse-client':'native'};
test('config fails closed on unsafe or missing settings',()=>{
 for(const patch of [{NODE_ENV:'development'},{RAILWAY_HEALTH_ONLY:'1'},{STUDENT_API_STAGE:''},{AUTH_INGRESS_REVIEWED:'0'},{AUTH_LOCAL_HTTP:'1'},{AUTH_LOCAL_NATIVE:'1'},{AUTH_PUBLIC_HOST:'http://host'},{AUTH_PUBLIC_HOST:'iqraverse-production-c4667bc0.up.railway.app'},{RESEND_API_KEY:''},{AUTH_EMAIL_FROM:'bad'},{AUTH_RATE_SECRET:'bad'},{AUTH_RATE_SECRET:env.JWT_ACCESS_SECRET},{STUDENT_ASSESSMENTS_ENABLED:''}])assert.throws(()=>studentConfig({...env,...patch}));
});
test('health exception and six native auth operations',()=>{
 assert.equal(studentRoute('GET','/api/v1/health',{},cfg),'health');
 for(const op of ['register','login','refresh','logout','verify-email','resend-verification','forgot-password','reset-password'])assert.equal(studentRoute('POST','/api/v1/auth/'+op,h,cfg),'auth');
});
test('reject browser transport, wrong host, forwarding and content type',()=>{
 for(const patch of [{origin:'https://site.example'},{cookie:''},{'sec-fetch-site':'same-origin'},{host:'evil.example'},{'x-forwarded-proto':'http'},{'x-forwarded-proto':'https,http'},{'x-iqraverse-client':'web'},{'content-type':'text/plain'}])assert.equal(studentRoute('POST','/api/v1/auth/login',{...h,...patch},cfg),null);
 assert.equal(nativeHeaders({'sec-fetch-mode':'cors'}),false);
});
test('no local or admin routes or Swagger; assessments gated separately',()=>{
 for(const path of ['/docs','/api/v1/admin','/api/v1/auth/local-login','/api/v1/auth/reset-password'])assert.equal(studentRoute('GET',path,h,cfg),null);
 const enabled=studentConfig({...env,STUDENT_ASSESSMENTS_ENABLED:'1'});
 assert.equal(studentRoute('GET','/api/v1/me',h,cfg),'student');
 assert.equal(studentRoute('GET','/api/v1/exams/variants',h,enabled),'student');
 assert.equal(studentRoute('POST','/api/v1/attempts/mock',h,enabled),'student');
 assert.equal(studentRoute('POST','/api/v1/admin/sources',h,enabled),null);
 assert.equal(studentRoute('GET','/api/v1/attempts/not-a-uuid',h,enabled),null);
});

import {requestTransport} from './student-release-policy.mjs';
import {refreshInput,COOKIE_OPTIONS,REFRESH_COOKIE} from './web-refresh-credential.mjs';
import {sessionPresentation} from './production-auth-policy.mjs';
import {errorBody} from '../security/security-core.mjs';
const dualEnv={...env,STUDENT_API_STAGE:'dual-review-v1',AUTH_WEB_ORIGIN:'https://web.example.com',AUTH_WEB_PROXY_SECRET:'c'.repeat(64)};
const dual=studentConfig(dualEnv);
const w={host:dual.host,'x-forwarded-proto':'https','x-iqraverse-client':'web','x-iqraverse-web-proxy':dualEnv.AUTH_WEB_PROXY_SECRET,origin:dual.webOrigin,'x-iqraverse-csrf':'1','sec-fetch-site':'same-origin','content-type':'application/json'};
test('dual mode requires canonical separate HTTPS web origin and independent proxy secret',()=>{
 for(const patch of [{AUTH_WEB_ORIGIN:'http://web.example.com'},{AUTH_WEB_ORIGIN:'https://web.example.com/'},{AUTH_WEB_ORIGIN:'https://'+dual.host},{AUTH_WEB_ORIGIN:'https://web.example.com:8080'},{AUTH_WEB_PROXY_SECRET:''},{AUTH_WEB_PROXY_SECRET:dualEnv.JWT_ACCESS_SECRET},{AUTH_WEB_PROXY_SECRET:dualEnv.AUTH_RATE_SECRET}])assert.throws(()=>studentConfig({...dualEnv,...patch}));
 assert.equal(studentRoute('POST','/api/v1/auth/login',w,cfg),null);
});
test('same-origin browser auth and native continue to work only through approved transport',()=>{
 for(const op of ['register','login','refresh','logout','verify-email','resend-verification','forgot-password','reset-password'])assert.equal(studentRoute('POST','/api/v1/auth/'+op,w,dual),'auth');
 assert.equal(requestTransport('POST',w,dual),'web');
 assert.equal(requestTransport('POST',h,dual),'native');
 const {origin,...read}=w;
 assert.equal(studentRoute('GET','/api/v1/me',read,dual),'student');
 assert.equal(studentRoute('GET','/api/v1/exams/variants',read,dual),'unavailable');
 assert.equal(studentRoute('GET','/api/v1/exams/variants',read,{...dual,catalog:true,assessments:true}),'student');
 assert.equal(studentRoute('GET','/api/v1/me',{...read,cookie:'x=y'},dual),null);
});
test('deny absent/wrong proof, cross-origin, missing CSRF, unsafe edge and browser masquerading as native',()=>{
 for(const patch of [{'x-iqraverse-web-proxy':undefined},{'x-iqraverse-web-proxy':'d'.repeat(64)},{'x-iqraverse-web-proxy':['c'.repeat(64)]},{origin:undefined},{origin:'https://evil.example.com'},{'x-iqraverse-csrf':undefined},{'x-iqraverse-csrf':'0'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'x-forwarded-proto':'https,http'},{host:'wrong.up.railway.app'},{'content-type':'text/plain'},{'x-iqraverse-client':'native'}])assert.equal(studentRoute('POST','/api/v1/auth/refresh',{...w,...patch},dual),null);
 assert.equal(studentRoute('GET','/api/v1/me',{...h,'x-iqraverse-web-proxy':'c'.repeat(64)},dual),null);
 assert.equal(studentRoute('OPTIONS','/api/v1/auth/login',w,dual),null);
});
test('refresh source is exclusive, duplicate cookies and malformed input rejected',()=>{
 const t='a'.repeat(64),cookie=REFRESH_COOKIE+'='+t;
 assert.equal(refreshInput('web',{},cookie),t);
 assert.equal(refreshInput('native',{refreshToken:t},undefined),t);
 for(const args of [['web',{refreshToken:t},cookie],['web',{},cookie+'; '+cookie],['web',{},''],['web',{},REFRESH_COOKIE+'=bad'],['web',[],cookie],['native',{refreshToken:t},cookie],['native',{},undefined],['native',{refreshToken:t,extra:true},undefined],['bad',{},cookie]])assert.equal(refreshInput(...args),null);
});
test('web presentation and cookie lifetime; never JSON refresh or cross-transport presentation',()=>{
 const s={accessToken:'jwt',refreshToken:'a'.repeat(64),expiresIn:900,user:{id:'u'}};
 const p=sessionPresentation(s,'web','web',3000);
 assert.deepEqual(p.body,{accessToken:'jwt',expiresIn:900,user:{id:'u'}});
 assert.equal(p.cookie.name,REFRESH_COOKIE);assert.equal(p.cookie.value,s.refreshToken);
 assert.deepEqual(p.cookie.options,{...COOKIE_OPTIONS,maxAge:3000});
 assert.equal(Object.hasOwn(p.cookie.options,'domain'),false);
 assert.equal(sessionPresentation(s,'native','native',3000).body.refreshToken,s.refreshToken);
 assert.equal(sessionPresentation(s,'native','native',3000).cookie,null);
 assert.throws(()=>sessionPresentation(s,'web','native',3000));
 assert.throws(()=>sessionPresentation(s,'native','web',3000));
 assert.throws(()=>sessionPresentation(s,'web','web',0));
});
test('verification and delivery errors preserve safe stable codes',()=>{
 assert.equal(errorBody(400,{code:'INVALID_TOKEN',message:'secret'}).code,'INVALID_TOKEN');
 assert.equal(errorBody(409,{code:'ACCOUNT_CONFLICT'}).code,'ACCOUNT_CONFLICT');
 assert.deepEqual(errorBody(503,{message:'provider secret'}),{code:'SERVICE_UNAVAILABLE',message:'Service temporarily unavailable'});
});

import {studentEmailAllowed} from './student-release-policy.mjs';
test('controlled production mode requires real hostname, explicit flags and team allowlist',()=>{const v={...env,STUDENT_API_STAGE:'native-viva-v1',AUTH_PUBLIC_HOST:'iqraverse-production-c4667bc0.up.railway.app',VIVA_STUDENT_EMAILS:'one@example.invalid,two@example.invalid',STUDENT_CATALOG_ENABLED:'1',STUDENT_LEARNING_ENABLED:'1',STUDENT_PRACTICE_ENABLED:'0'};const cfg=studentConfig(v),headers={...h,host:cfg.host};assert.equal(studentEmailAllowed('ONE@example.invalid',v),true);assert.equal(studentEmailAllowed('other@example.invalid',v),false);assert.equal(studentRoute('GET','/api/v1/exams/variants',headers,cfg),'student');assert.equal(studentRoute('POST','/api/v1/attempts/mock',headers,cfg),'unavailable');assert.equal(studentRoute('POST','/api/v1/attempts/custom',headers,cfg),'unavailable');assert.throws(()=>studentConfig({...v,VIVA_STUDENT_EMAILS:''}));assert.throws(()=>studentConfig({...v,AUTH_PUBLIC_HOST:env.AUTH_PUBLIC_HOST}));assert.throws(()=>studentConfig({...v,STUDENT_CATALOG_ENABLED:'0'}));});

test('test sender requires explicit allowlisted inbox',()=>{const v={...env,STUDENT_API_STAGE:'native-viva-v1',AUTH_PUBLIC_HOST:'iqraverse-production-c4667bc0.up.railway.app',VIVA_STUDENT_EMAILS:'one@example.invalid',STUDENT_CATALOG_ENABLED:'0',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0',AUTH_EMAIL_FROM:'onboarding@resend.dev'};assert.throws(()=>studentConfig(v));assert.equal(studentConfig({...v,RESEND_TEST_RECIPIENT:'one@example.invalid'}).mailTestRecipient,'one@example.invalid');});

test('public production registration explicitly opens all valid emails without team list',()=>{
 const v={...env,STUDENT_API_STAGE:'native-viva-v1',AUTH_PUBLIC_HOST:'iqraverse-production-c4667bc0.up.railway.app',STUDENT_REGISTRATION_MODE:'public',AUTH_EMAIL_DOMAIN_VERIFIED:'1',STUDENT_CATALOG_ENABLED:'0',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0'};
 const cfg=studentConfig(v),headers={...h,host:cfg.host};
 assert.equal(cfg.registration,'public');assert.deepEqual(cfg.allowlist,[]);
 assert.equal(studentEmailAllowed('new.student@another.example',v),true);
 assert.equal(studentEmailAllowed('other@example.invalid',{...v,VIVA_STUDENT_EMAILS:'team@example.invalid'}),true);
 assert.equal(studentRoute('POST','/api/v1/auth/register',headers,cfg),'auth');
 assert.equal(studentRoute('POST','/api/v1/auth/login',headers,cfg),'auth');
 assert.equal(studentRoute('GET','/api/v1/admin/sources',headers,cfg),null);
 assert.equal(studentRoute('GET','/docs',headers,cfg),null);
 assert.equal(studentRoute('POST','/api/v1/attempts/mock',headers,cfg),'unavailable');
 for(const patch of [{AUTH_EMAIL_DOMAIN_VERIFIED:'0'},{AUTH_EMAIL_DOMAIN_VERIFIED:undefined},{AUTH_EMAIL_FROM:'onboarding@resend.dev'},{AUTH_EMAIL_FROM:'sender@trial.resend.dev'},{STUDENT_REGISTRATION_MODE:'unknown'},{AUTH_OTP_SECRET:''},{AUTH_INGRESS_REVIEWED:'0'}])assert.throws(()=>studentConfig({...v,...patch}));
 const team={...v,STUDENT_REGISTRATION_MODE:'team-only',VIVA_STUDENT_EMAILS:'team@example.invalid'};
 assert.equal(studentConfig(team).registration,'team-only');assert.equal(studentEmailAllowed('team@example.invalid',team),true);assert.equal(studentEmailAllowed('other@example.invalid',team),false);
 assert.equal(studentEmailAllowed('other@example.invalid',{...v,STUDENT_REGISTRATION_MODE:'invalid'}),false);
});

import {passwordEmailAllowed} from './student-release-policy.mjs';
test('Google public enrollment preserves password allowlist and rejects missing client ID',()=>{
 const v={...env,STUDENT_API_STAGE:'native-viva-v1',AUTH_PUBLIC_HOST:'iqraverse-production-c4667bc0.up.railway.app',STUDENT_REGISTRATION_MODE:'google-public',AUTH_GOOGLE_ENABLED:'1',AUTH_GOOGLE_CLIENT_ID:'123-test.apps.googleusercontent.com',VIVA_STUDENT_EMAILS:'team@example.invalid',AUTH_EMAIL_FROM:'onboarding@resend.dev',RESEND_TEST_RECIPIENT:'team@example.invalid',STUDENT_CATALOG_ENABLED:'1',STUDENT_LEARNING_ENABLED:'1',STUDENT_PRACTICE_ENABLED:'1'};
 const c=studentConfig(v),headers={...h,host:c.host};
 assert.equal(studentEmailAllowed('new@gmail.com',v),true);
 assert.equal(passwordEmailAllowed('new@gmail.com',v),false);
 assert.equal(passwordEmailAllowed('team@example.invalid',v),true);
 assert.equal(studentRoute('POST','/api/v1/auth/google',headers,c),'auth');
 assert.equal(studentRoute('POST','/api/v1/auth/google',headers,{...c,googleEnabled:false}),'unavailable');
 assert.throws(()=>studentConfig({...v,AUTH_GOOGLE_CLIENT_ID:''}));
 assert.throws(()=>studentConfig({...v,AUTH_GOOGLE_ENABLED:'0'}));
});
