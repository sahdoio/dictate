import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AccessTokenIssuer } from '#modules/iam/application/ports/access-token-issuer.port';
import type { AuthUser } from '#modules/iam/application/dto/auth-user.dto';

@Injectable()
export class JwtAccessTokenIssuer extends AccessTokenIssuer {
  constructor(private readonly jwt: JwtService) {
    super();
  }

  issue(user: AuthUser): Promise<string> {
    return this.jwt.signAsync({ sub: user.id, email: user.email, name: user.name });
  }
}
