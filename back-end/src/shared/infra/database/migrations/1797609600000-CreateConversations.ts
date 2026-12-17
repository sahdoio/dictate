import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Chat conversations and their messages (previously kept in data/conversations.json). */
export class CreateConversations1797609600000 implements MigrationInterface {
  name = 'CreateConversations1797609600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "conversations" (
        "id" varchar(40) PRIMARY KEY,
        "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "conversations_user_created_idx" ON "conversations" ("user_id", "created_at" DESC)`);

    // "seq" keeps the insertion order even when two messages share the same timestamp.
    await queryRunner.query(`
      CREATE TABLE "messages" (
        "id" varchar(40) PRIMARY KEY,
        "seq" bigint GENERATED ALWAYS AS IDENTITY,
        "conversation_id" varchar(40) NOT NULL REFERENCES "conversations" ("id") ON DELETE CASCADE,
        "role" varchar(16) NOT NULL CHECK ("role" IN ('user', 'assistant')),
        "content" text NOT NULL,
        "tool_calls" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "messages_conversation_seq_idx" ON "messages" ("conversation_id", "seq")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "messages"`);
    await queryRunner.query(`DROP TABLE "conversations"`);
  }
}
