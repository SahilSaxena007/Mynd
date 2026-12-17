import type { ReactNode } from "react";
import styles from "./join.module.css";

// The phone screens from the mock-up canvas (screens 2, 3 and 1), rebuilt in HTML and CSS. They are
// illustrations with made-up sample content: nothing here reads data, and each figure is described
// by its caption, so the screens themselves are hidden from screen readers.

function Phone({ dark = false, children }: { dark?: boolean; children: ReactNode }) {
  return <div className={styles.device} aria-hidden="true">
    <div className={`${styles.screen} ${dark ? styles.screenDark : ""}`}>{children}</div>
  </div>;
}

const Check = ({ color = "#1F7A4D" }: { color?: string }) =>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.8" />
  </svg>;

const Mic = ({ color }: { color: string }) =>
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>;

export function CapturePhone() {
  return <Phone dark>
    <div className={styles.sheet}>
      <div className={styles.grabber} />
      <div className={styles.switch}>
        <span className={styles.switchOn}>Thought</span>
        <span>Meeting</span>
      </div>
      <div className={styles.listening}>
        <span className={styles.recDot} />
        <span className={styles.strong}>Listening · 0:47</span>
        <span className={styles.pocket}>Phone can go in your pocket</span>
      </div>
      <div className={styles.transcript}>
        <p>Okay, so for tomorrow I need to call the landlord about the boiler, ideally before Friday.</p>
        <p>And for the call with Dan, I want to bring up the January guest list</p>
        <p className={styles.typed}>Typed: three names, Ana, Leo and Sofia</p>
        <p className={styles.live}>and also maybe a post about how nobody presses play on a voice note twice<span className={styles.caret} /></p>
      </div>
      <div className={styles.fakeInput}>Type while it listens…</div>
      <div className={styles.actions}>
        <span className={styles.ghostButton}>Pause</span>
        <span className={styles.inkButton}>Done, file it</span>
      </div>
    </div>
  </Phone>;
}

const receiptItems = [
  { quote: "Call the landlord about the boiler before Friday", chip: "To do", note: "due Friday" },
  { quote: "For the call with Dan, bring up the January guest list", chip: "Dan · podcast", note: "shows up before Wednesday's call" },
  { quote: "Post idea: nobody presses play on a voice note twice", chip: "Post ideas", note: "joins 6 others on capture" },
];

export function ReceiptPhone() {
  return <Phone>
    <div className={styles.receipt}>
      <div className={styles.screenHead}>
        <p className={styles.filed}><Check />Filed 4 seconds ago</p>
        <p className={styles.screenTitle}>You said 3 things. Here&apos;s where each one went.</p>
      </div>
      <div className={styles.card}>
        {receiptItems.map((item) => <div key={item.chip} className={styles.receiptItem}>
          <p>&ldquo;{item.quote}&rdquo;</p>
          <p className={styles.where}><span className={styles.chip}>{item.chip}</span>{item.note}</p>
        </div>)}
      </div>
      <div className={styles.kept}>
        <p className={styles.strong}>Every word you said is kept.</p>
        <p>Nothing was added that you didn&apos;t say. Your original recording stays attached to each item.</p>
      </div>
      <div className={styles.receiptActions}>
        <span className={styles.inkButton}>Done</span>
        <span className={styles.linkish}>Something went to the wrong place</span>
      </div>
    </div>
  </Phone>;
}

export function TodayPhone() {
  return <Phone>
    <div className={styles.today}>
      <div className={styles.screenHead}>
        <p className={styles.date}>Wednesday</p>
        <p className={styles.screenTitle}>Good morning</p>
        <p className={styles.sub}>3 things need you today. Everything else is filed.</p>
      </div>
      <div className={styles.todayCards}>
        <div className={styles.card}>
          <p className={styles.kicker}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5B3FC4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></svg>
            Before your 2pm call with Dan
          </p>
          <p className={styles.cardTitle}>You said you&apos;d raise three things</p>
          <ul className={styles.list}>
            <li>The podcast guest list for January</li>
            <li>Splitting editing costs 50/50</li>
            <li>Whether he still wants the March date</li>
          </ul>
          <p className={styles.from}>From 2 voice notes · Mon and last Thursday</p>
        </div>
        <div className={styles.card}>
          <p className={styles.kickerMuted}>To do today</p>
          <p className={styles.todo}><span className={styles.box} />Book the Manchester train before Friday</p>
          <p className={styles.todo}><span className={styles.box} />Send Priya the brief you talked through</p>
        </div>
        <div className={styles.idea}>
          <p className={styles.kickerIdea}>An idea from 3 weeks ago</p>
          <p>&ldquo;A post on why voice notes die: nobody presses play again.&rdquo; You&apos;re writing about capture this week, so it&apos;s back.</p>
        </div>
      </div>
      <div className={styles.tabbar}>
        <span className={styles.tabOn}>Today</span>
        <span>Spaces</span>
        <span className={styles.micWrap}><span className={styles.mic}><Mic color="#FFFFFF" /></span></span>
        <span>Meetings</span>
        <span>Ask</span>
      </div>
    </div>
  </Phone>;
}
