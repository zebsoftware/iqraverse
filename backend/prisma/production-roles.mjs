// Trusted production SSH operator only. Never creates or verifies identities.
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
export function parseArgs(args){
 const [cmd,...a]=args;
 if(cmd==='list'&&a.length===0)return {cmd};
 if(cmd==='--self-test'&&a.length===0)return {cmd};
 const email=x=>typeof x==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)&&x.length<=254;
 const evidence=x=>typeof x==='string'&&x.trim().length>=20&&x.length<=500;
 if(cmd==='bootstrap'&&a.length===3&&email(a[0])&&evidence(a[1])&&a[2]==='--confirm-first-admin')return {cmd,target:a[0].toLowerCase(),evidence:a[1]};
 if(['grant','revoke'].includes(cmd)&&a.length===5&&email(a[0])&&email(a[1])&&a[0].toLowerCase()!==a[1].toLowerCase()&&['admin','instructor','student'].includes(a[2])&&evidence(a[3])&&a[4]==='--confirm-role-change')return {cmd,actor:a[0].toLowerCase(),target:a[1].toLowerCase(),role:a[2],evidence:a[3]};
 throw Error('Usage: list | bootstrap <verified-email> "<authorization-reference>" --confirm-first-admin | grant/revoke <admin-email> <target-email> <admin|instructor|student> "<authorization-reference>" --confirm-role-change');
}
const active={status:'active',emailVerifiedAt:{not:null},profile:{isNot:null}};
const admin={...active,roles:{some:{revokedAt:null,role:{name:'admin'}}}};
export async function execute(prisma,a){
 if(a.cmd==='list')return prisma.user.findMany({select:{email:true,status:true,emailVerifiedAt:true,roles:{where:{revokedAt:null},select:{role:{select:{name:true}}}}},orderBy:{email:'asc'}});
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(37123001)`;
  const role=await tx.role.findUnique({where:{name:a.role??'admin'}});
  if(!role)throw Error('Required role missing');
  const target=await tx.user.findFirst({where:{...active,email:a.target}});
  if(!target)throw Error('Existing active verified account with profile required');
  const actor=a.cmd==='bootstrap'?target:await tx.user.findFirst({where:{...admin,email:a.actor}});
  if(!actor)throw Error('Existing verified administrator required');
  const ids=[...new Set([actor.id,target.id])].sort();
  for(const id of ids)await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`;
  if(!await tx.user.findFirst({where:{...active,id:target.id}}))throw Error('Target no longer eligible');
  if(a.cmd!=='bootstrap'&&!await tx.user.findFirst({where:{...admin,id:actor.id}}))throw Error('Actor no longer eligible');
  if(a.cmd==='bootstrap'&&await tx.userRole.count({where:{roleId:role.id}}))throw Error('Administrator grant history exists; bootstrap denied');
  const key={userId_roleId:{userId:target.id,roleId:role.id}};
  const existing=await tx.userRole.findUnique({where:key});
  const now=new Date();
  if(a.cmd==='revoke'){
   if(!existing||existing.revokedAt)throw Error('Active grant required');
   if(role.name==='admin'&&await tx.user.count({where:admin})<=1)throw Error('Cannot revoke final active administrator');
   await tx.userRole.update({where:key,data:{revokedAt:now,revokedBy:actor.id}});
  }else{
   if(existing&&!existing.revokedAt)throw Error('Role already assigned');
   await tx.userRole.upsert({where:key,create:{userId:target.id,roleId:role.id,grantedBy:a.cmd==='bootstrap'?null:actor.id},update:{grantedAt:now,grantedBy:actor.id,revokedAt:null,revokedBy:null}});
  }
  await tx.authSessionFamily.updateMany({where:{userId:target.id,revokedAt:null},data:{revokedAt:now}});
  await tx.auditEvent.create({data:{actorId:actor.id,action:a.cmd==='bootstrap'?'role.bootstrap':('role.'+a.cmd),targetType:'user',targetId:target.id,evidenceReference:role.name+': '+a.evidence}});
  return {operation:a.cmd,email:target.email,role:role.name,sessionsRevoked:true,studentLoginWarning:'Student API requires exactly the student role.'};
 },{isolationLevel:'Serializable',timeout:30000});
}
function selfTest(){
 assert.equal(parseArgs(['list']).cmd,'list');
 assert.equal(parseArgs(['bootstrap','a@example.com','Actual authorization reference','--confirm-first-admin']).cmd,'bootstrap');
 assert.throws(()=>parseArgs(['bootstrap','a@example.com','short','--confirm-first-admin']));
 assert.throws(()=>parseArgs(['grant','a@example.com','A@example.com','admin','Actual authorization reference','--confirm-role-change']));
 assert.throws(()=>parseArgs(['grant','a@example.com','b@example.com','owner','Actual authorization reference','--confirm-role-change']));
 console.log('Role command validation tests passed');
}
async function main(){
 const a=parseArgs(process.argv.slice(2));if(a.cmd==='--self-test'){selfTest();return;}
 if(process.env.NODE_ENV!=='production'||!process.env.DATABASE_URL)throw Error('Production runtime and database required');
 if(!process.env.RAILWAY_ENVIRONMENT_ID||process.env.RAILWAY_ENVIRONMENT_NAME!=='production')throw Error('Existing Railway production runtime required');
 if(a.cmd!=='list'&&process.env.RAILWAY_HEALTH_ONLY!=='1')throw Error('Enable health-only mode before role changes');
 const {PrismaClient}=await import('@prisma/client');const {PrismaPg}=await import('@prisma/adapter-pg');
 const prisma=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
 try{console.log(JSON.stringify(await execute(prisma,a),null,2));}finally{await prisma.$disconnect();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.code?'Role operation failed; check database or transaction state.':e.message);process.exitCode=1;});
