import { Crop, Download, Pencil } from "lucide-react";
import { type CSSProperties, type Ref, useState } from "react";
import { Button, ChoiceGroup } from "@/components/ui/controls";
import { Barcode, Media, MediaPlaceholder, Panel, SelectableMedia } from "@/components/ui/presentation";
import { ratioDimensions } from "@/lib/data/studio/export-image";
import { savedImagePath } from "@/lib/studio/uploads";
import { type StudioVariation, variationLabel } from "@/lib/studio/variations";
import { ratios, type Generation, type Ratio, type Variation } from "@/lib/data/studio/types";
import type { StudioVersion } from "./versions";
import styles from "./studio.module.css";

export const statusCopy = {
  queued: "Waiting to generate",
  running: "Generating your ad…",
  failed: "Couldn’t generate your ad",
};

export function VariationStrip({ variations, selectedId, label, onSelect }: {
  variations: readonly Variation[];
  selectedId?: string;
  label: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className={styles.variations} role="group" aria-label={label}>
      {variations.map(variation => (
        <SelectableMedia key={variation.id} src={variation.thumbnail ?? variation.src} label={variation.label}
          selected={variation.id === selectedId} onSelect={() => onSelect(variation.id)} />
      ))}
    </div>
  );
}

const placeholderState = { queued: "waiting", running: "loading", failed: "failed" } as const;
const variationStatus = { queued: "Waiting", running: "Generating", succeeded: "Done", failed: "Failed" } as const;

export function VariationTile({ variation, label: actionLabel, selectedId, context, onSelect, onRetry }: {
  variation: StudioVariation;
  label?: string;
  selectedId?: string;
  context: string;
  onSelect: (id: string) => void;
  onRetry: (attemptId: string) => Promise<void>;
}) {
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const { status, attemptId } = variation;
  const label = actionLabel ?? variationLabel(variation.slot);

  async function retry() {
    setRetrying(true);
    setError("");
    try {
      await onRetry(attemptId);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t retry this variation.");
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className={styles.variationTile}>
      <p className={styles.variationLabel}>{label}<span role="status" className={status === "succeeded" ? undefined : "sr-only"}
        aria-label={`${label}: ${variationStatus[status]}`}>
        {variationStatus[status]}</span></p>
      {variation.status === "succeeded"
        ? <SelectableMedia src={savedImagePath(variation.assetId, context)} label={`Preview ${label.toLowerCase()}`}
            selected={selectedId === variation.assetId} onSelect={() => onSelect(variation.assetId)} />
        : <div className={styles.variationPlaceholder} aria-hidden><MediaPlaceholder state={placeholderState[variation.status]}>
            {variationStatus[variation.status]}
          </MediaPlaceholder></div>}
      {variation.status === "failed" && <>
        <p className={styles.error}>{variation.error}</p>
        <Button type="button" variant="secondary" shape="field" aria-label={`Retry ${label.toLowerCase()}`}
          disabled={retrying} busy={retrying} onClick={retry}>Retry</Button>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </>}
    </div>
  );
}

export function Preview({ selected, versions, generationStatus, ratio, resizing, downloading,
  downloadError, selectionError, onSelect, onEdit, onResize, onRatio, onDownload, ratioPicker }: {
  selected?: Variation;
  versions: readonly StudioVersion[];
  generationStatus?: Generation["status"];
  ratio: Ratio;
  resizing: boolean;
  downloading: boolean;
  downloadError: string;
  selectionError?: string;
  onSelect: (id: string) => void;
  onEdit: () => void;
  onResize: () => void;
  onRatio: (ratio: Ratio) => void;
  onDownload: () => void;
  ratioPicker: Ref<HTMLDivElement>;
}) {
  const [width, height] = ratioDimensions[selected ? ratio : "Portrait"];
  const status = generationStatus !== "succeeded" ? generationStatus : undefined;
  return (
    <Panel title="Ad preview" variant="frame" className={styles.preview}>
      <div className={styles.previewArtwork}>
        <div className={styles.previewFrame} style={{ "--preview-ratio": `${width} / ${height}` } as CSSProperties}>
          {selected
            ? <Media src={selected.src} alt={selected.alt} kind="frame" />
            : <MediaPlaceholder state={status ? placeholderState[status] : "empty"}>
                {status ? statusCopy[status] : "Ad preview"}
              </MediaPlaceholder>}
        </div>
        <div className={styles.previewBarcode}><Barcode vertical /></div>
      </div>

      <div className={styles.previewActions}>
        <Button variant="secondary" shape="field" disabled={!selected} onClick={onEdit}><Pencil aria-hidden /> EDIT</Button>
        <Button variant="secondary" shape="field" disabled={!selected} onClick={onResize}
          aria-expanded={resizing} aria-controls={resizing ? "studio-ratios" : undefined}><Crop aria-hidden /> RESIZE</Button>
        <Button variant="action" shape="field" disabled={!selected} busy={downloading} onClick={onDownload}>
          <Download aria-hidden /> DOWNLOAD
        </Button>
      </div>

      {resizing && (
        <div id="studio-ratios" ref={ratioPicker}>
          <ChoiceGroup label="Ad aspect ratio" name="studio-ratio" options={ratios} value={ratio}
            onValueChange={value => {
              const option = ratios.find(item => item === value);
              if (option) onRatio(option);
            }} />
        </div>
      )}
      {downloadError && <p className={styles.error} role="alert">{downloadError}</p>}
      {versions.length > 0 && <section aria-labelledby="studio-versions">
        <h3 id="studio-versions" className={styles.versionHeading}>Versions</h3>
        <ul className={styles.versionList}>
          {versions.map(version => <li key={version.id} className={styles.versionTile}>
            <SelectableMedia src={version.thumbnail ?? version.src} label={version.label}
              selected={version.id === selected?.id} onSelect={() => onSelect(version.id)} />
            <span>{version.label}{version.parentLabel && <small>From {version.parentLabel}</small>}</span>
          </li>)}
        </ul>
      </section>}
      {selectionError && <p className={styles.error} role="alert">{selectionError}</p>}
    </Panel>
  );
}
