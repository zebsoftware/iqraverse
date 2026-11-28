import { Controller, Get, Post, Bind, Req, Res, Query, Param, Body, Inject, UseGuards, HttpCode, HttpException } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery, ApiBody } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExamsGuard } from '../exams/exams.guard.js';
import { sources, records, detail, propose } from './nsct-admin-persistence.mjs';
const status={VALIDATION_ERROR:400,UNAUTHENTICATED:401,FORBIDDEN:403,NOT_FOUND:404,ACTIVE_SECURE_MOCK:409,CONFLICT:409};
@ApiTags('Admin — local NSCT staging')
@ApiBearerAuth()
@UseGuards(ExamsGuard)
@Controller('admin/nsct')
export class NsctAdminController {
 constructor(prisma){this.prisma=prisma;}
 async run(req,res,fn,...args){res.setHeader('Cache-Control','no-store');if(process.env.NODE_ENV==='production'||process.env.AUTH_LOCAL_HTTP!=='1'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress))throw new HttpException({code:'FORBIDDEN',message:'Local admin only'},403);try{return await fn(this.prisma,req.auth,...args);}catch(e){if(status[e.code])throw new HttpException({code:e.code,message:e.message},status[e.code]);throw e;}}
 @Get('sources')
 @Bind(Req(),Res({passthrough:true}))
 @ApiOperation({summary:'List external NSCT sources and staging counts'})
 listSources(req,res){return this.run(req,res,sources);}
 @Get('records')
 @Bind(Req(),Res({passthrough:true}),Query())
 @ApiQuery({name:'batchId',required:true,type:String})
 @ApiQuery({name:'cursor',required:false,type:String})
 @ApiQuery({name:'limit',required:false,type:Number})
 @ApiQuery({name:'parserOutcome',required:false,enum:['valid','malformed','duplicate']})
 @ApiQuery({name:'reviewStatus',required:false,enum:['quarantined','pending','approved','rejected']})
 listRecords(req,res,query){return this.run(req,res,records,query);}
 @Get('records/:id')
 @Bind(Req(),Res({passthrough:true}),Param('id'))
 getRecord(req,res,id){return this.run(req,res,detail,id);}
 @Post('records/:id/review-proposals')
 @HttpCode(200)
 @Bind(Req(),Res({passthrough:true}),Param('id'),Body())
 @ApiBody({schema:{type:'object',required:['topicId','difficulty','correctOptionId','explanation','notes','expectedRevision'],properties:{topicId:{type:'string',format:'uuid'},difficulty:{type:'string',enum:['easy','medium','hard']},correctOptionId:{type:'string',enum:['A','B','C','D']},explanation:{type:'string'},notes:{type:'string'},expectedRevision:{type:'integer',minimum:0}}}})
 saveProposal(req,res,id,body){return this.run(req,res,propose,id,body);}
}
Inject(PrismaService)(NsctAdminController,undefined,0);
