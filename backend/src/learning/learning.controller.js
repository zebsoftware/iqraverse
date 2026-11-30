import {Controller,Get,Bind,Param,Req,Inject,UseGuards,HttpException} from '@nestjs/common';
import {ApiTags,ApiBearerAuth,ApiOperation} from '@nestjs/swagger';
import {PrismaService} from '../prisma/prisma.service.js';
import {ExamsGuard} from '../exams/exams.guard.js';
import {listLessons,getLesson} from './learning-persistence.mjs';
const statuses={VALIDATION_ERROR:400,UNAUTHENTICATED:401,FORBIDDEN:403,NOT_FOUND:404,ACTIVE_SECURE_MOCK:409};
@ApiTags('Learning — curriculum (proposed contract)')
@ApiBearerAuth()
@UseGuards(ExamsGuard)
@Controller('learning')
export class LearningController {
 constructor(prisma){this.prisma=prisma;}
 async run(fn,...args){try{return await fn(this.prisma,...args);}catch(e){if(statuses[e.code])throw new HttpException({code:e.code,message:e.message},statuses[e.code]);throw e;}}
 @Get('topics/:topicId/lessons')
 @Bind(Req(),Param('topicId'))
 @ApiOperation({summary:'List reviewed curriculum lessons for an active published topic'})
 list(req,id){return this.run(listLessons,req.auth,id);}
 @Get('lessons/:lessonId')
 @Bind(Req(),Param('lessonId'))
 @ApiOperation({summary:'Read a reviewed curriculum lesson; blocked during active secure mock'})
 detail(req,id){return this.run(getLesson,req.auth,id);}
}
Inject(PrismaService)(LearningController,undefined,0);
