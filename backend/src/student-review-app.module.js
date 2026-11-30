import {Module} from '@nestjs/common';
import {PrismaModule} from './prisma/prisma.module.js';
import {ProductionStudentAuthModule} from './auth/production-student.module.js';
import {ExamsModule} from './exams/exams.module.js';
import {AttemptsModule} from './attempts/attempts.module.js';
import {LearningModule} from './learning/learning.module.js';
// Deliberately excludes AuthModule (local controllers) and NsctAdminModule.
@Module({imports:[PrismaModule,ProductionStudentAuthModule,ExamsModule,AttemptsModule,LearningModule]})
export class StudentReviewAppModule {}
