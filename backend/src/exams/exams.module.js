import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthCoreModule } from '../auth/auth-core.module.js';
import { ExamsController } from './exams.controller.js';
import { ExamsService } from './exams.service.js';
import { ExamsGuard } from './exams.guard.js';

@Module({
  imports: [PrismaModule, AuthCoreModule],
  controllers: [ExamsController],
  providers: [ExamsService, ExamsGuard],
})
export class ExamsModule {}
