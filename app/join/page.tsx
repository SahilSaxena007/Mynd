import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Inter, Space_Grotesk } from "next/font/google";
import { Logo, Wordmark } from "./Logo";
import { CapturePhone, ReceiptPhone, TodayPhone } from "./Phones";
import WaitlistForm from "./WaitlistForm";
import styles from "./join.module.css";

// B9. Public and fully static: this file and everything it imports hold only marketing copy and
// illustrations. It must never read the vault or the database (SEC3); waitlist-check asserts that.
export const dynamic = "force-static";

const inter = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-head", display: "swap" });

const promise = "Say it once. It comes back when it matters.";
const pitch = "Mynd is the memory layer after capture. Talk an idea through and every word is filed for you, "
  + "then handed back before the call, the post or the episode that needs it.";

export const metadata: Metadata = {
  title: "Mynd: say it once, it comes back when it matters",
  description: pitch,
  openGraph: { title: promise, description: pitch, type: "website" },
};

export const viewport: Viewport = { themeColor: "#F6F5F2" };

const steps = [
  { title: "Say it once", text: "Hold to talk. Type while it listens. Your phone can go in your pocket.", phone: <CapturePhone /> },
  { title: "Every word lands somewhere", text: "See where each thing went. Nothing is added that you didn't say.", phone: <ReceiptPhone /> },
  { title: "It comes back when it matters", text: "Before the call, on the day it's due, or when you're writing about it again.", phone: <TodayPhone /> },
];

export default function JoinPage() {
  return <div className={`${styles.page} ${inter.variable} ${grotesk.variable}`}>
    <header className={styles.top}>
      <Link href="/join" className={styles.brand} aria-label="Mynd">
        <Logo size={36} />
        <Wordmark />
      </Link>
      <span className={styles.beta}>Beta</span>
    </header>

    <main>
      <section className={styles.hero} aria-labelledby="promise">
        <p className={styles.eyebrow}>For creators who turn ideas into posts, videos and episodes</p>
        <h1 id="promise" className={styles.promise}>{promise}</h1>
        <p className={styles.pitch}>{pitch}</p>
        <WaitlistForm />
        <p className={styles.fine}>Free during the beta. Android and laptop first.</p>
      </section>

      <section className={styles.phones} aria-label="How Mynd works">
        <ol className={styles.row}>
          {steps.map((step, index) => <li key={step.title} className={styles.step}>
            <figure className={styles.figure}>
              {step.phone}
              <figcaption className={styles.caption}>
                <span className={styles.stepNo} aria-hidden="true">{index + 1}</span>
                <span><strong>{step.title}</strong><span className={styles.captionText}>{step.text}</span></span>
              </figcaption>
            </figure>
          </li>)}
        </ol>
      </section>
    </main>

    <footer className={styles.footer}>
      <Wordmark small />
      <p>No tracking. Your email is used only to send your invite.</p>
    </footer>
  </div>;
}
