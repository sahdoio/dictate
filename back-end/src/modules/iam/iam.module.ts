import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { env } from '#config/env';
import { LoginUseCase } from './application/login.use-case';
import { AccessTokenIssuer } from './application/ports/access-token-issuer.port';
import { PasswordHasher } from './application/ports/password-hasher.port';
import { UserRepository } from './domain/user.repository';
import { AuthController } from './infra/http/auth.controller';
import { AuthGuard } from './infra/http/auth.guard';
import { TypeOrmUserRepository } from './infra/persistence/typeorm-user.repository';
import { UserOrmEntity } from './infra/persistence/user.orm-entity';
import { JwtAccessTokenIssuer } from './infra/security/jwt-access-token-issuer';
import { ScryptPasswordHasher } from './infra/security/scrypt-password-hasher';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserOrmEntity]),
    JwtModule.registerAsync({
      useFactory: () => ({ secret: env().JWT_SECRET, signOptions: { expiresIn: env().JWT_EXPIRES_IN_SECONDS } }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    LoginUseCase,
    { provide: UserRepository, useClass: TypeOrmUserRepository },
    { provide: PasswordHasher, useClass: ScryptPasswordHasher },
    { provide: AccessTokenIssuer, useClass: JwtAccessTokenIssuer },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class IamModule {}
