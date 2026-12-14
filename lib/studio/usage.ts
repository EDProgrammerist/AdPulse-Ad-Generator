import { z } from "zod";
import { variationCount } from "./variations";

export const studioUsage = z.object({
  plan: z.enum(["Free", "Pro", "Team", "Team unpaid"]),
  remaining: z.int().nonnegative(),
  variationsPerRequest: variationCount,
  fullChatHistory: z.boolean(),
  hdDownloads: z.boolean(),
  generationBlocked: z.string().nullable(),
});

export type StudioUsage = z.infer<typeof studioUsage>;
