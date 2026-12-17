import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { env } from '../../config/env.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { LoginUseCase } from './login.use-case.js';
import { User } from './user.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    JwtModule.registerAsync({
      useFactory: () => ({ secret: env().JWT_SECRET, signOptions: { expiresIn: env().JWT_EXPIRES_IN_SECONDS } }),
    }),
  ],
  controllers: [AuthController],
  providers: [LoginUseCase, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class IamModule {}
