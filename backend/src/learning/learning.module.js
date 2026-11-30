import {Module} from '@nestjs/common';
import {PrismaModule} from '../prisma/prisma.module.js';
import {AuthModule} from '../auth/auth.module.js';
import {ExamsGuard} from '../exams/exams.guard.js';
import {LearningController} from './learning.controller.js';
@Module({imports:[PrismaModule,AuthModule],controllers:[LearningController],providers:[ExamsGuard]})
export class LearningModule {}
