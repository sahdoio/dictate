import { rmSync } from 'node:fs';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';

await import('../src/config/load-env.js');
// The e2e suite runs against the real PostgreSQL from docker compose, in its own database.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://dictate:dictate@localhost:5442/dictate_test';
process.env.CREDENTIALS_SECRET ||= 'test-secret-test-secret';
process.env.JWT_SECRET ||= 'test-jwt-secret-test-jwt-secret';
process.env.SEED_USER_EMAIL = 'demo@dictate.dev';
process.env.SEED_USER_PASSWORD = 'dictate-demo-2026';
process.env.DATA_DIR = 'data-test';
rmSync('data-test', { recursive: true, force: true });

const { AppModule } = await import('./../src/app.module.js');
const { createDataSource } = await import('./../src/shared/infra/database/data-source.js');
const { seedDefaultUser } = await import('./../src/shared/infra/database/seeds/default-user.seed.js');

describe('Dictate API (e2e)', () => {
  let app: INestApplication<App>;
  let token: string;

  beforeAll(async () => {
    const reset = createDataSource();
    await reset.initialize();
    await reset.dropDatabase();
    await reset.destroy();
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init(); // runs migrations
    const ds = createDataSource();
    await ds.initialize();
    await seedDefaultUser(ds);
    await ds.destroy();
  });

  afterAll(async () => {
    await app.close();
    rmSync('data-test', { recursive: true, force: true });
  });

  it('GET /api/health is public', () => request(app.getHttpServer()).get('/api/health').expect(200).expect({ status: 'ok' }));

  it('rejects requests without a token', () => request(app.getHttpServer()).get('/api/connection').expect(401));

  it('rejects a wrong password', () =>
    request(app.getHttpServer()).post('/api/auth/login').send({ email: 'demo@dictate.dev', password: 'nope' }).expect(401));

  it('logs in with the seeded user', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'demo@dictate.dev', password: 'dictate-demo-2026' })
      .expect(200);
    expect(res.body.user.email).toBe('demo@dictate.dev');
    expect(res.body.user.passwordHash).toBeUndefined();
    token = res.body.accessToken;
  });

  it('returns the current user', async () => {
    const res = await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(res.body.user.name).toBe('Demo User');
  });

  it('resolves a Brevo URL when signed in', () =>
    request(app.getHttpServer())
      .get('/api/integrations/resolve?url=https://app.brevo.com/settings')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => expect(res.body.integration.id).toBe('brevo')));
});
