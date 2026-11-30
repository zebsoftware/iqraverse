import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthCoreModule } from '../auth/auth-core.module.js';
import { ExamsGuard } from '../exams/exams.guard.js';
import { AttemptsService } from './attempts.service.js';
import { AttemptsController } from './attempts.controller.js';
import { AnalyticsController } from './analytics.controller.js';
@Module({imports:[PrismaModule,AuthCoreModule],controllers:[AttemptsController,AnalyticsController],providers:[AttemptsService,ExamsGuard]})
export class AttemptsModule {}
