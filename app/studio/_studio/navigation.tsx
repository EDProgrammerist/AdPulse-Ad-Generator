import { Box, Ellipsis, History, Plus, Tag, Zap } from "lucide-react";
import Link from "next/link";
import type { Ref } from "react";
import { Badge, Button, IconButton, NavItem } from "@/components/ui/controls";
import { Barcode, Brand, Media, Panel } from "@/components/ui/presentation";
import { pricingPath } from "@/lib/auth-routes";
import type { Chat } from "@/lib/data/studio/types";
import type { StudioUsage } from "@/lib/studio/usage";
import { StudioAccountMenu } from "./account-menu";
import styles from "./studio.module.css";

export function StudioHeader({ historyOpen, toggleHistory, historyButton, usage, refreshUsage }: {
  historyOpen: boolean;
  toggleHistory: () => void;
  historyButton: Ref<HTMLButtonElement>;
  usage: StudioUsage | null;
  refreshUsage: () => void;
}) {
  return (
    <header className={styles.header}>
      <Brand name="AdPulse" />
      <nav className={styles.headerNav} aria-label="Main navigation">
        <Badge tone="outline"><Box aria-hidden /> Studio</Badge>
        <Link href={pricingPath}><Tag aria-hidden /> Pricing</Link>
      </nav>
      <div className={styles.headerDetails}>
        <div className={styles.usage} aria-label="Workspace plan and usage">
          {usage ? <>
            <Badge tone="neutral">{usage.plan}</Badge>
            <Badge tone="mint"><Zap aria-hidden />{usage.remaining} {usage.remaining === 1 ? "generation" : "generations"} left</Badge>
          </> : <Button variant="secondary" onClick={refreshUsage}>Plan unavailable · Retry</Button>}
        </div>
        <StudioAccountMenu />
      </div>
      <Button className={styles.chatsToggle} ref={historyButton} variant="ghost"
        aria-expanded={historyOpen} aria-controls="studio-history" onClick={toggleHistory}>
        <History aria-hidden /> Chats
      </Button>
    </header>
  );
}

export function ChatHistory({ chats, activeId, open, onNew, onSelect, onDelete }: {
  chats: readonly Chat[];
  activeId: string;
  open: boolean;
  onNew: () => void;
  onSelect: (id: string) => void;
  onDelete?: (chat: Chat) => void;
}) {
  return (
    <aside className={styles.history} id="studio-history" data-open={open} aria-label="Chat history">
      <Panel title="Chat history" variant="frame" className={styles.historyPanel}>
        <div className={styles.historyContent}>
          <Button className={styles.newChat} variant="ghost" shape="field" onClick={onNew}><Plus aria-hidden /> NEW CHAT</Button>
          <h3 className={styles.recent}>RECENT</h3>
          <ul className={styles.chatList}>
            {chats.map(chat => (
              <li className={styles.chatRow} key={chat.id} data-selected={chat.id === activeId}>
                <NavItem className={styles.chatItem} aria-current={chat.id === activeId ? "true" : undefined} onClick={() => onSelect(chat.id)}>
                  <span className={styles.chatImage}>{chat.photo && <Media src={chat.photo.src} alt="" kind="tile" />}</span>
                  <span className={styles.chatInfo}><strong>{chat.title}</strong><small>{chat.deletionPending ? "Deletion pending" : chat.time}</small></span>
                </NavItem>
                {onDelete && <IconButton label={`${chat.deletionPending ? "Resume deletion of" : "Delete"} ${chat.title}`}
                  className={styles.chatMenu} onClick={() => onDelete(chat)}><Ellipsis aria-hidden /></IconButton>}
              </li>
            ))}
          </ul>
        </div>
        <div className={styles.historyBarcode}><Barcode /></div>
      </Panel>
    </aside>
  );
}
