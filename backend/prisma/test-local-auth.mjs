import 'dotenv/config';import assert from 'node:assert/strict';import http from 'node:http';
if(process.env.NODE_ENV==='production'||process.env.AUTH_LOCAL_HTTP!=='1'||process.env.AUTH_LOCAL_NATIVE!=='1')throw Error('Enable local auth and native flags first');
const email=process.argv[2];const password=process.env.IQRAVERSE_TEST_PASSWORD;if(!email||!password)throw Error('Supply local test email and IQRAVERSE_TEST_PASSWORD environment variable');
const port=Number(process.env.PORT||3001);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');const base=`http://127.0.0.1:${port}/api/v1`;
const native={'X-IqraVerse-Client':'native'};const web={'X-IqraVerse-Client':'web','X-IqraVerse-Csrf':'1',Origin:process.env.AUTH_WEB_ORIGIN||'http://localhost:3000'};
// Use node:http, not fetch: fetch adds Sec-Fetch-Mode and is rejected by native transport.
async function call(path,status,{headers={},body,access}={}){
  const h={...headers};const payload=body===undefined?undefined:JSON.stringify(body);
  if(payload!==undefined){h['Content-Type']='application/json';h['Content-Length']=Buffer.byteLength(payload);}
  if(access)h.Authorization=`Bearer ${access}`;
  const r=await new Promise((resolve,reject)=>{
    const req=http.request(base+path,{method:payload===undefined?'GET':'POST',headers:h},res=>{
      let raw='';res.setEncoding('utf8');res.on('data',chunk=>{raw+=chunk;if(raw.length>1024*1024)res.destroy(new Error('Response too large'));});
      res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,raw,cookie:res.headers['set-cookie']?.[0]}));
    });req.on('error',reject);req.setTimeout(10000,()=>req.destroy(new Error('HTTP request timed out')));req.end(payload);
  });
  let data;try{data=JSON.parse(r.raw);}catch{throw new Error(`${path} returned non-JSON HTTP ${r.status}`);}
  const code=typeof data?.code==='string'&&/^[A-Z_0-9]{1,80}$/.test(data.code)?` (${data.code})`:'';
  assert.equal(r.status,status,`${path} HTTP ${r.status}${code}; expected ${status}`);
  return {data,cookie:r.cookie};
}
const logout=async(s,headers=native,body={refreshToken:s.refreshToken})=>call('/auth/logout',200,{headers,body,access:s.accessToken});
let n,w,wCookie;
try{
 await call('/me',401);await call('/auth/login',403,{headers:{...native,Origin:'https://evil.example'},body:{email,password}});console.log('PASS missing token and disallowed browser origin');
 n=(await call('/auth/login',200,{headers:native,body:{email,password}})).data;assert.ok(n.accessToken&&n.refreshToken);assert.equal((await call('/me',200,{access:n.accessToken})).data.email,email);console.log('PASS native login and me');
 const old=n.refreshToken;n=(await call('/auth/refresh',200,{headers:native,body:{refreshToken:old}})).data;assert.notEqual(n.refreshToken,old);await logout(n);await call('/me',401,{access:n.accessToken});n=null;console.log('PASS rotation and logout revocation');
 const r=await call('/auth/login',200,{headers:web,body:{email,password}});w=r.data;assert.ok(w.accessToken);assert.equal(Object.hasOwn(w,'refreshToken'),false);assert.match(r.cookie,/HttpOnly/i);assert.match(r.cookie,/Secure/i);assert.match(r.cookie,/SameSite=Strict/i);wCookie=r.cookie.split(';')[0];
 const refreshed=await call('/auth/refresh',200,{headers:{...web,Cookie:wCookie},body:{}});w=refreshed.data;assert.equal(Object.hasOwn(w,'refreshToken'),false);wCookie=refreshed.cookie.split(';')[0];await logout(w,{...web,Cookie:wCookie},{});await call('/me',401,{access:w.accessToken});w=null;console.log('PASS simulated browser cookie login, refresh and logout; no refresh token in JSON');
 n=(await call('/auth/login',200,{headers:native,body:{email,password}})).data;const first=n.refreshToken;n=(await call('/auth/refresh',200,{headers:native,body:{refreshToken:first}})).data;await call('/auth/refresh',401,{headers:native,body:{refreshToken:first}});await call('/me',401,{access:n.accessToken});n=null;console.log('PASS reused refresh token revokes session family');
 console.log('PASS local authentication HTTP tests');
}finally{if(n)try{await logout(n)}catch{console.error('Native cleanup failed; revoke the test family manually.');}if(w&&wCookie)try{await logout(w,{...web,Cookie:wCookie},{})}catch{console.error('Web cleanup failed; revoke the test family manually.');}}
