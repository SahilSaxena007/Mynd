import { complete, withModelRun } from "../model";
import { answerProposal, createProposal, getProposal, type Attendee, type Proposal, type ProposalFields } from "../db/calendar";
import { calendarPrompt, calendarSchema } from "../prompts/calendar";
import { daysFrom, localNow, validLocal } from "./time";

export type BookingOutput = {
  title: string; date: string; time: string; duration_minutes: number;
  attendees: { name: string; email: string }[]; send_invites: "yes" | "no" | "unsaid"; question: string;
};

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
const squash = (text: string) => text.toLowerCase().replace(/\s+/g, " ");

// LLM decides, code guarantees: the model reads the request; code keeps only a real date between
// today and a year ahead, a time only if one came back whole, a person only if they were named in
// the words, an email only if it was spelled out in them, and at most one follow-up question.
export function checkBooking(output: BookingOutput, words: string, today: string, mayAsk: boolean): ProposalFields {
  const said = squash(words);
  const attendees: Attendee[] = [];
  for (const person of output.attendees.slice(0, 20)) {
    const name = person.name.trim().replace(/\s+/g, " ").slice(0, 80);
    const email = person.email.trim();
    const keptEmail = EMAIL.test(email) && said.includes(email.toLowerCase()) ? email : "";
    if (!keptEmail && (!name || !said.includes(name.toLowerCase()))) continue;
    if (attendees.some((other) => (keptEmail && other.email.toLowerCase() === keptEmail.toLowerCase())
      || (!keptEmail && other.name.toLowerCase() === name.toLowerCase()))) continue;
    attendees.push({ name: said.includes(name.toLowerCase()) ? name : "", email: keptEmail });
  }
  const start = `${output.date.trim()}T${output.time.trim()}`;
  const startLocal = validLocal(start) && daysFrom(today, output.date.trim()) >= 0 && daysFrom(today, output.date.trim()) <= 366
    ? start : null;
  const duration = Number.isInteger(output.duration_minutes) && output.duration_minutes >= 5 && output.duration_minutes <= 720
    ? output.duration_minutes : 30;
  const named = attendees.map((person) => person.name || person.email).filter(Boolean);
  const title = output.title.trim().replace(/\s+/g, " ").slice(0, 120)
    || (named.length ? `Call with ${named.join(", ")}` : "New event");
  let question: string | null = null;
  if (mayAsk) {
    question = output.question.trim().replace(/\s+/g, " ").slice(0, 200) || null;
    if (!question && !startLocal) question = "When should it be?";
  }
  return { title, startLocal, durationMinutes: duration, attendees,
    sendInvites: output.send_invites === "yes" && attendees.some((person) => person.email), question };
}

async function read(request: string, timeZone: string, previous: { question: string; answer: string } | null) {
  const now = localNow(timeZone);
  const result = await withModelRun(() => complete<BookingOutput>({
    job: "calendar", system: calendarPrompt, schema: calendarSchema, maxTokens: 800,
    user: JSON.stringify({ request, answer: previous?.answer ?? null, question: previous?.question ?? null,
      today: now, may_ask: previous === null }),
  }));
  const words = previous ? `${request}\n${previous.answer}` : request;
  return checkBooking(result.data, words, now.date, previous === null);
}

export async function proposeBooking(request: string, timeZone: string): Promise<Proposal> {
  return createProposal(request, timeZone, await read(request, timeZone, null));
}

export type AnswerResult = { ok: true; proposal: Proposal } | { ok: false; reason: "gone" | "not_asked" };

export async function answerBooking(id: string, answer: string): Promise<AnswerResult> {
  const proposal = await getProposal(id);
  if (!proposal || proposal.status !== "proposed") return { ok: false, reason: "gone" };
  if (!proposal.question || proposal.answer !== null) return { ok: false, reason: "not_asked" };
  const fields = await read(proposal.request, proposal.timeZone, { question: proposal.question, answer });
  const updated = await answerProposal(id, answer, fields);
  return updated ? { ok: true, proposal: updated } : { ok: false, reason: "gone" };
}
