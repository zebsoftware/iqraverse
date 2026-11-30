import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ExamsModule } from './exams/exams.module.js';
import { AttemptsModule } from './attempts/attempts.module.js';
import { LearningModule } from './learning/learning.module.js';
import { NsctAdminModule } from './admin/nsct-admin.module.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ExamsModule,
    AttemptsModule,
    NsctAdminModule,
    LearningModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}