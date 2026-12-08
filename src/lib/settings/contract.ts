// POST /api/settings/accent. Client-safe.
import { z } from "zod";

export const accentRequestSchema = z.strictObject({ accent: z.enum(["us", "uk"]) });
export type AccentRequest = z.infer<typeof accentRequestSchema>;
export type AccentResponse = { accent: "us" | "uk" };
