import { z } from "zod";
import { studioAttempt } from "@/lib/data/studio/generations";
import { runGenerationJobs } from "@/lib/jobs/generate";
import { db } from "@/prisma/db";

async function sweep() {
  const userId = z.string().regex(/^user_[a-zA-Z0-9]+$/).parse(process.argv[2]);
  const jobs = await db.orm.public.Generation.where({ userId })
    .where(job => job.status.in(["queued", "running"]))
    .where(job => job.action.in(["generate", "edit", "background", "remove", "fill"]))
    .orderBy(job => job.createdAt.asc()).limit(25).all();
  const ids = jobs.filter(studioAttempt).map(job => job.id);
  await runGenerationJobs(userId, ids);
  console.log(`Processed ${ids.length} active generation jobs.`);
}

void sweep().finally(() => db.close()).catch((error: unknown) => {
  console.error("Could not sweep generation jobs.", { errorType: error instanceof Error ? error.name : "unknown" });
  process.exitCode = 1;
});
