import { auth, reverificationErrorResponse } from "@clerk/nextjs/server";
import { z } from "zod";
import { deletePersonalAccount } from "@/lib/deletion";
import { readStudioPayload, studioResponse } from "@/lib/studio/request";

const confirmation = z.strictObject({ confirmation: z.literal("DELETE"), userId: z.string().min(1).max(256) });

export async function POST(request: Request) {
  const { userId, has } = await auth({ treatPendingAsSignedOut: true });
  if (!userId) return studioResponse({ error: "Sign in to delete your account." }, 401);
  const input = confirmation.safeParse(await readStudioPayload(request));
  if (!input.success || input.data.userId !== userId) return studioResponse({ error: "Confirm deletion for the signed-in account." }, 400);
  if (!has({ reverification: "strict" })) return reverificationErrorResponse("strict");

  try {
    const result = await deletePersonalAccount(userId);
    if (result.status === "blocked") return studioResponse({ error: `You’re the only admin of ${result.team}. Promote another member to admin before deleting your account.` }, 409);
    return studioResponse(result, result.status === "pending" ? 202 : 200);
  } catch (error) {
    console.error("Account deletion failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t finish deleting your account. Try again to resume." }, 503);
  }
}
