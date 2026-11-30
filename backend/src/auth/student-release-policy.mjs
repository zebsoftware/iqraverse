// Native-only candidate. Team must verify the ingress boundary on an isolated Railway service.
// Never treat a forwarding header as proof of TLS without that verified boundary.
const hostname=/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.up\.railway\.app$/;
export function studentConfig(env=process.env){
 if(env.NODE_ENV!=='production'||env.RAILWAY_HEALTH_ONLY!=='0'||env.STUDENT_API_STAGE!=='native-review-v1'||env.AUTH_INGRESS_REVIEWED!=='1'||env.AUTH_LOCAL_HTTP==='1'||env.AUTH_LOCAL_NATIVE==='1')throw Error('Student review startup not authorized');
 if(!hostname.test(env.AUTH_PUBLIC_HOST||'')||!/^re_[A-Za-z0-9_-]{12,}$/.test(env.RESEND_API_KEY||'')||! /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(env.AUTH_EMAIL_FROM||'')||! /^[a-f0-9]{64}$/i.test(env.AUTH_RATE_SECRET||'')||env.AUTH_RATE_SECRET===env.JWT_ACCESS_SECRET)throw Error('Student review config invalid');
 if(env.AUTH_PUBLIC_HOST==='iqraverse-production-c4667bc0.up.railway.app')throw Error('Review mode cannot use current production hostname');
 if(!['0','1'].includes(env.STUDENT_ASSESSMENTS_ENABLED))throw Error('Explicit assessment gate required');
 return {host:env.AUTH_PUBLIC_HOST,assessments:env.STUDENT_ASSESSMENTS_ENABLED==='1',emailFrom:env.AUTH_EMAIL_FROM,mailKey:env.RESEND_API_KEY,rateSecret:env.AUTH_RATE_SECRET};
}
const id='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const routes=[
 ['GET',new RegExp('^/api/v1/exams/variants(?:/'+id+'/(?:subjects|blueprints))?$','i')],
 ['POST',/^\/api\/v1\/attempts\/(?:custom|mock)$/],
 ['GET',new RegExp('^/api/v1/attempts(?:/'+id+'(?:/result)?)?$','i')],
 ['PUT',new RegExp('^/api/v1/attempts/'+id+'/answers/'+id+'$','i')],
 ['POST',new RegExp('^/api/v1/attempts/'+id+'/(?:submit|integrity-events)$','i')],
 ['GET',new RegExp('^/api/v1/progress/'+id+'$','i')],
 ['GET',new RegExp('^/api/v1/learning/(?:topics/'+id+'/lessons|lessons/'+id+')$','i')]
];
export function nativeHeaders(h){return h&&h.origin===undefined&&h.cookie===undefined&&!Object.keys(h).some(k=>k.toLowerCase().startsWith('sec-fetch-'));}
export function studentRoute(method,path,h,cfg){
 if(method==='GET'&&path==='/api/v1/health')return 'health';
 if(!nativeHeaders(h)||h.host!==cfg.host||h['x-forwarded-proto']!=='https')return null;
 if(method==='POST'&&/^\/api\/v1\/auth\/(register|login|refresh|logout|verify-email|resend-verification)$/.test(path)){
  if(h['x-iqraverse-client']!=='native'||typeof h['content-type']!=='string'||!/^application\/json(?:\s*;|$)/i.test(h['content-type']))return null;
  return 'auth';
 }
 if(method==='GET'&&path==='/api/v1/me')return 'student';
 if(cfg.assessments&&routes.some(([m,r])=>m===method&&r.test(path)))return 'student';
 return null;
}
