import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.string().default("3000"),
  BACKEND_URL: z.string().optional(),
  DATABASE_URL: z.string().default("file:./prisma/dev.db"),
  RESEND_API_KEY: z.string().optional(),
  ADMIN_PASSWORD: z.string().default("bmi-admin-2024"),
  APP_URL: z.string().optional(),
  FROM_EMAIL: z.string().default("BMI Drafting <noreply@example.com>"),
});

export const env = EnvSchema.parse(process.env);
