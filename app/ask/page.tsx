"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import TokenGate from "@/components/TokenGate";
import { vaultFetch } from "@/components/vault-data";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Ask, AskCitation } from "@/lib/db/types";
import { inlineRefs, linkCitations, plainAnswer } from "@/lib/ask/inline-citations";
import { CardSkeleton, ErrorNote, PageHead } from "@/components/ui";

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

function sourceLink(citation: AskCitation, label: string | undefined, children: ReactNode, className?: string) {
  return citation.kind === "note"
    ? <Link href={`/note/${citation.id}`} className={className}>{children}</Link>
    : <span title={label} className={className}>{children}</span>;
}

// The answer as a short formatted note: a small numbered chip beside each sentence, and the
// numbered sources once underneath. Older answers have no inline markers; their sources are
// simply listed.
function AnswerBody({ ask, labels }: { ask: AskJSON; labels: Record<string, string> }) {
  const byRef = new Map(ask.citations.map((citation) => [citation.ref, citation]));
  const ordered = [...new Set([...inlineRefs(ask.answer).filter((ref) => byRef.has(ref)),
    ...ask.citations.map((citation) => citation.ref)])].map((ref) => byRef.get(ref)!);
  const number = new Map(ordered.map((citation, index) => [citation.ref, index + 1]));
  return <div className="answer" style={{ overflowWrap: "anywhere" }}>
    <Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
      a: ({ href, children }) => {
        const citation = href?.startsWith("#cite-") ? byRef.get(href.slice(6)) : undefined;
        if (citation) return sourceLink(citation, labels[citation.id], number.get(citation.ref), "cite");
        return <>{children}</>; // the answer links nowhere but its own sources
      },
    }}>{linkCitations(ask.answer, new Set(byRef.keys()))}</Markdown>
    <ol aria-label="Sources" className="sources">
      {ordered.map((citation) => <li key={citation.ref} className="row" style={{ flexWrap: "nowrap", alignItems: "baseline", gap: 6 }}>
        <span className="cite" style={{ marginLeft: 0, verticalAlign: "baseline" }}>{number.get(citation.ref)}</span>
        {sourceLink(citation, labels[citation.id], <>
          {citation.kind === "capture" && <em>not yet filed: </em>}{shorten(labels[citation.id] ?? citation.ref, 70)}
        </>)}
      </li>)}
    </ol>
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

  return <main className="page">
    <PageHead title="Ask" lede="Ask anything you've said. Answers come only from your own notes, with where each part came from." />
    <form onSubmit={submit} className="card">
      <label htmlFor="question" className="sr-only">Ask your notes a question</label>
      <textarea id="question" className="textarea" value={question} onChange={(event) => setQuestion(event.target.value)}
        disabled={sending} maxLength={100_000} rows={3} required placeholder="What did Dan say about the launch date?"
        onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) event.currentTarget.form?.requestSubmit(); }} />
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button className="btn primary" disabled={sending || !question.trim()} type="submit">{sending ? "Looking…" : "Ask"}</button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {unanswered && <div role="status" className="notice">
        <strong style={{ display: "block" }}>Not in your notes.</strong>Nothing in your spaces answers that.
      </div>}
    </form>
    {sending && <CardSkeleton lines={3} />}
    <p className="eyebrow" style={{ padding: "8px 8px 0" }}>Recent questions</p>
    <ErrorNote>{historyError}</ErrorNote>
    {asks === null ? !historyError && <div className="stack" role="status" aria-label="Loading"><CardSkeleton lines={2} /><CardSkeleton lines={2} /></div>
      : asks.length === 0 ? <p className="card empty">No questions yet.</p> : asks.map((ask) => <article key={ask.id} className="card">
        <button type="button" aria-expanded={expandedId === ask.id}
          onClick={() => setExpandedId((current) => current === ask.id ? null : ask.id)}
          style={{ all: "unset", cursor: "pointer", display: "flex", flexDirection: "column", gap: 6, overflowWrap: "anywhere" }}>
          <strong className="card-title">{ask.question}</strong>
          {expandedId !== ask.id && <span style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden",
            color: "var(--ink-3)", fontSize: 15 }}>{plainAnswer(ask.answer)}</span>}
          <time dateTime={ask.createdAt} className="tiny">{relativeTime(ask.createdAt, now)}</time>
        </button>
        {expandedId === ask.id && <AnswerBody ask={ask} labels={labels} />}
      </article>)}
  </main>;
}

export default function AskPage() {
  // Keep the question above the gate so a 401/unlock cycle cannot discard it.
  const [question, setQuestion] = useState("");
  return <TokenGate><AskScreen question={question} setQuestion={setQuestion} /></TokenGate>;
}
