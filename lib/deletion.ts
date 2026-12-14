import "server-only";

import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { clerkClient } from "@clerk/nextjs/server";
import { z } from "zod";
import { destroyImage, listPersonalUploads, lookupDeletionImage } from "@/lib/cloudinary/deletion";
import { activePersonalUploadUntil, beginAccountDeletion, hasLegacyPersonalWork, markImageRemoved, nextPersonalChat, pendingImages,
  prepareChatDeletion, purgePersonalAccount, purgePersonalChat, recordAccountImages, recordClerkDeletion, saveDeletionAssetId,
  type AdminTeam } from "@/lib/data/deletion";
import { accountDeletionId, readAccountDeletion } from "@/lib/data/deletion-state";
import { withClerkTimeout } from "@/lib/entitlements";

const batchSize = 4;
const pageSize = 100;
const membership = z.object({ id: z.string().min(1), role: z.string(), organization: z.object({ id: z.string().min(1), name: z.string().min(1) }),
  publicUserData: z.object({ userId: z.string().min(1) }).nullish() });
const completed = { status: "deleted" } as const;
const moreImages = { status: "pending", message: "Removing images and saved data…", continueNow: true } as const;
const moreJobs = { status: "pending", message: "Images are still processing. Resume deletion when they finish." } as const;
const moreUploads = { status: "pending", message: "A recent upload can still be completed. Resume deletion after the upload expires, within about an hour." } as const;

function isMissing(error: unknown) {
  return isClerkAPIResponseError(error) && error.status === 404;
}

async function readMemberships(request: (offset: number) => Promise<{ data: unknown; totalCount: number }>) {
  const result = new Map<string, z.infer<typeof membership>>();
  let expectedCount: number | undefined;
  for (let offset = 0; ; offset += pageSize) {
    const page = await withClerkTimeout(request(offset));
    const data = membership.array().parse(page.data);
    const total = z.int().nonnegative().parse(page.totalCount);
    expectedCount ??= total;
    for (const member of data) result.set(member.id, member);
    if (total !== expectedCount || result.size !== offset + data.length || result.size > total) {
      throw new Error("Clerk memberships changed during the admin check.");
    }
    if (result.size === total) return [...result.values()];
    if (data.length !== pageSize) throw new Error("Clerk returned an incomplete membership list.");
  }
}

async function administeredTeams(clerk: Awaited<ReturnType<typeof clerkClient>>, userId: string): Promise<AdminTeam[]> {
  const memberships = await readMemberships(offset => clerk.users.getOrganizationMembershipList({ userId, limit: pageSize, offset }));
  const teams: AdminTeam[] = [];
  for (const { organization, role } of memberships) {
    if (role !== "org:admin") continue;
    const admins = await readMemberships(offset => clerk.organizations.getOrganizationMembershipList({
      organizationId: organization.id, role: ["org:admin"], limit: pageSize, offset,
    }));
    const ids = admins.map(member => z.string().min(1).parse(member.publicUserData?.userId));
    if (!ids.includes(userId)) throw new Error("Clerk memberships changed during the admin check.");
    teams.push({ id: organization.id, name: organization.name, otherAdminIds: ids.filter(id => id !== userId) });
  }
  return teams;
}

async function clearImageBatch(target: string) {
  const images = await pendingImages(target, batchSize + 1);
  const results = await Promise.allSettled(images.slice(0, batchSize).map(async image => {
    const assetId = image.assetId ?? await lookupDeletionImage(image.publicId);
    if (assetId) {
      if (!image.assetId && !await saveDeletionAssetId(target, image.publicId, assetId)) return;
      await destroyImage(assetId);
    }
    await markImageRemoved(target, image.publicId, assetId);
  }));
  for (const result of results) if (result.status === "rejected") throw result.reason;
  return images.length <= batchSize;
}

export async function deletePersonalChat(userId: string, chatId: string, historyLimit: number | undefined) {
  const state = await prepareChatDeletion(userId, chatId, historyLimit);
  if (state === "missing") return { status: "missing" } as const;
  if (state === "generating") return moreJobs;
  if (state === "uploading") return moreUploads;
  return await clearImageBatch(chatId) && await purgePersonalChat(userId, chatId) ? completed : moreImages;
}

export async function deletePersonalAccount(userId: string) {
  const recorded = await readAccountDeletion(userId);
  if (recorded?.expiresAt) return completed;
  const clerk = await clerkClient();
  const user = await withClerkTimeout(clerk.users.getUser(userId)).catch((error: unknown) => {
    if (recorded?.databasePurgedAt && isMissing(error)) return null;
    throw error;
  });
  if (!user) {
    await recordClerkDeletion(userId);
    return completed;
  }

  const allowed = await beginAccountDeletion(userId, await administeredTeams(clerk, userId));
  if (allowed.status === "blocked") return allowed;
  if (allowed.status === "complete") return completed;
  if (!allowed.databasePurged) {
    if (await activePersonalUploadUntil(userId)) return moreUploads;
    if (await hasLegacyPersonalWork(userId)) return moreJobs;
    const chat = await nextPersonalChat(userId);
    if (chat) {
      const result = await deletePersonalChat(userId, chat.id, undefined);
      return result.status === "pending" ? result : moreImages;
    }

    const target = accountDeletionId(userId);
    if (!await clearImageBatch(target)) return moreImages;
    // Removing each first page before listing again keeps the scan stable as its results shrink.
    const page = await listPersonalUploads(userId, undefined);
    if (page.images.length) {
      await recordAccountImages(userId, page.images);
      return moreImages;
    }
    if (page.cursor) throw new Error("Cloudinary returned an incomplete upload listing.");
    if (!await purgePersonalAccount(userId)) return moreImages;
  }

  const finalCheck = await beginAccountDeletion(userId, await administeredTeams(clerk, userId).catch(async (error: unknown) => {
    if (isMissing(error)) {
      const current = await withClerkTimeout(clerk.users.getUser(userId)).catch((lookupError: unknown) => {
        if (isMissing(lookupError)) return null;
        throw lookupError;
      });
      if (!current) return [];
    }
    throw error;
  }));
  if (finalCheck.status === "blocked") return finalCheck;
  if (finalCheck.status === "ready") {
    await withClerkTimeout(clerk.users.deleteUser(userId)).catch((error: unknown) => {
      if (!isMissing(error)) throw error;
    });
    await recordClerkDeletion(userId);
  }
  return completed;
}
