import { Crop, Pencil, Plus, RotateCcw, Send, Sparkles, UserRound, X, Zap } from "lucide-react";
import { type FormEvent, type Ref, useRef } from "react";
import { Badge, Button, Field, IconButton } from "@/components/ui/controls";
import { ActionCard, Brand, Media, Panel } from "@/components/ui/presentation";
import type { Generation, Message, ProductPhoto } from "@/lib/data/studio/types";
import { statusCopy, VariationStrip } from "./results";
import { maxPromptLength } from "./use-studio";
import styles from "./studio.module.css";

function ChatMessage({ message, selectedId, canRetry, demo, onSelect, onRetry }: {
  message: Message;
  selectedId?: string;
  canRetry: boolean;
  demo: boolean;
  onSelect: (id: string) => void;
  onRetry: (generation: Generation) => void;
}) {
  const generation = message.generation;
  const status = generation?.status;
  const count = generation?.status === "succeeded" ? generation.variations.length : 0;
  const sampleResult = count === 1 ? "Here’s a sample ad concept." : `Here are ${count} sample ad concepts.`;
  const text = message.text || (status === "succeeded"
    ? (demo ? sampleResult : "Your ad variations are ready.")
    : status ? statusCopy[status] : "");

  return (
    <li className={styles.message}>
      <span className={styles.messageAvatar} data-role={message.role} aria-hidden>
        {message.role === "user" ? <UserRound /> : <Brand />}
      </span>
      <div className={styles.messageBody}>
        <div className={styles.bubble}>
          <span className="sr-only">{message.role === "user" ? "You: " : "AdPulse: "}</span>
          <p data-error={status === "failed"}>{text}</p>
          {canRetry && generation && <Button variant="secondary" shape="field" onClick={() => onRetry(generation)}><RotateCcw aria-hidden /> Retry</Button>}
          <span className={styles.messageTime}>{message.time}</span>
        </div>
        {generation?.status === "succeeded" && <VariationStrip variations={generation.variations}
          label={`Conversation variations at ${message.time}`} selectedId={selectedId} onSelect={onSelect} />}
      </div>
    </li>
  );
}

export function Conversation({ messages, latest, selectedId, demo, prompt, photo, error, checkingPhoto,
  pending, canSubmit, resizing, promptRef, onPhoto, onRemove, onPrompt, onSubmit, onSelect, onRetry,
  onEdit, onResize, onNew }: {
  messages: readonly Message[];
  latest?: Generation;
  selectedId?: string;
  demo: boolean;
  prompt: string;
  photo?: ProductPhoto | null;
  error?: string;
  checkingPhoto?: boolean;
  pending: boolean;
  canSubmit: boolean;
  resizing: boolean;
  promptRef: Ref<HTMLTextAreaElement>;
  onPhoto: (file: File) => void;
  onRemove: () => void;
  onPrompt: (prompt: string) => void;
  onSubmit: () => void;
  onSelect: (id: string) => void;
  onRetry: (generation: Generation) => void;
  onEdit: () => void;
  onResize: () => void;
  onNew: () => void;
}) {
  const upload = useRef<HTMLInputElement>(null);
  const empty = messages.length === 0;
  const showPhoto = empty || (photo && photo !== latest?.brief.photo);
  const promptLabel = empty ? "Describe your ad" : "Describe your next edit";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <Panel title="Conversation" variant="frame" className={styles.conversation} >
      <div className={styles.generatorBadge}><Badge tone="neutral"><Zap aria-hidden /> AI PRODUCT AD GENERATOR</Badge></div>
      {!empty && (
        <ol className={styles.transcript} aria-label="Conversation messages">
          {messages.map(message => <ChatMessage key={message.id} message={message} selectedId={selectedId}
            canRetry={message.generation?.status === "failed" && latest?.id === message.generation.id}
            demo={demo} onSelect={onSelect} onRetry={onRetry} />)}
        </ol>
      )}

      <form className={styles.composer} onSubmit={submit} data-empty={empty}>
        <input ref={upload} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Product photo" hidden
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) onPhoto(file);
          }} />
        {showPhoto && (photo ? (
          <div className={styles.attachment}>
            <span className={styles.chatImage}><Media src={photo.src} alt={photo.alt} kind="tile" /></span>
            <span>{photo.name}</span>
            <IconButton label="Remove product photo" onClick={onRemove}><X aria-hidden /></IconButton>
          </div>
        ) : <ActionCard title="Upload a product photo" description="JPG, PNG or WebP up to 10 MB"
          icon="upload" onClick={() => upload.current?.click()} />)}
        {checkingPhoto && <p role="status">Checking product photo…</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}

        <Field multiline label={promptLabel} ref={promptRef} rows={1} maxLength={maxPromptLength} value={prompt}
          onChange={event => onPrompt(event.target.value)} placeholder={`${promptLabel}…`}
          icon={<IconButton label="Choose product photo" onClick={() => upload.current?.click()}><Plus aria-hidden /></IconButton>}
          trailing={<IconButton label="Send prompt" type="submit" disabled={!canSubmit}><Send aria-hidden /></IconButton>} />

        <div className={styles.composerActions}>
          <Button type="submit" variant="action" shape="field" disabled={!canSubmit} busy={pending}><Sparkles aria-hidden /> GENERATE</Button>
          {!empty && <>
            <Button variant="secondary" shape="field" disabled={!selectedId} onClick={onEdit}><Pencil aria-hidden /> EDIT</Button>
            <Button variant="secondary" shape="field" disabled={!selectedId} onClick={onResize}
              aria-expanded={resizing} aria-controls={resizing ? "studio-ratios" : undefined}><Crop aria-hidden /> RESIZE</Button>
            <Button variant="secondary" shape="field" onClick={onNew}><Plus aria-hidden /> NEW CHAT</Button>
          </>}
        </div>
        {demo && (empty || pending || latest?.status === "failed") && (
          <p className={styles.demoNote}>This demo uses sample artwork. Your photo stays in this browser tab.</p>
        )}
      </form>
    </Panel>
  );
}
