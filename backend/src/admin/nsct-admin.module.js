import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ExamsGuard } from '../exams/exams.guard.js';
import { NsctAdminController } from './nsct-admin.controller.js';
@Module({imports:[PrismaModule,AuthModule],controllers:[NsctAdminController],providers:[ExamsGuard]})
export class NsctAdminModule {}
