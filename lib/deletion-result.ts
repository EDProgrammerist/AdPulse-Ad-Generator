import { z } from "zod";

export const deletionResult = z.discriminatedUnion("status", [
  z.object({ status: z.literal("deleted") }),
  z.object({ status: z.literal("pending"), message: z.string(), continueNow: z.boolean().optional() }),
]);

export const deletionError = z.object({ error: z.string() });
