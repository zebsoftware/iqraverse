// HTTP-level test through actual Next.js HTTPS proxy. Does not simulate browser cookie enforcement.
import 'dotenv/config';
import assert from 'node:assert/strict';
import https from 'node:https';
const base=new URL(process.env.WEB_STAGING_TEST_BASE_URL||'http://invalid');
assert.ok(base.protocol==='https:'&&base.pathname==='/api/v1'&&!base.username&&!base.password&&!base.search&&!base.hash&&base.hostname!=='iqraverse-production-c4667bc0.up.railway.app'&&process.argv.includes('--confirm-staging'),'Explicit separate HTTPS web staging proxy required');
const email=process.env.STUDENT_TEST_EMAIL,password=process.env.STUDENT_TEST_PASSWORD;
assert.ok(email&&password&&password.length>=16,'Controlled test inbox and password required');
let cookie;
async function req(path,status,body,access,extra={}){
 const payload=body===undefined?undefined:JSON.stringify(body);
 const headers={...(body===undefined?{}:{Origin:base.origin,'X-IqraVerse-CSRF':'1','Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}),...(access?{Authorization:'Bearer '+access}:{}),...(cookie&&['/auth/refresh','/auth/logout'].includes(path)?{Cookie:cookie}:{}),...extra};
 const r=await new Promise((resolve,reject)=>{
  const q=https.request(base.origin+base.pathname+path,{method:body===undefined?'GET':'POST',headers},s=>{let raw='';s.setEncoding('utf8');s.on('data',c=>{raw+=c;if(raw.length>2*1024*1024)s.destroy(Error('Oversized response'));});s.on('error',reject);s.on('end',()=>resolve({status:s.statusCode,headers:s.headers,raw}));});
  q.on('error',reject);q.setTimeout(30000,()=>q.destroy(Error('Timeout')));q.end(payload);
 });
 assert.equal(r.status,status,path+' returned HTTP '+r.status);
 return {data:JSON.parse(r.raw),headers:r.headers};
}
function session(r){
 assert.ok(r.data.accessToken&&r.data.expiresIn===900&&r.data.user.email===email);
 assert.equal(Object.hasOwn(r.data,'refreshToken'),false);
 const c=(r.headers['set-cookie']||[]).filter(x=>x.startsWith('iqraverse_refresh='));
 assert.equal(c.length,1,'Expected exactly one refresh cookie');
 assert.match(c[0],/^iqraverse_refresh=[a-f0-9]{64};/);
 for(const attribute of [/;\s*HttpOnly(?:;|$)/i,/;\s*Secure(?:;|$)/i,/;\s*SameSite=Strict(?:;|$)/i,/;\s*Path=\/api\/v1\/auth(?:;|$)/i])assert.match(c[0],attribute);
 assert.doesNotMatch(c[0],/;\s*Domain=/i);cookie=c[0].split(';')[0];return r.data;
}
if(process.argv.includes('--register')){
 const user=(await req('/auth/register',201,{email,password,displayName:'Web staging student'})).data;
 assert.equal(user.email,email);await req('/auth/login',401,{email,password});
 console.log('PASS browser-proxy registration and unverified login rejection; read real inbox before --verify.');
}else if(process.argv.includes('--verify')){
 const token=process.env.STUDENT_TEST_VERIFICATION_TOKEN;assert.match(token||'',/^[a-f0-9]{64}$/);
 await req('/auth/verify-email',200,{token});await req('/auth/verify-email',400,{token});
 let s=session(await req('/auth/login',200,{email,password}));
 assert.equal((await req('/me',200,undefined,s.accessToken)).data.email,email);
 const old=cookie;
 s=session(await req('/auth/refresh',200,{}));assert.notEqual(cookie,old);
 // Replay prior cookie via proxy; family must be revoked. No raw tokens logged.
 cookie=old;await req('/auth/refresh',401,{});await req('/me',401,undefined,s.accessToken);
 cookie=undefined;s=session(await req('/auth/login',200,{email,password}));
 const out=await req('/auth/logout',200,{},s.accessToken);
 assert.ok((out.headers['set-cookie']||[]).some(x=>/^iqraverse_refresh=;/.test(x)&&/;\s*Path=\/api\/v1\/auth(?:;|$)/i.test(x)));
 await req('/me',401,undefined,s.accessToken);
 console.log('PASS proxy verification, secure cookie-only browser session, rotation, reuse revocation and logout. Real browser and CSRF negative cases still required.');
}else if(process.argv.includes('--resend')){
 const r=await req('/auth/resend-verification',200,{email});
 assert.deepEqual(r.data,{message:'If verification is required, an email will be sent'});
 console.log('PASS generic resend response; delivery must be checked privately.');
}else throw Error('Choose --register, --verify or --resend');
