import { Barcode, Brand, CornerFrame, Media, Panel } from "@/components/ui/presentation";
import { ActionSample, ButtonSamples, FormSample, HeaderControls, HeaderNavigation, IconSamples, NavigationSample, StateSamples, TagSamples } from "./examples";
import portrait from "./portrait.webp";
import perfume from "./perfume.webp";
import lily from "./lily.webp";
import satin from "./satin.webp";
import styles from "./gallery.module.css";

const palette = [
  { name: "Cream", code: "#FAF6ED", tone: "cream" },
  { name: "Ink", code: "#0B0F1A", tone: "ink" },
  { name: "Mint", code: "#CDEFE4", tone: "mint" },
  { name: "Teal", code: "#6ECFC0", tone: "teal" },
  { name: "Yellow", code: "#FFD45C", tone: "yellow" },
] as const;
const spacing = [8, 16, 24, 32, 48] as const;

function GalleryHeader() {
  return (
    <header className={styles.header}>
      <Brand name="AdPulse" />
      <HeaderNavigation />
      <HeaderControls />
    </header>
  );
}

function Hero() {
  return (
    <section className={styles.hero} aria-labelledby="gallery-title">
      <CornerFrame />
      <div className={styles.orbit} aria-hidden />
      <div className={styles.glow} aria-hidden />
      <div className={styles.heroCopy}>
        <h1 id="gallery-title">Design<br />System</h1>
        <p>The visual language of AdPulse</p>
      </div>
      <Media src={portrait} alt="Portrait of a woman wearing a clear visor" kind="portrait" preload />
      <nav className={styles.index} aria-label="Design system contents">
        <a href="#components">Components</a>
        <a href="#tokens">Tokens</a>
        <a href="#patterns">Patterns</a>
        <a href="#guidelines">Guidelines</a>
      </nav>
      <div className={styles.heroBarcode}><Barcode vertical /></div>
    </section>
  );
}

function Palette() {
  return (
    <Panel title="Color Palette" id="tokens">
      <ul className={styles.palette}>
        {palette.map(({ name, code, tone }) => (
          <li key={tone}>
            <span className={styles.swatch} data-tone={tone} />
            <strong>{name}</strong>
            <code>{code}</code>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Typography() {
  return (
    <Panel title="Typography">
      <div className={styles.typeGrid}>
        <span className={styles.glyph} aria-hidden>Aa</span>
        <div className={styles.typeFamilies}>
          <div><p><strong>Space Grotesk</strong> (Display)</p><small>Bold for headlines and key sections</small></div>
          <div><p>Inter (Body)</p><small>Clean, readable, and versatile for UI and content</small></div>
        </div>
        <div className={styles.typeScale}>
          <p className={styles.headline}>H1 Headline</p><small>48 / Bold</small>
          <p className={styles.subhead}>H2 Subhead</p><small>24 / Semibold</small>
          <p>Body Text</p><small>16 / Regular</small>
        </div>
      </div>
    </Panel>
  );
}

export function DesignSystem() {
  return (
    <main className={styles.gallery}>
      <GalleryHeader />
      <div className={styles.board}>
        <Hero />
        <div className={styles.foundationRow}><Palette /><Typography /></div>
        <div className={styles.componentRow} id="components">
          <Panel title="Buttons"><ButtonSamples /></Panel>
          <Panel title="Pills / Tags" id="plans"><TagSamples /></Panel>
          <Panel title="Form Elements"><FormSample /></Panel>
          <Panel title="Cards / Containers"><ActionSample /></Panel>
        </div>
        <div className={styles.patternRow} id="patterns">
          <Panel title="Image Styles">
            <div className={styles.thumbnails}>
              <Media src={perfume} kind="thumbnail" alt="Lumière perfume bottle" />
              <Media src={lily} kind="thumbnail" alt="White lily" />
              <Media src={satin} kind="thumbnail" alt="Folded ivory satin" />
            </div>
          </Panel>
          <Panel title="Navigation"><NavigationSample /></Panel>
          <Panel title="Other Elements"><IconSamples /></Panel>
          <Panel title="Spacing" caption="(8pt system)">
            <ul className={styles.spacing}>
              {spacing.map(size => <li key={size} data-space={size}><i />{size}</li>)}
            </ul>
          </Panel>
        </div>
        <Panel title="Component states" id="guidelines"><StateSamples /></Panel>
      </div>
    </main>
  );
}
