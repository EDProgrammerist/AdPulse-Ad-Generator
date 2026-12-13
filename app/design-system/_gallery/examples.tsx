"use client";

import { Bell, Box, ChevronDown, Download, Eye, EyeOff, Heart, House, LockKeyhole, LogOut, Mail, Pencil, Plus, SlidersHorizontal, Sparkles, Tag, Trash2, Upload, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Checkbox, ChoiceGroup, Field, IconButton, NavItem } from "@/components/ui/controls";
import { ActionCard, Barcode, CornerFrame, Divider, Media, MediaPlaceholder } from "@/components/ui/presentation";
import avatar from "./avatar.webp";
import styles from "./gallery.module.css";

export function HeaderNavigation() {
  return (
    <nav aria-label="Header examples" className={styles.headerNav}>
      <a href="#patterns"><Box aria-hidden />Studio</a>
      <a href="#plans" aria-current="true"><Tag aria-hidden />Pricing</a>
    </nav>
  );
}

export function HeaderControls() {
  return (
    <div className={styles.headerControls}>
      <Badge tone="neutral"><Zap aria-hidden /><span aria-label="240 sample credits">240 CREDITS</span></Badge>
      <details name="header-popover" className={styles.popover} onKeyDown={closeDetails}>
        <summary aria-label="Notifications"><Bell aria-hidden /></summary>
        <p>No notifications</p>
      </details>
      <details name="header-popover" className={styles.popover} onKeyDown={closeDetails}>
        <summary aria-label="Sample account"><Media src={avatar} alt="" kind="avatar" /><ChevronDown aria-hidden /></summary>
        <p>Sample account</p>
      </details>
    </div>
  );
}

function closeDetails(event: React.KeyboardEvent<HTMLDetailsElement>) {
  if (event.key === "Escape" && event.currentTarget.open) {
    event.currentTarget.open = false;
    event.currentTarget.querySelector("summary")?.focus();
  }
}

export function ButtonSamples() {
  const [status, setStatus] = useState("");
  return (
    <>
      <div className={styles.buttons}>
        <Button variant="primary" onClick={() => setStatus("Primary pressed")}><Sparkles aria-hidden />PRIMARY</Button>
        <Button variant="action" onClick={() => setStatus("Action pressed")}><Zap aria-hidden />ACTION</Button>
        <Button variant="secondary" onClick={() => setStatus("Secondary pressed")}>SECONDARY</Button>
        <Button variant="secondary" onClick={() => setStatus("Export pressed")}><Download aria-hidden />EXPORT</Button>
        <Button variant="ghost" onClick={() => setStatus("Ghost pressed")}>GHOST</Button>
        <Button variant="secondary" onClick={() => setStatus("Add pressed")}><Plus aria-hidden />ADD</Button>
      </div>
      <output className={styles.feedback}>{status}</output>
    </>
  );
}

export function TagSamples() {
  return (
    <div className={styles.tags}>
      <div>
        <Badge tone="mint"><Zap aria-hidden />PRO</Badge>
        <Badge tone="neutral">FREE</Badge>
        <Badge tone="outline">NEW</Badge>
      </div>
      <div>
        <Badge tone="soft"><i className={styles.dot} />AI ENHANCED</Badge>
        <Badge tone="soft"><Box aria-hidden />GENERATED</Badge>
      </div>
      <ChoiceGroup label="Aspect ratio" name="ratio" options={["1:1", "4:5", "16:9"]} initial="1:1" />
    </div>
  );
}

export function FormSample() {
  const [revealed, setRevealed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  return (
    <div className={styles.form}>
      <Field label="Email address" type="email" placeholder="Email address" autoComplete="off" icon={<Mail aria-hidden />}
        aria-invalid={invalid} aria-describedby={invalid ? "email-error" : undefined}
        onBlur={event => setInvalid(!event.currentTarget.validity.valid)}
        onChange={event => { if (invalid) setInvalid(!event.currentTarget.validity.valid); }} />
      {invalid && <p id="email-error" className={styles.error}>Enter an email address like name@example.com.</p>}
      <Field label="Sample password" type={revealed ? "text" : "password"} autoComplete="off" defaultValue="AdPulse!"
        icon={<LockKeyhole aria-hidden />}
        trailing={<IconButton label={revealed ? "Hide password" : "Show password"} aria-controls="sample-password" onClick={() => setRevealed(!revealed)}>
          {revealed ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </IconButton>} id="sample-password" />
      <Checkbox defaultChecked>Remember me</Checkbox>
    </div>
  );
}

export function ActionSample() {
  const [status, setStatus] = useState("");
  return (
    <div className={styles.cardSample}>
      <ActionCard title="Generate Ad" description="Create product ads with AI." onClick={() => setStatus("Generate Ad selected")} />
      <output className={styles.feedback}>{status}</output>
    </div>
  );
}

const navItems = [
  { label: "Home", Icon: House },
  { label: "Plan & Billing", Icon: Zap },
  { label: "Preferences", Icon: SlidersHorizontal },
  { label: "Sign Out", Icon: LogOut },
];

export function NavigationSample() {
  const [active, setActive] = useState("Home");
  return (
    <nav className={styles.navSample} aria-label="Navigation examples">
      {navItems.map(({ label, Icon }) => (
        <NavItem key={label} aria-current={active === label ? "page" : undefined} onClick={() => setActive(label)}>
          <Icon aria-hidden />{label}
        </NavItem>
      ))}
    </nav>
  );
}

const iconItems = [
  { label: "Upload", Icon: Upload },
  { label: "Download", Icon: Download },
  { label: "Edit", Icon: Pencil },
  { label: "Delete", Icon: Trash2 },
];

export function IconSamples() {
  const [favorite, setFavorite] = useState(false);
  const [status, setStatus] = useState("");
  return (
    <div className={styles.other}>
      <div className={styles.iconRow}>
        {iconItems.map(({ label, Icon }) => (
          <IconButton key={label} label={label} onClick={() => setStatus(`${label} pressed`)}><Icon aria-hidden /></IconButton>
        ))}
        <IconButton label="Favorite" aria-pressed={favorite} onClick={() => setFavorite(!favorite)}><Heart aria-hidden /></IconButton>
      </div>
      <Divider />
      <div className={styles.ornaments}><span><CornerFrame /></span><Barcode /></div>
      <output className={styles.feedback}>{status}</output>
    </div>
  );
}

export function StateSamples() {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setBusy(false), 1200);
    return () => clearTimeout(timer);
  }, [busy]);
  return (
    <div className={styles.stateSamples}>
      <div>
        <h3>Buttons</h3>
        <Button disabled variant="primary">Disabled</Button>
        <Button busy={busy} variant="action" onClick={() => setBusy(true)}>
          {busy ? "Working…" : "Try loading"}
        </Button>
        <IconButton label="Disabled download" disabled><Download aria-hidden /></IconButton>
      </div>
      <div>
        <h3>Fields</h3>
        <Field disabled label="Disabled email example" placeholder="Disabled email" icon={<Mail aria-hidden />} />
        <Field readOnly label="Invalid email example" type="email" value="name@" aria-invalid aria-describedby="state-email-error" icon={<Mail aria-hidden />} />
        <p id="state-email-error" className={styles.error}>Enter an email address like name@example.com.</p>
        <Checkbox>Unchecked</Checkbox>
        <Checkbox disabled defaultChecked>Disabled</Checkbox>
      </div>
      <div>
        <h3>Media</h3>
        <MediaPlaceholder state="loading" />
        <MediaPlaceholder state="unavailable" />
      </div>
      <div>
        <h3>Type at full size</h3>
        <p className={styles.fullHeadline}>H1 Headline</p>
        <p className={styles.fullSubhead}>H2 Subhead</p>
        <p className={styles.fullBody}>Body Text</p>
      </div>
    </div>
  );
}
