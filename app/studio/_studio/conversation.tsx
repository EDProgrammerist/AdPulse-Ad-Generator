import { Crop, Pencil, Plus, Send, Sparkles, UserRound, X, Zap } from "lucide-react";
import { type FormEvent, type Ref, useRef } from "react";
import { Badge, Button, Field, IconButton } from "@/components/ui/controls";
import { ActionCard, Brand, Media, Panel } from "@/components/ui/presentation";
import type { Message, ProductPhoto } from "@/lib/data/studio/types";
import { maxPromptLength } from "@/lib/studio/uploads";
import { statusCopy, VariationStrip, VariationTile } from "./results";
import styles from "./studio.module.css";

function ChatMessage({ message, selectedId, showPhoto, pollError, onSelect, onRetry }: {
  message: Message;
  selectedId?: string;
  showPhoto: boolean;
  pollError?: string;
  onSelect: (id: string) => void;
  onRetry: (messageId: string, attemptId: string) => Promise<void>;
}) {
  const generation = message.generation;
  const status = generation?.status;
  const count = generation?.status === "succeeded" ? generation.variations.length : 0;
  const sampleResult = count === 1 ? "Here’s a sample ad concept." : `Here are ${count} sample ad concepts.`;
  const text = message.text || (status === "succeeded"
    ? sampleResult
    : status ? statusCopy[status] : "");

  return (
    <li className={styles.message}>
      <span className={styles.messageAvatar} data-role={message.role} aria-hidden>
        {message.role === "user" ? <UserRound /> : <Brand />}
      </span>
      <div className={styles.messageBody}>
        <div className={styles.bubble}>
          <span className="sr-only">{message.role === "user" ? "You: " : "AdPulse: "}</span>
          {showPhoto && message.photo && (
            <span className={styles.chatImage}><Media src={message.photo.src} alt={message.photo.alt} kind="tile" /></span>
          )}
          <p data-error={status === "failed"}>{text}</p>
          <span className={styles.messageTime}>{message.time}</span>
        </div>
        {generation?.status === "succeeded" && <VariationStrip variations={generation.variations}
          label={`Conversation variations at ${message.time}`} selectedId={selectedId} onSelect={onSelect} />}
        {message.variations && <div className={styles.liveVariations} role="group" aria-label="Ad variations">
          {message.variations.map(variation => <VariationTile key={variation.attemptId} variation={variation}
            selectedId={selectedId} onSelect={onSelect} onRetry={id => onRetry(message.id, id)} />)}
          {pollError && <p className={styles.error} role="status">{pollError}</p>}
        </div>}
      </div>
    </li>
  );
}

export function Conversation({ messages, selectedId, prompt, photo, error, uploading, saving, pollErrors,
  canSubmit, resizing, promptRef, onPhoto, onCancelUpload, onRemove, onPrompt, onSubmit, onSelect,
  onRetry, onEdit, onResize, onNew }: {
  messages: readonly Message[];
  selectedId?: string;
  prompt: string;
  photo?: ProductPhoto | null;
  error?: string;
  uploading?: boolean;
  saving?: boolean;
  pollErrors: Readonly<Record<string, string>>;
  canSubmit: boolean;
  resizing: boolean;
  promptRef: Ref<HTMLTextAreaElement>;
  onPhoto: (file: File) => void;
  onCancelUpload: () => void;
  onRemove: () => void;
  onPrompt: (prompt: string) => void;
  onSubmit: () => void;
  onSelect: (id: string) => void;
  onRetry: (messageId: string, attemptId: string) => Promise<void>;
  onEdit: () => void;
  onResize: () => void;
  onNew: () => void;
}) {
  const upload = useRef<HTMLInputElement>(null);
  const empty = messages.length === 0;
  const promptLabel = "Describe your ad";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <Panel title="Conversation" variant="frame" className={styles.conversation} >
      <div className={styles.generatorBadge}><Badge tone="neutral"><Zap aria-hidden /> AI PRODUCT AD GENERATOR</Badge></div>
      {!empty && (
        <ol className={styles.transcript} aria-label="Conversation messages">
          {messages.map((message, index) => <ChatMessage key={message.id} message={message} selectedId={selectedId}
            showPhoto={Boolean(message.photo && message.photo.id !== photo?.id
              && message.photo.id !== messages[index - 1]?.photo?.id)} pollError={pollErrors[message.id]}
            onSelect={onSelect} onRetry={onRetry} />)}
        </ol>
      )}

      <form className={styles.composer} onSubmit={submit} data-empty={empty}>
        <input ref={upload} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Product photo" hidden disabled={saving}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) onPhoto(file);
          }} />
        {photo ? (
          <div className={styles.attachment}>
            <span className={styles.chatImage}><Media src={photo.src} alt={photo.alt} kind="tile" /></span>
            <span>{photo.name}</span>
            <IconButton label="Remove product photo" disabled={saving} onClick={onRemove}><X aria-hidden /></IconButton>
          </div>
        ) : <ActionCard title="Upload a product photo" description="JPG, PNG or WebP up to 10 MB"
          icon="upload" disabled={saving || uploading} onClick={() => upload.current?.click()} />}
        {uploading && (
          <div className={styles.attachment}>
            <span role="status">Uploading product photo…</span>
            <IconButton label="Cancel product photo upload" onClick={onCancelUpload}><X aria-hidden /></IconButton>
          </div>
        )}
        {saving && <p role="status">Verifying photo and saving chat…</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}

        <Field multiline label={promptLabel} ref={promptRef} rows={1} maxLength={maxPromptLength} value={prompt} readOnly={saving}
          onChange={event => onPrompt(event.target.value)} placeholder={`${promptLabel}…`}
          icon={<IconButton label="Choose product photo" disabled={saving} onClick={() => upload.current?.click()}><Plus aria-hidden /></IconButton>}
          trailing={<IconButton label="Send prompt" type="submit" disabled={!canSubmit}><Send aria-hidden /></IconButton>} />

        <div className={styles.composerActions}>
          <Button type="submit" variant="action" shape="field" disabled={!canSubmit} busy={saving}><Sparkles aria-hidden /> GENERATE</Button>
          {!empty && <>
            <Button variant="secondary" shape="field" disabled={!selectedId} onClick={onEdit}><Pencil aria-hidden /> EDIT</Button>
            <Button variant="secondary" shape="field" disabled={!selectedId} onClick={onResize}
              aria-expanded={resizing} aria-controls={resizing ? "studio-ratios" : undefined}><Crop aria-hidden /> RESIZE</Button>
            <Button variant="secondary" shape="field" onClick={onNew}><Plus aria-hidden /> NEW CHAT</Button>
          </>}
        </div>
      </form>
    </Panel>
  );
}
