import test from 'node:test';
import assert from 'node:assert/strict';
import {authOnlyVariables,checkAuthIngress,checkAuthDatabase} from './activate-auth-only.mjs';
import {PRODUCTION_HOST,createIngressChallenge,ingressHealthProof,verifyIngressHealthProof} from '../src/security/ingress-health-proof.mjs';
const env={NODE_ENV:'production',RAILWAY_HEALTH_ONLY:'1',AUTH_PUBLIC_HOST:PRODUCTION_HOST,STUDENT_API_STAGE:'native-viva-v1',STUDENT_REGISTRATION_MODE:'team-only',AUTH_EMAIL_FROM:'onboarding@resend.dev',RESEND_TEST_RECIPIENT:'ci@example.invalid',VIVA_STUDENT_EMAILS:'ci@example.invalid',RESEND_API_KEY:'re_ci_placeholder_not_real',AUTH_RATE_SECRET:'a'.repeat(64),JWT_ACCESS_SECRET:'b'.repeat(64),AUTH_OTP_SECRET:'c'.repeat(64),AUTH_LOCAL_HTTP:'0',AUTH_LOCAL_NATIVE:'0',AUTH_NETWORK_REVIEW_REFERENCE:'CI synthetic network evidence',AUTH_INBOX_DELIVERY_REFERENCE:'CI simulated inbox evidence',AUTH_INBOX_DELIVERY_RECIPIENT:'ci@example.invalid',AUTH_BACKUP_RESTORE_REFERENCE:'CI synthetic backup evidence',AUTH_RELEASE_CI_REFERENCE:'CI synthetic exact commit evidence'};
test('auth-only requires no curriculum or content manifest; all learning flags forced off',()=>{
 const a=authOnlyVariables({...env,STUDENT_ASSESSMENTS_ENABLED:'1'});
 assert.deepEqual(a,{STUDENT_API_STAGE:'native-viva-v1',STUDENT_REGISTRATION_MODE:'team-only',AUTH_EMAIL_DOMAIN_VERIFIED:'0',AUTH_INGRESS_REVIEWED:'1',RAILWAY_HEALTH_ONLY:'0',STUDENT_CATALOG_ENABLED:'0',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0',STUDENT_ASSESSMENTS_ENABLED:'0'});
 for(const patch of [{AUTH_NETWORK_REVIEW_REFERENCE:''},{AUTH_INBOX_DELIVERY_RECIPIENT:'other@example.invalid'},{AUTH_RELEASE_CI_REFERENCE:''},{VIVA_STUDENT_EMAILS:'other@example.invalid'},{AUTH_LOCAL_HTTP:'1'},{RAILWAY_HEALTH_ONLY:'0'}])assert.throws(()=>authOnlyVariables({...env,...patch}));
});
test('signed health challenge is bound to nonce, time, actual forwarded values and restricted mode',()=>{
 const now=Date.now(),c=createIngressChallenge(env.AUTH_RATE_SECRET,now);
 const headers={host:PRODUCTION_HOST,'x-forwarded-proto':'https','x-railway-edge':'test-edge','x-iqraverse-ingress-challenge':c.header};
 const result=ingressHealthProof(env,headers,now);
 assert.ok(verifyIngressHealthProof(env.AUTH_RATE_SECRET,c,result));
 assert.equal(result.protoExactlyHttps,true);
 assert.equal(ingressHealthProof(env,headers,now+61000),null);
 assert.equal(ingressHealthProof({...env,RAILWAY_HEALTH_ONLY:'0'},headers,now),null);
 assert.equal(ingressHealthProof(env,{...headers,'x-iqraverse-ingress-challenge':'wrong'},now),null);
 assert.equal(verifyIngressHealthProof(env.AUTH_RATE_SECRET,c,{...result,protoExactlyHttps:false}),false);
 assert.equal(ingressHealthProof(env,{...headers,'x-forwarded-proto':'https,http'},now).protoExactlyHttps,false);
});
test('preflight denies spoofed forwarding and unexpected admin exposure',async()=>{
 function simulated(bad=false,exposed=false){return async(protocol,method,path,headers)=>{
  if(protocol==='http:')return {status:301,location:'https://'+PRODUCTION_HOST+path};
  if(path!=='/api/v1/health')return {status:exposed?200:403};
  const h={host:PRODUCTION_HOST,'x-railway-edge':'ci-edge','x-forwarded-proto':bad&&headers['X-Forwarded-Proto']?'http':'https','x-iqraverse-ingress-challenge':headers['X-IqraVerse-Ingress-Challenge']};
  return {status:200,body:JSON.stringify({status:'ok',ingress:ingressHealthProof(env,h)})};
 };}
 assert.equal((await checkAuthIngress(env.AUTH_RATE_SECRET,simulated())).forwarding.length,4);
 await assert.rejects(checkAuthIngress(env.AUTH_RATE_SECRET,simulated(true)),/Forwarding not proven/);
 await assert.rejects(checkAuthIngress(env.AUTH_RATE_SECRET,simulated(false,true)),/Restricted deployment/);
});
test('actual CI database auth schema is ready before curriculum seed',{skip:process.env.CI!=='true'},async()=>{
 const u=new URL(process.env.DATABASE_URL);assert.ok(['127.0.0.1','localhost'].includes(u.hostname)&&u.pathname==='/iqraverse_ci');
 const r=await checkAuthDatabase(process.env.DATABASE_URL);assert.equal(r.appliedMigrations,10);assert.equal(r.contentRequired,false);
});
