import "server-only";

import { auth } from "@clerk/nextjs/server";
import { monthlyGenerationLimits } from "./plans";

export async function generationLimit() {
  const { has } = await auth();
  return has({ plan: "user:pro" }) ? monthlyGenerationLimits.pro : monthlyGenerationLimits.free;
}
