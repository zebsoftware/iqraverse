// Student API release policy. Trust forwarding headers solely at the reviewed,
// isolated ingress; never use forwarded client IP for auth or rate limiting.
import {timingSafeEqual} from 'node:crypto';
const hostname=/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.up\.railway\.app$/;
const hex=/^[a-f0-9]{64}$/;
const originPattern=/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export function studentConfig(env=process.env){
 if(env.NODE_ENV!=='production'||env.RAILWAY_HEALTH_ONLY!=='0'||!['native-review-v1','dual-review-v1','native-viva-v1','dual-viva-v1'].includes(env.STUDENT_API_STAGE)||env.AUTH_INGRESS_REVIEWED!=='1'||env.AUTH_LOCAL_HTTP==='1'||env.AUTH_LOCAL_NATIVE==='1')throw Error('Student review startup not authorized');
 if(!hostname.test(env.AUTH_PUBLIC_HOST||'')||!/^re_[A-Za-z0-9_-]{12,}$/.test(env.RESEND_API_KEY||'')||! /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(env.AUTH_EMAIL_FROM||'')||!hex.test(env.AUTH_RATE_SECRET||'')||!hex.test(env.JWT_ACCESS_SECRET||'')||env.AUTH_RATE_SECRET===env.JWT_ACCESS_SECRET)throw Error('Student review config invalid');
 const viva=['native-viva-v1','dual-viva-v1'].includes(env.STUDENT_API_STAGE);
 const live=env.AUTH_PUBLIC_HOST==='iqraverse-production-c4667bc0.up.railway.app';
 if(live!==viva)throw Error('Viva stage and production hostname must match');
 const registration=registrationMode(env);
 const googleEnabled=env.AUTH_GOOGLE_ENABLED==='1';
 if(env.AUTH_GOOGLE_ENABLED!==undefined&&!['0','1'].includes(env.AUTH_GOOGLE_ENABLED))throw Error('Invalid Google gate');
 if(googleEnabled&&!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(env.AUTH_GOOGLE_CLIENT_ID||''))throw Error('Google server client ID required');
 if(registration==='google-public'&&!googleEnabled)throw Error('Google public enrollment requires Google sign-in');
 if(!registration)throw Error('Invalid student registration mode');
 const restricted=['team-only','google-public'].includes(registration);
 const allowlist=restricted?teamEmails(env):[];
 if(restricted&&(!allowlist.length||allowlist.length>20||new Set(allowlist).size!==allowlist.length||allowlist.some(x=>! /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(x)||x.length>254)))throw Error('Explicit team email allowlist required');
 const senderDomain=env.AUTH_EMAIL_FROM.toLowerCase().split('@')[1];
 const testSender=senderDomain==='resend.dev'||senderDomain.endsWith('.resend.dev');
 // This flag is an operator attestation, not a live DNS/provider verification.
 // Public accounts need real inbox delivery; the Resend testing domain is never accepted.
 if(registration==='public'&&(testSender||env.AUTH_EMAIL_DOMAIN_VERIFIED!=='1'))throw Error('Public registration requires a verified sending domain');
 if(restricted&&testSender&&(!env.RESEND_TEST_RECIPIENT||!allowlist.includes(env.RESEND_TEST_RECIPIENT.trim().toLowerCase())))throw Error('Resend test recipient must be in team allowlist');
 if(!hex.test(env.AUTH_OTP_SECRET||'')||[env.AUTH_RATE_SECRET,env.JWT_ACCESS_SECRET].includes(env.AUTH_OTP_SECRET))throw Error('Independent OTP secret required');
 if(viva&&['STUDENT_CATALOG_ENABLED','STUDENT_LEARNING_ENABLED','STUDENT_PRACTICE_ENABLED'].some(k=>!['0','1'].includes(env[k])))throw Error('Explicit service flags required');
 if(viva&&((env.STUDENT_LEARNING_ENABLED==='1'||env.STUDENT_PRACTICE_ENABLED==='1'||env.STUDENT_ASSESSMENTS_ENABLED==='1')&&env.STUDENT_CATALOG_ENABLED!=='1'))throw Error('Catalog required for learning and assessment');
 if(!['0','1'].includes(env.STUDENT_ASSESSMENTS_ENABLED))throw Error('Explicit assessment gate required');
 const webEnabled=['dual-review-v1','dual-viva-v1'].includes(env.STUDENT_API_STAGE);
 if(webEnabled&&(!originPattern.test(env.AUTH_WEB_ORIGIN||'')||env.AUTH_WEB_ORIGIN==='https://'+env.AUTH_PUBLIC_HOST||!hex.test(env.AUTH_WEB_PROXY_SECRET||'')||[env.AUTH_RATE_SECRET,env.JWT_ACCESS_SECRET,env.AUTH_OTP_SECRET].includes(env.AUTH_WEB_PROXY_SECRET)))throw Error('Web proxy config invalid');
 return {host:env.AUTH_PUBLIC_HOST,viva,registration,googleEnabled,googleClientId:googleEnabled?env.AUTH_GOOGLE_CLIENT_ID:undefined,allowlist,otpSecret:env.AUTH_OTP_SECRET,mailTestRecipient:restricted&&testSender?env.RESEND_TEST_RECIPIENT.trim().toLowerCase():null,catalog:viva?env.STUDENT_CATALOG_ENABLED==='1':env.STUDENT_ASSESSMENTS_ENABLED==='1',learning:viva?env.STUDENT_LEARNING_ENABLED==='1':env.STUDENT_ASSESSMENTS_ENABLED==='1',practice:viva?env.STUDENT_PRACTICE_ENABLED==='1':env.STUDENT_ASSESSMENTS_ENABLED==='1',assessments:env.STUDENT_ASSESSMENTS_ENABLED==='1',emailFrom:env.AUTH_EMAIL_FROM,mailKey:env.RESEND_API_KEY,rateSecret:env.AUTH_RATE_SECRET,webEnabled,webOrigin:webEnabled?env.AUTH_WEB_ORIGIN:undefined,proxySecret:webEnabled?env.AUTH_WEB_PROXY_SECRET:undefined};
}
const id='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const routes=[
 ['GET',/^\/api\/v1\/attempts\/mock\/recovery$/],
 ['GET',new RegExp('^/api/v1/exams/variants(?:/'+id+'/(?:subjects|blueprints))?$','i')],
 ['POST',/^\/api\/v1\/attempts\/(?:custom|mock)$/],
 ['GET',new RegExp('^/api/v1/attempts(?:/'+id+'(?:/result)?)?$','i')],
 ['PUT',new RegExp('^/api/v1/attempts/'+id+'/answers/'+id+'$','i')],
 ['POST',new RegExp('^/api/v1/attempts/'+id+'/(?:submit|integrity-events|recover)$','i')],
 ['GET',new RegExp('^/api/v1/progress/'+id+'$','i')],
 ['GET',new RegExp('^/api/v1/learning/(?:topics/'+id+'/lessons|lessons/'+id+')$','i')]
];
export function nativeHeaders(h){return h&&h.origin===undefined&&h.cookie===undefined&&h['x-iqraverse-web-proxy']===undefined&&h['x-iqraverse-csrf']===undefined&&!Object.keys(h).some(k=>k.toLowerCase().startsWith('sec-fetch-'));}
export function requestTransport(method,h,cfg){
 if(!h||h.host!==cfg.host||h['x-forwarded-proto']!=='https')return null;
 if(h['x-iqraverse-client']==='native'&&nativeHeaders(h))return 'native';
 if(!cfg.webEnabled||h['x-iqraverse-client']!=='web')return null;
 const proof=h['x-iqraverse-web-proxy'];
 if(typeof proof!=='string'||!hex.test(proof)||typeof cfg.proxySecret!=='string'||!hex.test(cfg.proxySecret)||!timingSafeEqual(Buffer.from(proof,'hex'),Buffer.from(cfg.proxySecret,'hex')))return null;
 if(h.origin!==undefined&&h.origin!==cfg.webOrigin)return null;
 if(h['sec-fetch-site']!==undefined&&!['same-origin','none'].includes(h['sec-fetch-site']))return null;
 if(method!=='GET'&&(h.origin!==cfg.webOrigin||h['x-iqraverse-csrf']!=='1'))return null;
 return 'web';
}
export function studentRoute(method,path,h,cfg){
 if(method==='GET'&&path==='/api/v1/health')return 'health';
 const kind=requestTransport(method,h,cfg);
 if(!kind)return null;
 if(method==='POST'&&path==='/api/v1/auth/google'){
  if(typeof h['content-type']!=='string'||!/^application\/json(?:\s*;|$)/i.test(h['content-type'])||h.cookie!==undefined)return null;
  return cfg.googleEnabled?'auth':'unavailable';
 }
 if(method==='POST'&&/^\/api\/v1\/auth\/(register|login|refresh|logout|verify-email|resend-verification|forgot-password|reset-password)$/.test(path)){
  if(typeof h['content-type']!=='string'||!/^application\/json(?:\s*;|$)/i.test(h['content-type']))return null;
  return 'auth';
 }
 // Only refresh/logout consume a cookie. Proxy drops cookies on all student data routes.
 if(h.cookie!==undefined)return null;
 if(['GET','PATCH'].includes(method)&&path==='/api/v1/me')return 'student';
 if(method==='GET'&&path==='/api/v1/capabilities')return 'student';
 if(!routes.some(([m,r])=>m===method&&r.test(path)))return null;
 if(path.startsWith('/api/v1/exams/'))return cfg.catalog&&(!path.endsWith('/blueprints')||cfg.assessments)?'student':'unavailable';
 if(path.startsWith('/api/v1/learning/'))return cfg.learning?'student':'unavailable';
 if(path==='/api/v1/attempts/custom')return cfg.practice?'student':'unavailable';
 if(path==='/api/v1/attempts/mock'||path==='/api/v1/attempts/mock/recovery'||path.endsWith('/integrity-events')||path.endsWith('/recover'))return cfg.assessments?'student':'unavailable';
 return cfg.practice||cfg.assessments?'student':'unavailable';
 return null;
}

// Backward-compatible defaults: existing production stays restricted until explicit opt-in.
// Review deployments retain their previous behavior when no mode is configured.
export function registrationMode(env=process.env){
 if(env.STUDENT_REGISTRATION_MODE!==undefined)return ['public','team-only','google-public'].includes(env.STUDENT_REGISTRATION_MODE)?env.STUDENT_REGISTRATION_MODE:null;
 return ['native-viva-v1','dual-viva-v1'].includes(env.STUDENT_API_STAGE)?'team-only':'review';
}
function teamEmails(env){return (env.VIVA_STUDENT_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);}
export function studentEmailAllowed(email,env=process.env){
 if(typeof email!=='string'||!email)return false;
 const mode=registrationMode(env);
 if(mode==='public'||mode==='review'||mode==='google-public')return true;
 return mode==='team-only'&&teamEmails(env).includes(email.toLowerCase());
}

// Google-public opens student access, but keeps password enrollment/mail on the reviewed allowlist.
export function passwordEmailAllowed(email,env=process.env){
 if(registrationMode(env)==='google-public')return typeof email==='string'&&teamEmails(env).includes(email.toLowerCase());
 return studentEmailAllowed(email,env);
}
