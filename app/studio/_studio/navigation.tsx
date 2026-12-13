import { UserButton } from "@clerk/nextjs";
import { Bell, Box, Ellipsis, History, Plus, Tag, Zap } from "lucide-react";
import Link from "next/link";
import type { Ref } from "react";
import { Badge, Button, IconButton, NavItem } from "@/components/ui/controls";
import { Barcode, Brand, Media, Panel } from "@/components/ui/presentation";
import { pricingPath } from "@/lib/auth-routes";
import type { Chat } from "@/lib/data/studio/types";
import styles from "./studio.module.css";

export function StudioHeader({ historyOpen, toggleHistory, historyButton }: {
  historyOpen: boolean;
  toggleHistory: () => void;
  historyButton: Ref<HTMLButtonElement>;
}) {
  return (
    <header className={styles.header}>
      <Brand name="AdPulse" />
      <nav className={styles.headerNav} aria-label="Main navigation">
        <Badge tone="outline"><Box aria-hidden /> STUDIO</Badge>
        <Link href={pricingPath}><Tag aria-hidden /> PRICING</Link>
      </nav>
      <div className={styles.headerTools}>
        <Badge tone="mint"><Zap aria-hidden /><span aria-label="240 sample credits">240 CREDITS</span></Badge>
        <IconButton className={styles.accountBell} label="Notifications unavailable in the demo" disabled><Bell aria-hidden /></IconButton>
      </div>
      <Button className={styles.chatsToggle} ref={historyButton} variant="ghost"
        aria-expanded={historyOpen} aria-controls="studio-history" onClick={toggleHistory}>
        <History aria-hidden /> Chats
      </Button>
    </header>
  );
}

export function ChatHistory({ chats, activeId, open, onNew, onSelect }: {
  chats: readonly Chat[];
  activeId: string;
  open: boolean;
  onNew: () => void;
  onSelect: (id: string) => void;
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
                  <span className={styles.chatInfo}><strong>{chat.title}</strong><small>{chat.time}</small></span>
                </NavItem>
                <IconButton label={`Chat management unavailable for ${chat.title}`} className={styles.chatMenu} disabled><Ellipsis aria-hidden /></IconButton>
              </li>
            ))}
          </ul>
        </div>
        <div className={styles.historyFooter}>
          <div className={styles.historyBarcode}><Barcode /></div>
          <div className={styles.sidebarAccount}>
            <UserButton showName appearance={{ elements: { userButtonTrigger: styles.accountTrigger } }} />
          </div>
        </div>
      </Panel>
    </aside>
  );
}
