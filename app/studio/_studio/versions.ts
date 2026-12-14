import { editDetails } from "@/lib/actions/ad-edits";
import type { Message, Ratio, Variation } from "@/lib/data/studio/types";
import { savedImagePath } from "@/lib/studio/uploads";
import { variationLabel } from "@/lib/studio/variations";

type ResultGroup = { variations: readonly Variation[]; ratio: Ratio; parentId?: string };
export type StudioVersion = Variation & { parentLabel?: string };

export function resultGroups(messages: readonly Message[], context: string): ResultGroup[] {
  return messages.flatMap((message): ResultGroup[] => {
    if (message.edit?.attempt.status === "succeeded") {
      const { action, sourceAssetId, attempt } = message.edit;
      const label = editDetails[action].label;
      return [{ variations: [{ id: attempt.assetId, label, alt: label, src: savedImagePath(attempt.assetId, context) }],
        ratio: "1:1", parentId: sourceAssetId }];
    }
    if (message.variations) {
      const available = message.variations.flatMap(variation => variation.status === "succeeded" ? [{
        id: variation.assetId, label: variationLabel(variation.slot), alt: variationLabel(variation.slot),
        src: savedImagePath(variation.assetId, context),
      }] : []);
      return available.length ? [{ variations: available, ratio: "1:1" }] : [];
    }
    return message.generation?.status === "succeeded" ? [{ variations: message.generation.variations, ratio: "Portrait" }] : [];
  });
}

export function studioVersions(groups: readonly ResultGroup[]): StudioVersion[] {
  const versions = groups.flatMap(group => group.variations.map(variation => ({ variation, parentId: group.parentId })));
  const labels = new Map(versions.map(({ variation }, index) => [variation.id, `Version ${index + 1}`]));
  return versions.map(({ variation, parentId }) => ({ ...variation, label: `${labels.get(variation.id)} · ${variation.label}`,
    parentLabel: parentId ? labels.get(parentId) : undefined }));
}
