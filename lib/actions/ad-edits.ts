import { z } from "zod";
import { maxPromptLength } from "@/lib/studio/uploads";
import { studioVariation } from "@/lib/studio/variations";

export const editActions = ["edit", "background", "remove"] as const;
const editAction = z.enum(editActions);
export type EditAction = z.infer<typeof editAction>;

export const editDetails = {
  edit: { label: "Edit", prompt: "What should change?", instruction: "Apply this edit and preserve the rest of the ad." },
  background: { label: "Background", prompt: "Describe the new background", instruction: "Replace only the background. Preserve the product, foreground, branding, and layout." },
  remove: { label: "Remove", prompt: "What should be removed?", instruction: "Remove the specified object or detail, fill the space naturally, and preserve the rest of the ad." },
} satisfies Record<EditAction, { label: string; prompt: string; instruction: string }>;

export const assetSelection = z.object({ chatId: z.uuid(), assetId: z.uuid() });
export const editSubmission = z.object({
  chatId: z.uuid(), sourceAssetId: z.uuid(), requestId: z.uuid(), action: editAction,
  prompt: z.string().trim().min(1).max(maxPromptLength),
});
export type EditSubmission = z.infer<typeof editSubmission>;

export const editStatus = z.object({
  action: editAction, sourceAssetId: z.uuid(), selectedAssetId: z.uuid().nullable(),
  attempt: studioVariation.refine(attempt => attempt.slot === 1),
});
export type EditStatus = z.infer<typeof editStatus>;

export const savedEdit = z.object({ messageId: z.uuid(), messageTime: z.string(), chatTime: z.string(), edit: editStatus });

export function isEditAction(action: string): action is EditAction {
  return editAction.safeParse(action).success;
}
