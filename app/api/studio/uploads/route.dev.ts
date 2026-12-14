import { requireStudioScope } from "@/lib/auth";
import { signPhotoUpload } from "@/lib/cloudinary/assets";
import { lockStudioActor } from "@/lib/data/deletion-state";
import { readStudioPayload, studioResponse } from "@/lib/studio/request";
import { matchesStudioContext } from "@/lib/studio/scope";
import { photoFile } from "@/lib/studio/uploads";
import { db } from "@/prisma/db";

export async function POST(request: Request) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development" || !matchesStudioContext(request, scope)) return studioResponse(null, 404);

  if (!photoFile.safeParse(await readStudioPayload(request)).success) {
    return studioResponse({ error: "Choose a JPG, PNG or WebP photo up to 10 MB." }, 400);
  }
  try {
    const ticket = await db.transaction(async tx => {
      if (!await lockStudioActor(tx, scope.userId)) return null;
      const issuedAt = new Date();
      const signed = signPhotoUpload(scope, issuedAt);
      if (scope.organizationId === null) {
        const personalUploadExpiresAt = new Date(issuedAt.getTime() + 62 * 60_000);
        await tx.orm.public.User.upsert({ create: { id: scope.userId, personalUploadExpiresAt }, update: { personalUploadExpiresAt } });
      }
      return signed;
    });
    return ticket ? studioResponse(ticket, 200) : studioResponse({ error: "Account deletion is in progress." }, 409);
  } catch (error) {
    console.error("Cloudinary upload signing failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t start the photo upload. Try again." }, 502);
  }
}
