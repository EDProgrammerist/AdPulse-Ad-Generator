import { ArrowRight, ImageIcon, LoaderCircle, Upload } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import type { ComponentProps, ReactNode } from "react";
import styles from "./ui.module.css";

type PanelProps = {
  caption?: string;
  id?: string;
  children: ReactNode;
  className?: string;
} & ({ variant: "frame"; title: string } | { variant?: undefined; title: ReactNode });

export function Panel({ title, caption, id, children, variant, className }: PanelProps) {
  return (
    <section className={[styles.panel, className].filter(Boolean).join(" ")} id={id} data-variant={variant} aria-label={variant === "frame" ? title : undefined}>
      {variant === "frame" && <CornerFrame />}
      <h2 className={variant === "frame" ? "sr-only" : undefined}>{title}{caption && <small> {caption}</small>}</h2>
      {children}
    </section>
  );
}

export function ActionCard({ title, description, icon, ...props }: ComponentProps<"button"> & {
  title: string;
  description: string;
  icon?: "upload";
}) {
  const Icon = icon === "upload" ? Upload : ImageIcon;
  return (
    <button type="button" {...props} className={styles.actionCard}>
      <span className={styles.imageTile}><Icon aria-hidden /></span>
      <span><strong>{title}</strong><small>{description}</small></span>
      <span className={styles.cardArrow}><ArrowRight aria-hidden /></span>
    </button>
  );
}

export function Media({ src, alt, kind, preload, className }: {
  src: StaticImageData | string;
  alt: string;
  kind: "portrait" | "thumbnail" | "avatar" | "frame" | "tile";
  preload?: boolean;
  className?: string;
}) {
  const useFrame = kind === "frame" || kind === "tile";
  return (
    <Image className={[styles.media, className].filter(Boolean).join(" ")} data-kind={kind}
      src={src} alt={alt} preload={preload} unoptimized fill={useFrame}
      sizes={useFrame ? "(max-width: 767px) 100vw, 35vw" : undefined} />
  );
}

export function SelectableMedia({ src, label, selected, onSelect }: {
  src: StaticImageData | string;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button className={styles.selectableMedia} type="button" aria-label={label} aria-pressed={selected} onClick={onSelect}>
      <Media src={src} alt="" kind="tile" />
    </button>
  );
}

export function MediaPlaceholder({ state, children }: {
  state: "loading" | "unavailable" | "empty" | "waiting" | "failed";
  children?: ReactNode;
}) {
  return (
    <div className={styles.mediaPlaceholder} role="status" data-state={state} data-custom={children !== undefined}>
      {children && (state === "loading" ? <LoaderCircle className={styles.spinner} aria-hidden /> : <ImageIcon aria-hidden />)}
      {children ?? (state === "loading" ? "Loading image…" : "Image unavailable")}
    </div>
  );
}

export function CornerFrame() {
  return <span className={styles.corners} aria-hidden><i /><i /><i /><i /></span>;
}

export function Barcode({ vertical }: { vertical?: boolean }) {
  return <span className={styles.barcode} data-vertical={vertical} aria-hidden />;
}

export function Divider() {
  return <hr className={styles.divider} />;
}

export function Brand({ name }: { name?: string }) {
  return (
    <span className={styles.brand} data-mark-only={!name} aria-hidden={!name || undefined}>
      <span className={styles.brandMark} aria-hidden><i /><i /><i /></span>
      {name}
    </span>
  );
}
