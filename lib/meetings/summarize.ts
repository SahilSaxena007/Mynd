import { complete, withModelRun } from "../model";
import { getMeeting, saveMeetingSummary, type MeetingPoint } from "../db/meetings";
import { meetingPrompt, meetingSchema } from "../prompts/meeting";
import { namedTranscript, quoteWasSaid, speakerNumbers, speakerName, type Speakers } from "./transcript";

type Output = { summary: string; decisions: { text: string; quote: string }[]; todos: { text: string; who: string; quote: string }[] };

// LLM decides, code guarantees: the model proposes; code keeps a decision or to-do only if its quote
// was said, and keeps a "who" only if it is a name the person gave.
export function checkMeetingOutput(output: Output, body: string, speakers: Speakers) {
  const people = new Set(Object.values(speakers).map((name) => name.trim()).filter(Boolean));
  const unique = <T extends { text: string }>(points: T[]) =>
    points.filter((point, index) => points.findIndex((other) => other.text.trim() === point.text.trim()) === index);
  const decisions: MeetingPoint[] = unique(output.decisions
    .filter((point) => point.text.trim() && quoteWasSaid(point.quote, body))
    .map((point) => ({ text: point.text.trim().replace(/\s+/g, " "), quote: point.quote.trim() }))).slice(0, 12);
  const todos: MeetingPoint[] = unique(output.todos
    .filter((point) => point.text.trim() && quoteWasSaid(point.quote, body))
    .map((point) => ({ text: point.text.trim().replace(/\s+/g, " "), quote: point.quote.trim(),
      who: people.has(point.who.trim()) ? point.who.trim() : "" }))).slice(0, 20);
  const summary = output.summary.trim().replace(/\s+/g, " ");
  return { summary, decisions, todos };
}

export type SummarizeResult = { ok: true } | { ok: false; reason: "gone" | "not_named" | "filed" | "empty" };

export async function summarizeMeeting(id: string): Promise<SummarizeResult> {
  const meeting = await getMeeting(id);
  if (!meeting) return { ok: false, reason: "gone" };
  if (meeting.filed) return { ok: false, reason: "filed" };
  if (!meeting.named) return { ok: false, reason: "not_named" };
  const transcript = namedTranscript(meeting.body, meeting.speakers);
  if (!transcript.trim()) return { ok: false, reason: "empty" };
  const people = speakerNumbers(meeting.body).map((number) => speakerName(meeting.speakers, number));
  const result = await withModelRun(() => complete<Output>({
    job: "meeting", system: meetingPrompt, schema: meetingSchema, maxTokens: 3000,
    user: JSON.stringify({ about: meeting.title, people, transcript: transcript.slice(0, 150_000) }),
  }));
  const checked = checkMeetingOutput(result.data, meeting.body, meeting.speakers);
  if (!checked.summary) return { ok: false, reason: "empty" };
  return await saveMeetingSummary(id, checked.summary, checked.decisions, checked.todos) ? { ok: true } : { ok: false, reason: "filed" };
}
