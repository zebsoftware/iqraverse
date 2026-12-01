// Signed, short-lived health preflight; no raw request headers or secrets returned.
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
export const PRODUCTION_HOST='iqraverse-production-c4667bc0.up.railway.app';
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const mac=(secret,parts)=>createHmac('sha256',secret).update(JSON.stringify(parts)).digest('hex');
const equal=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
export function createIngressChallenge(secret,now=Date.now()){
 if(!hex(secret))throw Error('Invalid probe secret');
 const nonce=randomBytes(16).toString('hex'),timestamp=String(now);
 return {nonce,timestamp,header:[timestamp,nonce,mac(secret,['ingress-request-v1',PRODUCTION_HOST,timestamp,nonce])].join('.')};
}
export function ingressHealthProof(env,headers,now=Date.now()){
 if(env.NODE_ENV!=='production'||env.RAILWAY_HEALTH_ONLY!=='1'||env.AUTH_PUBLIC_HOST!==PRODUCTION_HOST||!hex(env.AUTH_RATE_SECRET))return null;
 const challenge=headers['x-iqraverse-ingress-challenge'];
 if(typeof challenge!=='string'||!/^\d{13}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(challenge))return null;
 const [timestamp,nonce,signature]=challenge.split('.');
 if(Math.abs(now-Number(timestamp))>60000||!equal(signature,mac(env.AUTH_RATE_SECRET,['ingress-request-v1',PRODUCTION_HOST,timestamp,nonce])))return null;
 const hostMatches=headers.host===PRODUCTION_HOST,protoExactlyHttps=headers['x-forwarded-proto']==='https',edgeHeaderPresent=typeof headers['x-railway-edge']==='string'&&headers['x-railway-edge'].trim().length>0;
 const signatureOut=mac(env.AUTH_RATE_SECRET,['ingress-response-v1',timestamp,nonce,hostMatches,protoExactlyHttps,edgeHeaderPresent]);
 return {nonce,hostMatches,protoExactlyHttps,edgeHeaderPresent,signature:signatureOut};
}
export function verifyIngressHealthProof(secret,challenge,result){
 return Boolean(result&&result.nonce===challenge.nonce&&['hostMatches','protoExactlyHttps','edgeHeaderPresent'].every(k=>typeof result[k]==='boolean')&&equal(result.signature,mac(secret,['ingress-response-v1',challenge.timestamp,challenge.nonce,result.hostMatches,result.protoExactlyHttps,result.edgeHeaderPresent])));
}
