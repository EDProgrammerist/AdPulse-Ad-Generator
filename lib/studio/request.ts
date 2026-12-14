import "server-only";

export async function readStudioPayload(request: Request): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "")) return null;
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function studioResponse(data: unknown, status: number) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function unavailableStudioBilling() {
  return studioResponse({ error: "Couldn’t check your plan. Try again." }, 503);
}

export function studioGenerationLimit(generationBlocked: string | null) {
  return generationBlocked
    ? studioResponse({ error: generationBlocked }, 403)
    : studioResponse({ error: "You don’t have enough generations left this month." }, 429);
}
