import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';

process.env.CREDENTIALS_SECRET ??= 'test-secret-test-secret';
process.env.DATA_DIR ??= 'data-test';

const { AppModule } = await import('./../src/app.module.js');

describe('Dictate API (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  it('GET /api/health', () => request(app.getHttpServer()).get('/api/health').expect(200).expect({ status: 'ok' }));

  it('resolves a Brevo URL', () =>
    request(app.getHttpServer())
      .get('/api/integrations/resolve?url=https://app.brevo.com/settings')
      .expect(200)
      .expect((res) => expect(res.body.integration.id).toBe('brevo')));

  it('rejects an unknown product', () => request(app.getHttpServer()).get('/api/integrations/resolve?url=example.com').expect(404));

  afterEach(async () => {
    await app.close();
  });
});
