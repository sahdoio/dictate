import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().default(4001),
  FRONTEND_ORIGIN: z.string().default('http://localhost:3000'),
  DATA_DIR: z.string().default('data'),
  /** Where verification evidence is written (repo-level evidence/ folder by default). */
  EVIDENCE_DIR: z.string().default('../evidence'),
  CREDENTIALS_SECRET: z.string().min(16, 'CREDENTIALS_SECRET must have at least 16 characters'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must have at least 16 characters'),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(12 * 60 * 60),
  DATABASE_URL: z.string().url('DATABASE_URL must be a postgresql:// URL'),
  SEED_USER_EMAIL: z.string().email().default('demo@dictate.dev'),
  SEED_USER_PASSWORD: z.string().min(8).default('dictate-demo-2026'),
  SEED_USER_NAME: z.string().default('Demo User'),

  LLM_PROVIDER: z.enum(['openai']).default('openai'),
  LLM_MODEL: z.string().default('gpt-4.1-mini'),
  OPENAI_API_KEY: z.string().optional(),

  AGENT_MAX_TOOL_CALLS: z.coerce.number().int().positive().default(8),
  AGENT_MAX_HISTORY: z.coerce.number().int().positive().default(20),
  AGENT_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  AGENT_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(1_500),
  AGENT_MAX_MESSAGE_LENGTH: z.coerce.number().int().positive().default(4_000),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Invalid environment configuration: ${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}
