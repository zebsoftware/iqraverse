import {Module} from '@nestjs/common';
import {PrismaModule} from '../prisma/prisma.module.js';
import {AuthCoreModule} from './auth-core.module.js';
import {ProductionStudentAuthController} from './production-student.controller.js';
@Module({imports:[PrismaModule,AuthCoreModule],controllers:[ProductionStudentAuthController]})
export class ProductionStudentAuthModule {}
