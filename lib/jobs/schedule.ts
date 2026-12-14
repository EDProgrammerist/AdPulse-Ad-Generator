import "server-only";

import { after } from "next/server";
import type { GenerationRow } from "@/lib/data/studio/generations";
import { needsGenerationRecovery, recoverGeneration, runGenerationJobs } from "./generate";

export function scheduleQueuedGenerations(jobs: readonly GenerationRow[]) {
  const queued = jobs.filter(job => job.status === "queued");
  if (queued.length) after(async () => { await Promise.all(queued.map(job => runGenerationJobs(job.userId, [job.id]))); });
}

export function scheduleGenerationRecovery(jobs: GenerationRow[]) {
  const recoverable = jobs.filter(needsGenerationRecovery);
  if (recoverable.length) after(async () => { await Promise.all(recoverable.map(recoverGeneration)); });
}
