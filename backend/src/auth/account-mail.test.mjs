import test from 'node:test';
import assert from 'node:assert/strict';
import {sendAccountMail,mailFailure} from './account-mail.mjs';
const cfg={mailKey:'re_ci_placeholder_not_real',emailFrom:'test@example.invalid'};
test('provider diagnostics classify HTTP failures without using provider response text',()=>{
 for(const [code,kind] of [[401,'provider_key_invalid'],[403,'provider_sender_or_recipient_denied'],[429,'provider_rate_limit'],[422,'provider_invalid_request'],[503,'provider_unavailable']])assert.equal(mailFailure(code),kind);
});
test('both account mail purposes send once, with idempotency, explicit timeout, no redirect',async()=>{
 for(const purpose of ['verification','password-reset']){
  let count=0;
  await sendAccountMail('student@example.invalid',(purpose==='verification'?'012345':'a'.repeat(64)),cfg,purpose,async(url,opts)=>{
   count++;assert.equal(url,'https://api.resend.com/emails');assert.equal(opts.redirect,'error');assert.ok(opts.signal);assert.match(opts.headers['Idempotency-Key'],/^iqraverse-/);
   const body=JSON.parse(opts.body);assert.equal(body.from,cfg.emailFrom);assert.deepEqual(body.to,['student@example.invalid']);assert.ok(body.text.includes(purpose==='verification'?'012345':'a'.repeat(64)));return {ok:true,status:200};
  });assert.equal(count,1);
 }
});
test('provider rejection and network failure do not masquerade as delivered',async()=>{
 await assert.rejects(sendAccountMail('student@example.invalid','012345',cfg,'verification',async()=>({ok:false,status:403})),/Account email unavailable/);
 await assert.rejects(sendAccountMail('student@example.invalid','a'.repeat(64),cfg,'password-reset',async()=>{throw Error('private data');}),/Account email unavailable/);
});
