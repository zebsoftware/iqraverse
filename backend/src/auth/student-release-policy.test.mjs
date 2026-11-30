import test from 'node:test';
import assert from 'node:assert/strict';
import {studentConfig,studentRoute,nativeHeaders} from './student-release-policy.mjs';
const env={NODE_ENV:'production',RAILWAY_HEALTH_ONLY:'0',STUDENT_API_STAGE:'native-review-v1',AUTH_INGRESS_REVIEWED:'1',AUTH_LOCAL_HTTP:'0',AUTH_LOCAL_NATIVE:'0',AUTH_PUBLIC_HOST:'staging-example.up.railway.app',RESEND_API_KEY:'re_example_key_not_real',AUTH_EMAIL_FROM:'verify@example.com',AUTH_RATE_SECRET:'a'.repeat(64),JWT_ACCESS_SECRET:'b'.repeat(64),STUDENT_ASSESSMENTS_ENABLED:'0'};
const cfg=studentConfig(env),h={host:cfg.host,'x-forwarded-proto':'https','content-type':'application/json','x-iqraverse-client':'native'};
test('config fails closed on unsafe or missing settings',()=>{
 for(const patch of [{NODE_ENV:'development'},{RAILWAY_HEALTH_ONLY:'1'},{STUDENT_API_STAGE:''},{AUTH_INGRESS_REVIEWED:'0'},{AUTH_LOCAL_HTTP:'1'},{AUTH_LOCAL_NATIVE:'1'},{AUTH_PUBLIC_HOST:'http://host'},{AUTH_PUBLIC_HOST:'iqraverse-production-c4667bc0.up.railway.app'},{RESEND_API_KEY:''},{AUTH_EMAIL_FROM:'bad'},{AUTH_RATE_SECRET:'bad'},{AUTH_RATE_SECRET:env.JWT_ACCESS_SECRET},{STUDENT_ASSESSMENTS_ENABLED:''}])assert.throws(()=>studentConfig({...env,...patch}));
});
test('health exception and six native auth operations',()=>{
 assert.equal(studentRoute('GET','/api/v1/health',{},cfg),'health');
 for(const op of ['register','login','refresh','logout','verify-email','resend-verification'])assert.equal(studentRoute('POST','/api/v1/auth/'+op,h,cfg),'auth');
});
test('reject browser transport, wrong host, forwarding and content type',()=>{
 for(const patch of [{origin:'https://site.example'},{cookie:''},{'sec-fetch-site':'same-origin'},{host:'evil.example'},{'x-forwarded-proto':'http'},{'x-forwarded-proto':'https,http'},{'x-iqraverse-client':'web'},{'content-type':'text/plain'}])assert.equal(studentRoute('POST','/api/v1/auth/login',{...h,...patch},cfg),null);
 assert.equal(nativeHeaders({'sec-fetch-mode':'cors'}),false);
});
test('no local or admin routes or Swagger; assessments gated separately',()=>{
 for(const path of ['/docs','/api/v1/admin','/api/v1/auth/local-login','/api/v1/auth/reset-password','/api/v1/exams/variants','/api/v1/learning/topics/00000000-0000-4000-8000-000000000001/lessons'])assert.equal(studentRoute('GET',path,h,cfg),null);
 const enabled=studentConfig({...env,STUDENT_ASSESSMENTS_ENABLED:'1'});
 assert.equal(studentRoute('GET','/api/v1/me',h,cfg),'student');
 assert.equal(studentRoute('GET','/api/v1/exams/variants',h,enabled),'student');
 assert.equal(studentRoute('POST','/api/v1/attempts/mock',h,enabled),'student');
 assert.equal(studentRoute('POST','/api/v1/admin/sources',h,enabled),null);
 assert.equal(studentRoute('GET','/api/v1/attempts/not-a-uuid',h,enabled),null);
});
