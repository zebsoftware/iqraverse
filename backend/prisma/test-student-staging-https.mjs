// Explicitly run only against a separately reviewed HTTPS staging service with a disposable database.
import 'dotenv/config';
import assert from 'node:assert/strict';
import https from 'node:https';
import {randomUUID} from 'node:crypto';
const base=new URL(process.env.STUDENT_TEST_BASE_URL||'http://invalid');
assert.ok(base.protocol==='https:'&&/^[a-z0-9.-]+\.up\.railway\.app$/.test(base.hostname)&&base.hostname!=='iqraverse-production-c4667bc0.up.railway.app'&&base.pathname==='/api/v1'&&!base.username&&!base.password&&!base.search&&!base.hash,'Separate HTTPS review service required');
const email=process.env.STUDENT_TEST_EMAIL,password=process.env.STUDENT_TEST_PASSWORD;
assert.ok(email&&password&&password.length>=16&&process.argv.includes('--confirm-staging'),'Private test inbox, password and --confirm-staging required');
async function req(path,status,method='GET',body,access,extra={}){
 const payload=body===undefined?undefined:JSON.stringify(body);
 const h={'X-IqraVerse-Client':'native',...(access?{Authorization:'Bearer '+access}:{}),...(payload!==undefined?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{}),...extra};
 const response=await new Promise((resolve,reject)=>{
  const r=https.request(base.origin+base.pathname+path,{method,headers:h},s=>{let raw='';s.setEncoding('utf8');s.on('data',c=>{raw+=c;if(raw.length>2*1024*1024)s.destroy(Error('Oversized response'));});s.on('error',reject);s.on('end',()=>resolve({status:s.statusCode,raw}));});
  r.on('error',reject);r.setTimeout(30000,()=>r.destroy(Error('HTTPS request timeout')));r.end(payload);
 });
 assert.equal(response.status,status,path+' returned HTTP '+response.status+' expected '+status);
 return JSON.parse(response.raw);
}
const login=()=>req('/auth/login',200,'POST',{email,password});
const valid=s=>assert.ok(s.accessToken&&/^[a-f0-9]{64}$/.test(s.refreshToken)&&s.expiresIn===900&&s.user.email===email);
assert.equal((await req('/health',200)).status,'ok');
await req('/me',401);
await req('/auth/login',403,'POST',{email,password},undefined,{Origin:'https://example.com'});
await req('/auth/login',403,'POST',{email,password},undefined,{'X-IqraVerse-Client':'web'});
await req('/admin/sources',403);
if(process.argv.includes('--register')){
 const user=await req('/auth/register',201,'POST',{email,password,displayName:'Staging student'});
 assert.equal(user.email,email);assert.deepEqual(user.roles,['student']);
 await req('/auth/login',401,'POST',{email,password});
 console.log('PASS HTTPS registration, native transport restrictions and unverified login rejection. Check the private mailbox; then run --verify.');
}else if(process.argv.includes('--verify')){
 const token=process.env.STUDENT_TEST_VERIFICATION_TOKEN;
 assert.match(token||'',/^[a-f0-9]{64}$/,'Set token privately from actual email');
 await req('/auth/verify-email',200,'POST',{token});
 await req('/auth/verify-email',400,'POST',{token});
 const s=await login();valid(s);
 assert.equal((await req('/me',200,'GET',undefined,s.accessToken)).email,email);
 const rotated=await req('/auth/refresh',200,'POST',{refreshToken:s.refreshToken});valid(rotated);assert.notEqual(rotated.refreshToken,s.refreshToken);
 await req('/auth/refresh',401,'POST',{refreshToken:s.refreshToken});
 await req('/me',401,'GET',undefined,rotated.accessToken);
 const next=await login();valid(next);
 await req('/auth/logout',200,'POST',{refreshToken:next.refreshToken},next.accessToken);
 await req('/me',401,'GET',undefined,next.accessToken);
 await req('/auth/refresh',401,'POST',{refreshToken:next.refreshToken});
 console.log('PASS email verification, single-use token, student login, refresh rotation, reuse revocation and logout over staging HTTPS.');
}else throw Error('Choose --register or --verify');
