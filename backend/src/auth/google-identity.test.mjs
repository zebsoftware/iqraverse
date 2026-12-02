import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {verifyGoogleToken,consumeGoogleToken} from './google-identity.mjs';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256'};
const now=Date.now(),sec=Math.floor(now/1000),aud='123-test.apps.googleusercontent.com';
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const claims={iss:'https://accounts.google.com',aud,sub:'123456',email:'Student@gmail.com',email_verified:true,iat:sec,exp:sec+3600};
function token(patch={},header={alg:'RS256',kid:'test'}){const raw=enc(header)+'.'+enc({...claims,...patch});return raw+'.'+sign('RSA-SHA256',Buffer.from(raw),privateKey).toString('base64url');}
const check=t=>verifyGoogleToken(t,aud,{now,getKeys:async()=>[jwk]});
test('valid signature and Google-owned identity',async()=>{assert.equal((await check(token())).email,'student@gmail.com');});
test('reject wrong audience, issuer, expiry, stale token, unverified or third party email and alg',async()=>{for(const patch of [{aud:'other'},{iss:'evil'},{exp:sec},{iat:sec-601},{email_verified:false},{email:'student@example.org'}])await assert.rejects(check(token(patch)));await assert.rejects(check(token({}, {alg:'none',kid:'test'})));await assert.rejects(check(token().slice(0,-10)+'AAAAAAAAAA'));});
test('token consumption rejects replay',async()=>{const seen=new Set();const tx={googleTokenUse:{deleteMany:async()=>{},createMany:async({data})=>{const k=data[0].tokenHash;if(seen.has(k))return {count:0};seen.add(k);return {count:1};}}};const i=await check(token());assert.equal(await consumeGoogleToken(tx,i),true);assert.equal(await consumeGoogleToken(tx,i),false);});
