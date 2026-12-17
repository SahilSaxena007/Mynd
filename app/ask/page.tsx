"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import TokenGate from "@/components/TokenGate";
import { vaultFetch } from "@/components/vault-data";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Ask, AskCitation } from "@/lib/db/types";
import { inlineRefs, linkCitations, plainAnswer } from "@/lib/ask/inline-citations";

type AskJSON = Omit<Ask, "createdAt"> & { createdAt: string };

function relativeTime(date: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - new Date(date).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (seconds < 3600) return formatter.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86400) return formatter.format(-Math.floor(seconds / 3600), "hour");
  return formatter.format(-Math.floor(seconds / 86400), "day");
}

function shorten(text: string, length = 40) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > length ? `${line.slice(0, length - 1)}…` : line;
}

// One source, as a small chip: a note opens; an unfiled capture shows its words on hover.
function SourceChip({ citation, label }: { citation: AskCitation; label?: string }) {
  const style = { display: "inline-block", fontSize: "0.8em", lineHeight: 1.4, padding: "0 8px",
    margin: "0 2px", borderRadius: 10, background: "#eeeaf8", color: "#3d2a8a", textDecoration: "none",
    verticalAlign: "baseline", whiteSpace: "nowrap" as const };
  const text = shorten(label ?? citation.ref);
  return citation.kind === "note"
    ? <Link href={`/note/${citation.id}`} style={style}>{text}</Link>
    : <span title={label} style={{ ...style, background: "#f3efe4", color: "#6b5418" }}>unfiled: {text}</span>;
}

// The answer as a short formatted note, each source chip beside the sentence it supports.
// Older answers have no inline markers; their sources are listed underneath instead.
function AnswerBody({ ask, labels }: { ask: AskJSON; labels: Record<string, string> }) {
  const byRef = new Map(ask.citations.map((citation) => [citation.ref, citation]));
  const inline = new Set(inlineRefs(ask.answer).filter((ref) => byRef.has(ref)));
  const rest = ask.citations.filter((citation) => !inline.has(citation.ref));
  return <div className="ask-answer" style={{ overflowWrap: "anywhere", margin: "8px 0 12px" }}>
    <style jsx>{`
      .ask-answer :global(p) { margin: 0.5em 0; line-height: 1.5; }
      .ask-answer :global(ul), .ask-answer :global(ol) { padding-left: 1.4em; margin: 0.5em 0; }
      .ask-answer :global(li) { margin: 0.25em 0; line-height: 1.5; }
    `}</style>
    <Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
      a: ({ href, children }) => {
        const citation = href?.startsWith("#cite-") ? byRef.get(href.slice(6)) : undefined;
        if (citation) return <SourceChip citation={citation} label={labels[citation.id]} />;
        return <>{children}</>; // the answer links nowhere but its own sources
      },
    }}>{linkCitations(ask.answer, new Set(byRef.keys()))}</Markdown>
    {rest.length > 0 && <p style={{ margin: "8px 0 0" }}>
      <small>{inline.size ? "Also from " : "From "}</small>
      {rest.map((citation) => <SourceChip key={citation.ref} citation={citation} label={labels[citation.id]} />)}
    </p>}
  </div>;
}

function AskScreen({ question, setQuestion }: { question: string; setQuestion: (value: string) => void }) {
  const [asks, setAsks] = useState<AskJSON[] | null>(null);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [sending, setSending] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [unanswered, setUnanswered] = useState(false);
  const submitting = useRef(false);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    async function load() {
      try {
        const response = await vaultFetch("/api/asks", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) {
          // Keep any question submitted while history was loading.
          setAsks((current) => [...(current ?? []), ...result.asks.filter((ask: AskJSON) =>
            !current?.some((saved) => saved.id === ask.id))].slice(0, 25));
          setLabels((current) => ({ ...result.labels, ...current }));
          setNow(Date.now());
        }
      } catch {
        if (!controller.signal.aborted) setHistoryError("Could not load history. Reload to try again.");
      }
    }
    void load();
    return () => { controller.abort(); clearInterval(timer); };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !question.trim()) return;
    submitting.current = true;
    setSending(true);
    setError("");
    setUnanswered(false);
    try {
      const response = await vaultFetch("/api/ask", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.ask.answered) {
        setAsks((current) => [result.ask, ...(current ?? [])].slice(0, 25));
        setLabels((current) => ({ ...current, ...result.labels }));
        setExpandedId(result.ask.id);
      } else {
        setUnanswered(true);
      }
      setNow(Date.now());
      setQuestion("");
    } catch {
      setError("Could not answer your question. Your question is still here; try again.");
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  return <section style={{ maxWidth: 720, margin: "0 auto" }}>
    <h1>Ask</h1>
    <form onSubmit={submit}>
      <label htmlFor="question">Ask your notes a question</label>
      <textarea id="question" value={question} onChange={(event) => setQuestion(event.target.value)}
        disabled={sending} maxLength={100_000} rows={3} required
        style={{ display: "block", width: "100%", boxSizing: "border-box", font: "inherit", margin: "12px 0" }} />
      <button disabled={sending || !question.trim()} type="submit">{sending ? "Asking…" : "Ask"}</button>
      {error && <p role="alert">{error}</p>}
      {unanswered && <div role="status">
        <p>Not in your notes.</p>
        <p>Nothing in your vault answers that.</p>
      </div>}
    </form>
    <h2>Recent questions</h2>
    {historyError && <p role="alert">{historyError}</p>}
    {asks === null ? !historyError && <p role="status">Loading…</p>
      : asks.length === 0 ? <p>No questions yet.</p> : asks.map((ask) => <article key={ask.id}
        style={{ borderTop: "1px solid #ccc", padding: "16px 0", overflowWrap: "anywhere" }}>
        <button type="button" aria-expanded={expandedId === ask.id}
          onClick={() => setExpandedId((current) => current === ask.id ? null : ask.id)}
          style={{ cursor: "pointer", display: "block", width: "100%", padding: 0,
            border: 0, background: "none", color: "inherit", font: "inherit", textAlign: "left",
            overflowWrap: "anywhere" }}>
          <strong>{ask.question}</strong>
          {expandedId !== ask.id && <span style={{ margin: "8px 0", display: "-webkit-box",
            WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" }}>{plainAnswer(ask.answer)}</span>}
          <time dateTime={ask.createdAt} style={{ display: "block", fontSize: "0.85em", color: "#666" }}>
            {relativeTime(ask.createdAt, now)}</time>
        </button>
        {expandedId === ask.id && <AnswerBody ask={ask} labels={labels} />}
      </article>)}
  </section>;
}

export default function AskPage() {
  // Keep the question above the gate so a 401/unlock cycle cannot discard it.
  const [question, setQuestion] = useState("");
  return <TokenGate><AskScreen question={question} setQuestion={setQuestion} /></TokenGate>;
}
