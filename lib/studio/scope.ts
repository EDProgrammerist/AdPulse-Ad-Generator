export type StudioScope = { userId: string; organizationId: string | null };

export const studioContextHeader = "X-AdPulse-Context";

export function studioContextKey({ userId, organizationId }: StudioScope) {
  return `${userId}:${organizationId ?? "personal"}`;
}

export function matchesStudioContext(request: Request, scope: StudioScope) {
  const expected = request.headers.get(studioContextHeader) ?? new URL(request.url).searchParams.get("context");
  return expected === studioContextKey(scope) || (expected === null && scope.organizationId === null);
}
