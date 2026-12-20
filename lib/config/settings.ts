import { z } from "zod";
export const settingsSchema = z
  .object({
    name: z.string().trim().min(1).max(60).default("Samson"),
    language: z.string().min(2).max(35).default("en"),
    timeZone: z
      .string()
      .refine((s) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: s });
          return true;
        } catch {
          return false;
        }
      }, "Use a valid IANA time zone")
      .default("Africa/Lagos"),
    reducedMotion: z.boolean().default(false),
    conversationMode: z.boolean().default(false),
    voiceEnabled: z.boolean().default(true),
    speed: z.number().min(0.7).max(1.5).default(1),
    volume: z.number().min(0).max(1).default(0.8),
    microphoneId: z.string().max(256).default(""),
    interruptOnMic: z.boolean().default(true),
    model: z.string().max(100).default(""),
    style: z.enum(["balanced", "concise", "detailed"]).default("balanced"),
    memoryEnabled: z.boolean().default(true),
    retentionDays: z.number().int().min(1).max(3650).default(90),
  })
  .strict();
export type Settings = z.infer<typeof settingsSchema>;
export const defaultSettings = settingsSchema.parse({});
