import { Injectable, Inject, HttpException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { createPractice,getPractice,savePractice,submitPractice,getPracticeResult } from './practice-persistence.mjs';
import {createMock,operateMock,discoverMockRecovery,recoverMock} from './mock-persistence.mjs';
import {uuid} from './practice-persistence.mjs';
import {studentConfig} from '../auth/student-release-policy.mjs';
const statuses={VALIDATION_ERROR:400,UNAUTHENTICATED:401,FORBIDDEN:403,NOT_FOUND:404,INVALID_BLUEPRINT:409,RETAKE_LIMIT:409,INSUFFICIENT_QUESTION_BANK:409,IDEMPOTENCY_CONFLICT:409,ACTIVE_SECURE_MOCK:409,ATTEMPT_ACTIVE:409,ATTEMPT_FINALIZED:409,RATE_LIMITED:429};
@Injectable()
export class AttemptsService {
 constructor(prisma){this.prisma=prisma;}
 async run(fn,...args){try{return await fn(this.prisma,...args);}catch(error){if(statuses[error.code])throw new HttpException({code:error.code,message:error.message},statuses[error.code]);throw error;}}
 create(auth,body,key){return this.run(createPractice,auth,body,key);}
 startMock(auth,body,key){return this.run(createMock,auth,body,key);}
 discoverRecovery(auth){return this.run(discoverMockRecovery,auth);}
 recover(auth,id,body){return this.run(recoverMock,auth,id,body);}
 integrity(auth,id,body){
  if(!body||Object.keys(body).length!==2||!uuid(body.eventId)||body.type!=='screen_away')throw new HttpException({code:'VALIDATION_ERROR',message:'Invalid integrity event'},400);
  return this.run(operateMock,auth,id,{action:'integrity',eventId:body.eventId,type:body.type});
 }
 async isMock(auth,id){
  if(!uuid(id))throw new HttpException({code:'VALIDATION_ERROR',message:'Invalid attempt ID'},400);
  const a=await this.prisma.attempt.findFirst({where:{id,userId:auth?.user?.id},select:{mode:true}});
  if(process.env.NODE_ENV==='production'&&a){const c=studentConfig();if((a.mode==='mock'&&!c.assessments)||(a.mode==='practice'&&!c.practice))throw new HttpException({code:'SERVICE_UNAVAILABLE',message:'Attempt mode not released'},503);}
  return a?.mode==='mock';
 }
 async get(auth,id){return await this.isMock(auth,id)?this.run(operateMock,auth,id,{action:'read'}):this.run(getPractice,auth,id);}
 async save(auth,id,item,body){return await this.isMock(auth,id)?this.run(operateMock,auth,id,{action:'save',itemId:item,answer:body?.answer}):this.run(savePractice,auth,id,item,body);}
 async submit(auth,id){return await this.isMock(auth,id)?this.run(operateMock,auth,id,{action:'submit'}):this.run(submitPractice,auth,id);}
 async result(auth,id){return await this.isMock(auth,id)?this.run(operateMock,auth,id,{action:'result'}):this.run(getPracticeResult,auth,id);}
}
Inject(PrismaService)(AttemptsService,undefined,0);
