import { z } from "zod";

const schema = z.object({
  GEMINI_API_KEY: z.string().trim().default(""),
  GEMINI_MATCH_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(12000),
  GEMINI_MATCH_MODEL: z.string().regex(/^[a-zA-Z0-9._-]+$/).default("gemini-3.1-flash-lite"),
  GEMINI_MODERATION_MODEL: z.string().regex(/^[a-zA-Z0-9._-]+$/).default("gemini-3.1-flash-lite"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_ORIGIN: z.string().refine(value => {
    try {
      return /^https?:\/\//.test(value) && new URL(value).origin === value;
    } catch {
      return false;
    }
  }).default("http://localhost:3000"),
  MONGODB_URI: z.string().trim().regex(/^(?:mongodb(?:\+srv)?:\/\/.+)?$/).default(""),
  REDIS_URL: z.string().trim().regex(/^(?:rediss?:\/\/.+)?$/).default(""),
  VAPID_SUBJECT: z.string().trim().regex(/^(?:mailto:[^\s]+|https:\/\/[^\s]+)?$/).default(""),
  VAPID_PUBLIC_KEY: z.string().trim().default(""),
  VAPID_PRIVATE_KEY: z.string().trim().default(""),
  SIMULATOR_ENABLED: z.enum(["true", "false"]).default("true").transform(v => v === "true"),
  BALL_INTERVAL_MS: z.coerce.number().int().min(1000).max(2500).default(2500),
  OVERS_PER_INNINGS: z.coerce.number().int().min(1).max(20).default(20),
  JWT_SECRET: z.string().default(""),
  JWT_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(3600),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  ADMIN_BOOTSTRAP_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  ADMIN_BOOTSTRAP_EMAIL: z.string().trim().toLowerCase().default(""),
  ADMIN_BOOTSTRAP_TOKEN: z.string().default("")
});

export function readEnv(input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new Error("Invalid settings in " + result.error.issues.map(i => i.path.join(".")).join(", "));
  }
  const env = result.data;
  if (env.NODE_ENV === "production" && !env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required in production");
  }
  if (env.MONGODB_URI && env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }
  const push = [env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY];
  if (push.some(Boolean) && (!push.every(Boolean) || !/^B[A-Za-z0-9_-]{86}$/.test(env.VAPID_PUBLIC_KEY) ||
    !/^[A-Za-z0-9_-]{43}$/.test(env.VAPID_PRIVATE_KEY))) {
    throw new Error("Set a valid VAPID subject and key pair together");
  }
  if (env.ADMIN_BOOTSTRAP_ENABLED && (
    !env.MONGODB_URI || !z.email().safeParse(env.ADMIN_BOOTSTRAP_EMAIL).success ||
    env.ADMIN_BOOTSTRAP_TOKEN.length < 32 ||
    env.ADMIN_BOOTSTRAP_TOKEN === env.JWT_SECRET
  )) {
    throw new Error("Admin bootstrap requires a database, valid email and separate random token (32+ characters)");
  }
  return env;
}
