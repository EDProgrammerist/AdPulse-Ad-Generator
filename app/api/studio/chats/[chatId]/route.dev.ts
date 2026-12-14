import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { deletePersonalChat } from "@/lib/deletion";
import { readStudioAccess } from "@/lib/entitlements";
import { studioResponse } from "@/lib/studio/request";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function DELETE(request: Request, { params }: { params: Promise<{ chatId: string }> }) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development" || scope.organizationId !== null || !matchesStudioContext(request, scope)) {
    return studioResponse(null, 404);
  }
  const chatId = z.uuid().safeParse((await params).chatId);
  if (!chatId.success) return studioResponse(null, 404);

  try {
    const access = await readStudioAccess(scope);
    if (!access) return studioResponse({ error: "Couldn’t check chat access. Try again." }, 503);
    const result = await deletePersonalChat(scope.userId, chatId.data, access.scope.historyLimit);
    if (result.status === "missing") return studioResponse(null, 404);
    return studioResponse(result, result.status === "pending" ? 202 : 200);
  } catch (error) {
    console.error("Chat deletion failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t finish deleting the chat. Try again to resume." }, 503);
  }
}
