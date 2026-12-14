import { requireStudioScope } from "@/lib/auth";
import { readStudioUsage } from "@/lib/data/studio/usage";
import { readStudioAccess } from "@/lib/entitlements";
import { studioResponse, unavailableStudioBilling } from "@/lib/studio/request";
import { studioContextHeader, studioContextKey } from "@/lib/studio/scope";

export async function GET(request: Request) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development" || request.headers.get(studioContextHeader) !== studioContextKey(scope)) {
    return studioResponse(null, 404);
  }
  const access = await readStudioAccess(scope);
  if (!access) return unavailableStudioBilling();
  return studioResponse(await readStudioUsage(access), 200);
}
