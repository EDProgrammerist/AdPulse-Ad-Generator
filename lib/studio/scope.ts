export type StudioScope = { userId: string; organizationId: string | null; historyLimit?: number };

export const studioContextHeader = "X-AdPulse-Context";

export function studioPayerId({ userId, organizationId }: StudioScope) {
  return organizationId ?? userId;
}

export function studioContextKey({ userId, organizationId }: StudioScope) {
  return `${userId}:${organizationId ?? "personal"}`;
}

export function matchesStudioContext(request: Request, scope: StudioScope) {
  const expected = request.headers.get(studioContextHeader) ?? new URL(request.url).searchParams.get("context");
  return expected === studioContextKey(scope) || (expected === null && scope.organizationId === null);
}
