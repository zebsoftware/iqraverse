import {Module} from '@nestjs/common';
import {PrismaModule} from '../prisma/prisma.module.js';
import {AuthCoreModule} from './auth-core.module.js';
import {AuthController} from './auth.controller.js';
import {LocalAuthController,MeController} from './local-auth.controller.js';
@Module({imports:[PrismaModule,AuthCoreModule],controllers:[AuthController,LocalAuthController,MeController],exports:[AuthCoreModule]})
export class AuthModule {}
