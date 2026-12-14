import { Crop, Download, Pencil, Type } from "lucide-react";
import { type CSSProperties, type FormEvent, type Ref, useRef, useState } from "react";
import { Button, ChoiceGroup, Field } from "@/components/ui/controls";
import { Barcode, Media, MediaPlaceholder, Panel, SelectableMedia } from "@/components/ui/presentation";
import { headlineChange, maxHeadlineLength } from "@/lib/studio/preview";
import { savedImagePath } from "@/lib/studio/uploads";
import { type StudioVariation, variationLabel } from "@/lib/studio/variations";
import { ratios, type Generation, type Ratio, type Variation } from "@/lib/data/studio/types";
import type { StudioFetch } from "./requests";
import { usePreview } from "./use-preview";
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

export function Preview({ selected, versions, generationStatus, ratio, resizing,
  selectionError, onSelect, onEdit, onResize, onRatio, ratioPicker, studioFetch, canSpendGeneration, refreshUsage }: {
  selected?: Variation;
  versions: readonly StudioVersion[];
  generationStatus?: Generation["status"];
  ratio: Ratio;
  resizing: boolean;
  selectionError?: string;
  onSelect: (id: string) => void;
  onEdit: () => void;
  onResize: () => void;
  onRatio: (ratio: Ratio) => void;
  ratioPicker: Ref<HTMLDivElement>;
  studioFetch: StudioFetch;
  canSpendGeneration: boolean;
  refreshUsage: () => void;
}) {
  const preview = usePreview(selected?.id, ratio, studioFetch, refreshUsage);
  const { details, image } = preview;
  const [headline, setHeadline] = useState<string>();
  const [savingHeadline, setSavingHeadline] = useState(false);
  const [headlineError, setHeadlineError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const headlineButton = useRef<HTMLButtonElement>(null);
  const status = generationStatus !== "succeeded" ? generationStatus : undefined;
  const aspectRatio = ratio === "Portrait" ? `${details?.width ?? 429} / ${details?.height ?? 580}` : ratio.replace(":", " / ");
  const landscape = selected && ratio === "16:9" ? details?.fill : undefined;
  const landscapeFailed = landscape?.status === "failed";
  const canStartLandscape = landscape?.status === "unrequested" || landscapeFailed;
  const renderFailure = preview.detailsError || preview.renderError;
  const waitingForLandscape = landscape && landscape.status !== "available";

  function closeHeadline() {
    setHeadline(undefined);
    setHeadlineError("");
    headlineButton.current?.focus();
  }

  async function submitHeadline(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingHeadline) return;
    const change = headlineChange.safeParse({ headline });
    if (!change.success) {
      setHeadlineError(`Enter a headline of up to ${maxHeadlineLength} characters on one line.`);
      return;
    }
    setHeadlineError("");
    setSavingHeadline(true);
    try {
      await preview.save(change.data.headline);
      closeHeadline();
    } catch (error) {
      setHeadlineError(error instanceof Error ? error.message : "Couldn’t save the headline.");
    } finally {
      setSavingHeadline(false);
    }
  }

  async function download() {
    if (!image || savingHeadline || downloading) return;
    setDownloading(true);
    setDownloadError("");
    try {
      await preview.download();
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "Couldn’t download this image.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Panel title="Ad preview" variant="frame" className={styles.preview}>
      <div className={styles.previewArtwork}>
        <div className={styles.previewFrame} style={{ "--preview-ratio": aspectRatio } as CSSProperties}>
          {image && selected && <Media src={image.url} alt={details?.headline ? `${selected.alt}. ${details.headline}` : selected.alt} kind="frame" />}
          {selected && !image && <MediaPlaceholder state={landscapeFailed || renderFailure ? "failed" : canStartLandscape ? "waiting" : "loading"}>
            {landscapeFailed ? "Landscape image unavailable" : renderFailure ? "Preview unavailable" : canStartLandscape ? "16:9 preview" :
              waitingForLandscape ? "Extending image…" : "Loading preview…"}
          </MediaPlaceholder>}
          {!selected && <MediaPlaceholder state={status ? placeholderState[status] : "empty"}>
            {status ? statusCopy[status] : "Ad preview"}
          </MediaPlaceholder>}
        </div>
        <div className={styles.previewBarcode}><Barcode vertical /></div>
      </div>

      <div className={styles.previewActions}>
        <Button variant="secondary" shape="field" disabled={!selected} onClick={onEdit}><Pencil aria-hidden /> EDIT</Button>
        <Button type="button" variant="secondary" shape="field" ref={headlineButton} disabled={!details} aria-disabled={savingHeadline}
          aria-expanded={headline !== undefined} aria-controls={headline === undefined ? undefined : "studio-headline"}
          onClick={() => {
            if (savingHeadline) return;
            if (headline === undefined) setHeadline(details?.headline ?? "");
            else closeHeadline();
          }}>
          <Type aria-hidden /> HEADLINE
        </Button>
        <Button variant="secondary" shape="field" disabled={!selected} onClick={onResize}
          aria-expanded={resizing} aria-controls={resizing ? "studio-ratios" : undefined}><Crop aria-hidden /> RESIZE</Button>
        <Button variant="action" shape="field" disabled={!image || savingHeadline} busy={downloading} onClick={download}>
          <Download aria-hidden /> DOWNLOAD
        </Button>
      </div>
      {downloadError && <p className={styles.error} role="alert">{downloadError}</p>}

      {headline !== undefined && <form id="studio-headline" className={styles.previewForm} onSubmit={submitHeadline}
        onKeyDown={event => {
          if (event.key !== "Escape" || savingHeadline) return;
          event.preventDefault();
          closeHeadline();
        }}>
        <Field label="Headline" icon={<Type aria-hidden />} autoFocus value={headline} maxLength={maxHeadlineLength}
          readOnly={savingHeadline} aria-invalid={Boolean(headlineError)} aria-describedby={headlineError ? "studio-headline-error" : undefined}
          onChange={event => setHeadline(event.target.value)} />
        <div className={styles.previewActions}>
          <Button variant="secondary" shape="field" type="submit" busy={savingHeadline} disabled={savingHeadline}>Save</Button>
          <Button variant="secondary" shape="field" type="button" disabled={savingHeadline} onClick={closeHeadline}>Cancel</Button>
        </div>
        {headlineError && <p id="studio-headline-error" className={styles.error} role="alert">{headlineError}</p>}
      </form>}
      {resizing && (
        <div id="studio-ratios" ref={ratioPicker}>
          <ChoiceGroup label="Ad aspect ratio" name="studio-ratio" options={ratios} value={ratio}
            onValueChange={value => {
              const option = ratios.find(item => item === value);
              if (option) onRatio(option);
            }} />
        </div>
      )}
      {landscapeFailed && <p className={styles.error} role="alert">{landscape.error}</p>}
      {canStartLandscape && <Button variant="secondary" shape="field" type="button" busy={preview.startingFill}
        disabled={preview.startingFill || !canSpendGeneration} onClick={preview.startLandscape}>
        {landscapeFailed ? "Retry 16:9" : "Extend to 16:9"} · 1 generation
      </Button>}
      {landscape && preview.fillError && <p className={styles.error} role="alert">{preview.fillError}</p>}
      {renderFailure && <div className={styles.previewForm}>
        <p className={styles.error} role="alert">{renderFailure}</p>
        <Button variant="secondary" shape="field" type="button" onClick={preview.detailsError ? preview.reloadDetails : preview.reloadImage}>Retry preview</Button>
      </div>}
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
