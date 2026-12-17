import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Append-only audit trail: chat turns, action executions (with redacted input and output),
 * verifications and connection changes. No foreign keys, so the trail outlives the rows it
 * mentions. A trigger rejects UPDATE, DELETE and TRUNCATE; dropping the table is still possible
 * for db:reset and the e2e suite.
 */
export class CreateAuditEvents1797609600001 implements MigrationInterface {
  name = 'CreateAuditEvents1797609600001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "audit_events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "occurred_at" timestamptz NOT NULL DEFAULT now(),
        "user_id" uuid,
        "type" varchar(64) NOT NULL,
        "status" varchar(16) NOT NULL CHECK ("status" IN ('success', 'error', 'blocked')),
        "conversation_id" varchar(40),
        "run_id" varchar(40),
        "action_id" varchar(128),
        "duration_ms" integer,
        "request_id" varchar(64),
        "trace_id" varchar(32),
        "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "error" text
      )
    `);
    await queryRunner.query(`CREATE INDEX "audit_events_user_occurred_idx" ON "audit_events" ("user_id", "occurred_at" DESC)`);
    await queryRunner.query(`CREATE INDEX "audit_events_conversation_idx" ON "audit_events" ("conversation_id", "occurred_at")`);
    await queryRunner.query(`CREATE INDEX "audit_events_trace_idx" ON "audit_events" ("trace_id")`);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION "audit_events_append_only"() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'audit_events is append-only (% is not allowed)', TG_OP;
      END;
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(`
      CREATE TRIGGER "audit_events_no_update_delete" BEFORE UPDATE OR DELETE ON "audit_events"
      FOR EACH ROW EXECUTE FUNCTION "audit_events_append_only"()
    `);
    await queryRunner.query(`
      CREATE TRIGGER "audit_events_no_truncate" BEFORE TRUNCATE ON "audit_events"
      FOR EACH STATEMENT EXECUTE FUNCTION "audit_events_append_only"()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_events"`);
    await queryRunner.query(`DROP FUNCTION "audit_events_append_only"()`);
  }
}
