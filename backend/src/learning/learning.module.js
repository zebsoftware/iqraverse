import {Module} from '@nestjs/common';
import {PrismaModule} from '../prisma/prisma.module.js';
import {AuthCoreModule} from '../auth/auth-core.module.js';
import {ExamsGuard} from '../exams/exams.guard.js';
import {LearningController} from './learning.controller.js';
@Module({imports:[PrismaModule,AuthCoreModule],controllers:[LearningController],providers:[ExamsGuard]})
export class LearningModule {}
