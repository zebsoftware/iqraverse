// Google OIDC ID token verification with pinned HTTPS JWKS endpoint, no token logging.
import {createPublicKey,verify,createHash} from 'node:crypto';
const invalid=()=>Object.assign(Error('Invalid Google identity'),{code:'INVALID_GOOGLE_TOKEN'});
const unavailable=()=>Object.assign(Error('Google key service unavailable'),{code:'GOOGLE_UNAVAILABLE'});
let cached=null,loading=null,lastUnknown=0;
async function keys(force=false){
 if(!force&&cached&&cached.until>Date.now())return cached.keys;
 if(loading)return loading;
 loading=(async()=>{
  try{
   const r=await fetch('https://www.googleapis.com/oauth2/v3/certs',{redirect:'error',signal:AbortSignal.timeout(5000)});
   if(!r.ok)throw unavailable();
   const j=await r.json();if(!Array.isArray(j.keys)||!j.keys.length||j.keys.length>30)throw unavailable();
   const max=Number(/max-age=(\d+)/i.exec(r.headers.get('cache-control')||'')?.[1]||300);
   cached={keys:j.keys,until:Date.now()+Math.min(3600,Math.max(0,max))*1000};return cached.keys;
  }catch{throw unavailable();}
 })();
 try{return await loading;}finally{loading=null;}
}
function decode(part){if(!/^[A-Za-z0-9_-]+$/.test(part))throw invalid();try{return JSON.parse(Buffer.from(part,'base64url').toString('utf8'));}catch{throw invalid();}}
export async function verifyGoogleToken(token,audience,{now=Date.now(),getKeys=keys}={}){
 if(typeof token!=='string'||token.length>8192||typeof audience!=='string'||!audience)throw invalid();
 const parts=token.split('.');if(parts.length!==3)throw invalid();
 const [h,p,s]=parts,header=decode(h),claims=decode(p);
 if(!header||header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>200||header.crit!==undefined||!s||!/^[A-Za-z0-9_-]+$/.test(s))throw invalid();
 let jwks=await getKeys();let jwk=jwks.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
 if(!jwk&&Date.now()-lastUnknown>30000){lastUnknown=Date.now();jwks=await getKeys(true);jwk=jwks.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));}
 if(!jwk)throw invalid();
 try{if(!verify('RSA-SHA256',Buffer.from(h+'.'+p),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(s,'base64url')))throw invalid();}catch{throw invalid();}
 const sec=Math.floor(now/1000);
 if(!claims||!['accounts.google.com','https://accounts.google.com'].includes(claims.iss)||claims.aud!==audience||!Number.isInteger(claims.exp)||claims.exp<=sec||!Number.isInteger(claims.iat)||claims.iat>sec+30||claims.iat<sec-600||(claims.nbf!==undefined&&(!Number.isInteger(claims.nbf)||claims.nbf>sec))||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255||claims.email_verified!==true||typeof claims.email!=='string'||claims.email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(claims.email))throw invalid();
 const email=claims.email.toLowerCase();
 // Google is authoritative for Gmail and managed Workspace emails only.
 if(!email.endsWith('@gmail.com')&&!(typeof claims.hd==='string'&&claims.hd&&email.endsWith('@'+claims.hd.toLowerCase())))throw invalid();
 return {sub:claims.sub,email,name:typeof claims.name==='string'&&claims.name.trim()?claims.name.trim().slice(0,200):email.split('@')[0].slice(0,200),expiresAt:new Date(claims.exp*1000),tokenHash:createHash('sha256').update(h+'.'+p).digest('hex')};
}
export async function consumeGoogleToken(tx,identity){
 if(identity.expiresAt<=new Date())return false;
 await tx.googleTokenUse.deleteMany({where:{expiresAt:{lte:new Date()}}});
 const inserted=await tx.googleTokenUse.createMany({data:[{tokenHash:identity.tokenHash,expiresAt:identity.expiresAt}],skipDuplicates:true});
 return inserted.count===1;
}
