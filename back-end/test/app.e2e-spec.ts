import { rmSync } from 'node:fs';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';

await import('#config/load-env');
// The e2e suite runs against the real PostgreSQL from docker compose, in its own database.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  `postgresql://${process.env.POSTGRES_USER || 'dictate'}:${process.env.POSTGRES_PASSWORD || 'dictate'}@localhost:${process.env.POSTGRES_PORT || 5442}/dictate_test`;
process.env.CREDENTIALS_SECRET ||= 'test-secret-test-secret';
process.env.JWT_SECRET ||= 'test-jwt-secret-test-jwt-secret';
process.env.SEED_USER_EMAIL = 'demo@dictate.dev';
process.env.SEED_USER_PASSWORD = 'dictate-demo-2026';
process.env.DATA_DIR = 'data-test';
rmSync('data-test', { recursive: true, force: true });

const { AppModule } = await import('#src/app.module');
const { createDataSource } = await import('#shared/infra/database/data-source');
const { seedDefaultUser } = await import('#shared/infra/database/seeds/default-user.seed');
const { requestIdMiddleware } = await import('#shared/infra/logging/request-context');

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
    app.use(requestIdMiddleware); // as in main.ts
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

  describe('conversations and audit trail (PostgreSQL)', () => {
    let conversationId: string;
    const auth = () => ({ Authorization: `Bearer ${token}` });

    it('creates a conversation', async () => {
      const res = await request(app.getHttpServer()).post('/api/chat/conversations').set(auth()).expect(201);
      conversationId = res.body.id;
      expect(conversationId).toMatch(/^conv_/);
    });

    it('stores a turn without a connection (no LLM call) and reads it back in order', async () => {
      const sent = await request(app.getHttpServer())
        .post(`/api/chat/conversations/${conversationId}/messages`)
        .set(auth())
        .send({ message: 'Create a contact for eduardo@example.com' })
        .expect(200);
      expect(sent.body.message.role).toBe('assistant');
      expect(sent.body.message.id).toMatch(/^msg_/);

      const res = await request(app.getHttpServer()).get(`/api/chat/conversations/${conversationId}`).set(auth()).expect(200);
      expect(res.body.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant']);
      expect(res.body.messages[0].content).toBe('Create a contact for eduardo@example.com');
    });

    it('lists the conversation in the history, titled by its first message', async () => {
      const empty = await request(app.getHttpServer()).post('/api/chat/conversations').set(auth()).expect(201);
      const res = await request(app.getHttpServer()).get('/api/chat/conversations').set(auth()).expect(200);
      const ids = res.body.map((c: { id: string }) => c.id);
      expect(res.body[0]).toMatchObject({ id: conversationId, title: 'Create a contact for eduardo@example.com' });
      expect(ids).not.toContain(empty.body.id);
    });

    it('streams a turn as NDJSON that ends with the stored message', async () => {
      const created = await request(app.getHttpServer()).post('/api/chat/conversations').set(auth()).expect(201);
      const res = await request(app.getHttpServer())
        .post(`/api/chat/conversations/${created.body.id}/messages/stream`)
        .set(auth())
        .send({ message: 'List my lists' })
        .expect(200);
      const events = res.text.trim().split('\n').map((line) => JSON.parse(line) as { type: string; message?: { role: string; id: string } });
      expect(events.at(-1)).toMatchObject({ type: 'message', message: { role: 'assistant' } });
      expect(events.at(-1)?.message?.id).toMatch(/^msg_/);
    });

    it('rejects an empty streamed message before streaming', () =>
      request(app.getHttpServer())
        .post(`/api/chat/conversations/${conversationId}/messages/stream`)
        .set(auth())
        .send({ message: '  ' })
        .expect(400));

    it('returns 404 for an unknown conversation', () =>
      request(app.getHttpServer()).get('/api/chat/conversations/conv_missing').set(auth()).expect(404));

    it('records the turn in the audit trail', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/audit/events?conversationId=${conversationId}`)
        .set(auth())
        .expect(200);
      const types = res.body.events.map((e: { type: string; status: string }) => `${e.type}:${e.status}`).sort();
      expect(types).toEqual(['chat.message:success', 'chat.message:success', 'chat.turn:blocked']);
      const turn = res.body.events.find((e: { type: string }) => e.type === 'chat.turn');
      expect(turn.payload.reason).toBe('not_connected');
      expect(turn.requestId).toBeTruthy();
    });

    it('rejects UPDATE, DELETE and TRUNCATE on audit_events', async () => {
      const ds = createDataSource();
      await ds.initialize();
      try {
        await expect(ds.query(`UPDATE audit_events SET status = 'success'`)).rejects.toThrow(/append-only/);
        await expect(ds.query(`DELETE FROM audit_events`)).rejects.toThrow(/append-only/);
        await expect(ds.query(`TRUNCATE audit_events`)).rejects.toThrow(/append-only/);
      } finally {
        await ds.destroy();
      }
    });
  });
});
