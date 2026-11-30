// Test-only, separate PostgreSQL. Never import this harness into the server.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {randomUUID,createHash} from 'node:crypto';
import * as argon2 from 'argon2';
import {requestReset,consumeReset} from '../src/auth/password-recovery.mjs';
import {takeAuthBudget} from '../src/auth/production-rate.mjs';
import {listLessons} from '../src/learning/learning-persistence.mjs';
const u=new URL(process.env.DATABASE_URL||'http://invalid');
assert.ok(process.env.CI==='true'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.pathname==='/iqraverse_ci'&&!u.search,'CI-only isolated database required');
const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
try{
 assert.equal((await db.$queryRaw`SELECT current_database() AS name`)[0].name,'iqraverse_ci');
 assert.equal(await db.role.count(),3);assert.equal(await db.subject.count(),10);assert.equal(await db.topic.count(),149);
 const email='ci-'+randomUUID()+'@example.invalid';
 const password='ci-original-password-01',newPassword='ci-new-password-02';
 const user=await db.user.create({data:{email,passwordHash:await argon2.hash(password,{type:argon2.argon2id}),emailVerifiedAt:new Date(),profile:{create:{displayName:'CI only'}},roles:{create:{role:{connect:{name:'student'}}}}}});
 const family=await db.authSessionFamily.create({data:{userId:user.id,transport:'native',expiresAt:new Date(Date.now()+3600000)}});
 let captured;
 await requestReset(db,email,{},async(to,token,cfg,purpose)=>{assert.equal(to,email);assert.equal(purpose,'password-reset');captured=token;});
 assert.match(captured,/^[a-f0-9]{64}$/);
 const saved=await db.resetToken.findFirst({where:{userId:user.id}});
 assert.equal(saved.tokenHash,createHash('sha256').update(captured).digest('hex'));assert.notEqual(saved.tokenHash,captured);
 const concurrent=await Promise.all([consumeReset(db,captured,newPassword),consumeReset(db,captured,newPassword)]);
 assert.equal(concurrent.filter(Boolean).length,1);
 assert.ok(await argon2.verify((await db.user.findUnique({where:{id:user.id}})).passwordHash,newPassword));
 assert.ok((await db.authSessionFamily.findUnique({where:{id:family.id}})).revokedAt);
 assert.equal(await consumeReset(db,captured,newPassword),false);
 const denied=await db.resetToken.create({data:{userId:user.id,tokenHash:createHash('sha256').update('b'.repeat(64)).digest('hex'),expiresAt:new Date(Date.now()-1000)}});
 assert.equal(await consumeReset(db,'b'.repeat(64),newPassword),false);
 await assert.rejects(listLessons(db,{user:{id:user.id},familyId:family.id},randomUUID()),{code:'UNAUTHENTICATED'});
 const budget=await Promise.all(Array.from({length:5},()=>takeAuthBudget(db,'forgot-password',email,'a'.repeat(64))));
 assert.equal(budget.filter(Boolean).length,2);
 console.log('PASS PostgreSQL: migrations, curriculum, hashed reset token, concurrent single use, password replacement, session revocation, expiry, revoked study access and durable rate budget');
}finally{await db.$disconnect();}
