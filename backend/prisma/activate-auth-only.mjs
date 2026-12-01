// Read-only production authentication activation. No educational data needed.
import 'dotenv/config';
import {readdirSync,readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import https from 'node:https';
import http from 'node:http';
import {Client} from 'pg';
import {studentConfig} from '../src/auth/student-release-policy.mjs';
import {PRODUCTION_HOST,createIngressChallenge,verifyIngressHealthProof} from '../src/security/ingress-health-proof.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const off={STUDENT_CATALOG_ENABLED:'0',STUDENT_LEARNING_ENABLED:'0',STUDENT_PRACTICE_ENABLED:'0',STUDENT_ASSESSMENTS_ENABLED:'0'};
const evidence=x=>typeof x==='string'&&x.trim().length>=10&&x.length<=500;
export function authOnlyVariables(env){
 check(env.NODE_ENV==='production'&&env.AUTH_PUBLIC_HOST===PRODUCTION_HOST&&env.STUDENT_REGISTRATION_MODE==='team-only','Existing production team-only configuration required');
 check(env.RAILWAY_HEALTH_ONLY==='1','Keep current deployment restricted during preflight');
 check(env.AUTH_EMAIL_FROM==='onboarding@resend.dev','Existing Resend test sender required');
 check(evidence(env.AUTH_NETWORK_REVIEW_REFERENCE)&&evidence(env.AUTH_INBOX_DELIVERY_REFERENCE)&&evidence(env.AUTH_BACKUP_RESTORE_REFERENCE)&&evidence(env.AUTH_RELEASE_CI_REFERENCE),'Actual network, permitted inbox, backup and exact green CI evidence references required');
 check(typeof env.RESEND_TEST_RECIPIENT==='string'&&env.AUTH_INBOX_DELIVERY_RECIPIENT?.trim().toLowerCase()===env.RESEND_TEST_RECIPIENT.trim().toLowerCase(),'Delivery evidence must match permitted inbox');
 check(env.AUTH_LOCAL_HTTP==='0'&&env.AUTH_LOCAL_NATIVE==='0','Disable local authentication');
 const activation={STUDENT_API_STAGE:env.STUDENT_API_STAGE,STUDENT_REGISTRATION_MODE:'team-only',AUTH_EMAIL_DOMAIN_VERIFIED:'0',AUTH_INGRESS_REVIEWED:'1',RAILWAY_HEALTH_ONLY:'0',...off};
 const config=studentConfig({...env,...activation});
 check(config.mailTestRecipient&&config.viva,'Expected production test-inbox restriction');
 return activation;
}
function probe(protocol,method,path,headers={}){
 const transport=protocol==='https:'?https:http;
 return new Promise((resolve,reject)=>{
  const req=transport.request({hostname:PRODUCTION_HOST,method,path,headers,timeout:12000},res=>{
   let body='';res.setEncoding('utf8');res.on('data',x=>{body+=x;if(body.length>65536)res.destroy(Error('Oversized response'));});res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,location:res.headers.location,body}));
  });req.on('timeout',()=>req.destroy(Error('Timeout')));req.on('error',reject);req.end();
 });
}
export async function checkAuthIngress(secret,send=probe){
 const cases=[['baseline',{}],['spoof-http',{'X-Forwarded-Proto':'http'}],['spoof-chain',{'X-Forwarded-Proto':'https,http'}],['duplicate-proto',{'X-Forwarded-Proto':['http','https']}]];
 const forwarding=[];
 for(const [name,headers] of cases){
  const challenge=createIngressChallenge(secret);
  const r=await send('https:','GET','/api/v1/health',{...headers,'X-IqraVerse-Ingress-Challenge':challenge.header});
  if(name!=='baseline'&&[400,403,421,431].includes(r.status)){forwarding.push({test:name,status:r.status,outcome:'rejected'});continue;}
  check(r.status===200,'HTTPS ingress probe failed: '+name);
  const body=JSON.parse(r.body),p=body.ingress;
  check(body.status==='ok'&&verifyIngressHealthProof(secret,challenge,p)&&p.hostMatches&&p.protoExactlyHttps&&p.edgeHeaderPresent,'Forwarding not proven: '+name);
  forwarding.push({test:name,status:r.status,outcome:'normalized'});
 }
 const plaintext=[];
 for(const [method,path] of [['GET','/api/v1/health'],['POST','/api/v1/auth/register']]){
  // No real credentials or challenge signature on plaintext requests.
  const r=await send('http:',method,path,{'X-Forwarded-Proto':'https'});
  const location=r.location?new URL(r.location,'http://'+PRODUCTION_HOST+path):null;
  check(([301,302,303,307,308].includes(r.status)&&location?.protocol==='https:'&&location.hostname===PRODUCTION_HOST)||[400,403,405,426].includes(r.status),'Plain HTTP not rejected or redirected');
  plaintext.push({method,status:r.status});
 }
 for(const path of ['/api/v1/admin/sources','/docs','/api/v1/me']){
  const r=await send('https:','GET',path,{'X-IqraVerse-Client':'native'});
  check([403,404].includes(r.status),'Restricted deployment unexpectedly exposes '+path);
 }
 return {forwarding,plaintext,restrictedRoutesBlocked:true};
}
export async function checkAuthDatabase(connectionString){
 const client=new Client({connectionString,connectionTimeoutMillis:10000,statement_timeout:30000});
 await client.connect();
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const m=(await client.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM _prisma_migrations')).rows;
  check(!m.some(x=>!x.finished_at&&!x.rolled_back_at),'Unresolved failed migration');
  const dir=new URL('./migrations/',import.meta.url);
  const names=readdirSync(dir,{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name);
  for(const name of names){
   const bytes=readFileSync(new URL(name+'/migration.sql',dir));
   const digest=createHash('sha256').update(bytes).digest('hex');
   check(m.some(x=>x.migration_name===name&&x.finished_at&&!x.rolled_back_at&&x.checksum===digest),'Missing or mismatched migration '+name);
  }
  check(m.filter(x=>x.finished_at&&!x.rolled_back_at).every(x=>names.includes(x.migration_name)),'Unexpected applied migration');
  const roles=(await client.query("SELECT name::text FROM roles WHERE name IN ('student','instructor','admin')")).rows;
  check(roles.length===3,'Seeded roles missing');
  for(const sql of ['SELECT id,email,password_hash,status,email_verified_at FROM users LIMIT 0','SELECT user_id,display_name FROM profiles LIMIT 0','SELECT user_id,role_id,revoked_at FROM user_roles LIMIT 0','SELECT id,user_id,transport,expires_at,revoked_at FROM auth_session_families LIMIT 0','SELECT family_id,token_hash,expires_at,rotated_at,revoked_at FROM refresh_sessions LIMIT 0','SELECT user_id,token_hash,otp_version,failed_attempts,expires_at,used_at FROM verification_tokens LIMIT 0','SELECT user_id,token_hash,expires_at,used_at FROM reset_tokens LIMIT 0','SELECT operation,identity_key,window_start,attempts FROM auth_rate_windows LIMIT 0'])await client.query(sql);
  await client.query('COMMIT');
  return {appliedMigrations:names.length,rolesReady:true,authenticationSchemaReady:true,contentRequired:false};
 }finally{await client.end();}
}
async function main(){
 check(process.argv.length===3&&process.argv[2]==='--confirm-reviewed-authentication','Use --confirm-reviewed-authentication after verifying actual operator evidence');
 const activation=authOnlyVariables(process.env);
 const u=new URL(process.env.DATABASE_URL);
 check(['postgres:','postgresql:'].includes(u.protocol)&&!['localhost','127.0.0.1','::1','[::1]'].includes(u.hostname)&&!/(?:ci|demo|test|staging)(?:$|[_-])/i.test(u.pathname.slice(1)),'Existing production database required');
 const database=await checkAuthDatabase(process.env.DATABASE_URL);
 const ingress=await checkAuthIngress(process.env.AUTH_RATE_SECRET);
 console.log(JSON.stringify({mode:'authentication-only',database,ingress,activation,notice:'Apply activation values together to the existing Railway service. Private network and actual inbox delivery remain operator attestations. No records or Railway variables changed.'},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('Authentication activation stopped: '+(typeof e.message==='string'&&/^(Use |Existing |Keep |Actual |Delivery |Disable |Expected |Unresolved |Missing or mismatched |Unexpected applied |Seeded |HTTPS ingress |Forwarding not |Plain HTTP |Restricted deployment)/.test(e.message)?e.message:'Check private configuration, database and production ingress.'));process.exitCode=1;});
