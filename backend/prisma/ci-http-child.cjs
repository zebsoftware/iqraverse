// Test-only process. Never deploy or run this mail capture on a public server.
const assert=require('node:assert/strict');
const u=new URL(process.env.DATABASE_URL||'http://invalid');
assert.ok(process.env.CI==='true'&&process.env.IQRAVERSE_CI_HTTP==='1'&&process.send&&['127.0.0.1','localhost'].includes(u.hostname)&&u.pathname==='/iqraverse_ci'&&!u.search&&(process.env.AUTH_PUBLIC_HOST==='ci-isolated.up.railway.app'||(process.env.AUTH_PUBLIC_HOST==='iqraverse-production-c4667bc0.up.railway.app'&&((process.env.STUDENT_REGISTRATION_MODE==='public'&&process.env.AUTH_EMAIL_DOMAIN_VERIFIED==='1')||(process.env.STUDENT_REGISTRATION_MODE==='team-only'&&process.env.AUTH_EMAIL_FROM==='onboarding@resend.dev'&&/^ci-[a-f0-9-]+@example\.invalid$/.test(process.env.RESEND_TEST_RECIPIENT||'')))))&&process.env.RESEND_API_KEY==='re_ci_placeholder_not_real','Isolated CI process required');
global.fetch=async(url,options)=>{
 assert.equal(url,'https://api.resend.com/emails');
 const body=JSON.parse(options.body);
 assert.match(body.to[0],/^ci-[a-f0-9-]+@(?:another\.)?example\.invalid$/);
 const token=body.text.match(body.subject.includes('Reset')?/[a-f0-9]{64}$/:/\d{6}$/)?.[0];
 assert.ok(token);
 process.send({type:'ci-mail',purpose:body.subject.includes('Reset')?'reset':'verify',token});
 return {ok:true,status:200};
};
require('@babel/register');
require('../src/main');
