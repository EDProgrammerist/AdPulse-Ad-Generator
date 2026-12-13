import { Crop, Download, Pencil } from "lucide-react";
import type { CSSProperties, Ref } from "react";
import { Button, ChoiceGroup } from "@/components/ui/controls";
import { Barcode, Media, MediaPlaceholder, Panel, SelectableMedia } from "@/components/ui/presentation";
import { ratioDimensions } from "@/lib/data/studio/export-image";
import { ratios, type Generation, type Ratio, type Variation } from "@/lib/data/studio/types";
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

export function Preview({ selected, variations, generation, ratio, resizing, downloading,
  downloadError, onSelect, onEdit, onResize, onRatio, onDownload, ratioPicker }: {
  selected?: Variation;
  variations?: readonly Variation[];
  generation?: Generation;
  ratio: Ratio;
  resizing: boolean;
  downloading: boolean;
  downloadError: string;
  onSelect: (id: string) => void;
  onEdit: () => void;
  onResize: () => void;
  onRatio: (ratio: Ratio) => void;
  onDownload: () => void;
  ratioPicker: Ref<HTMLDivElement>;
}) {
  const [width, height] = ratioDimensions[selected ? ratio : "Portrait"];
  const status = generation?.status !== "succeeded" ? generation?.status : undefined;
  return (
    <Panel title="Ad preview" variant="frame" className={styles.preview}>
      <div className={styles.previewArtwork}>
        <div className={styles.previewFrame} style={{ "--preview-ratio": `${width} / ${height}` } as CSSProperties}>
          {selected
            ? <Media src={selected.src} alt={selected.alt} kind="frame" preload={selected.id === "lumiere"} />
            : <MediaPlaceholder state={status ? placeholderState[status] : "empty"}>
                {status ? statusCopy[status] : "Your ad will appear here"}
              </MediaPlaceholder>}
        </div>
        <div className={styles.previewBarcode}><Barcode vertical /></div>
      </div>

      {variations && <VariationStrip variations={variations} selectedId={selected?.id}
        label="Preview variations" onSelect={onSelect} />}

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
    </Panel>
  );
}
