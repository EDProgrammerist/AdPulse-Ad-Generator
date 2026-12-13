import "server-only";

import { after } from "next/server";
import type { GenerationRow } from "@/lib/data/studio/generations";
import type { StudioVariation } from "@/lib/studio/variations";
import { needsGenerationRecovery, recoverGeneration, runGenerationJobs } from "./generate";

export function scheduleVariations(userId: string, variations: readonly StudioVariation[]) {
  const ids = variations.filter(variation => variation.status === "queued").map(variation => variation.attemptId);
  if (ids.length) after(async () => { await runGenerationJobs(userId, ids); });
}

export function scheduleGenerationRecovery(jobs: GenerationRow[]) {
  const recoverable = jobs.filter(needsGenerationRecovery);
  if (recoverable.length) after(async () => { await Promise.all(recoverable.map(recoverGeneration)); });
}
