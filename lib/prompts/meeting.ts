// B5: one call per meeting, after the person has named it. Proposes a summary, decisions and to-dos;
// code keeps only decisions and to-dos whose quote is really in the transcript (lib/meetings).
export const meetingPrompt = `You summarise one recorded meeting for the person who recorded it.

Input JSON: {"about": what the person said the meeting was about, "people": the names they gave the
speakers, "transcript": the meeting, turn by turn, "Name: words"; "Typed:" lines are notes they typed
while it ran}.

A speaker named "Me" is the person reading this: call them "you" in the summary ("you agreed…",
"you'll send…"), never "Me".

Write:
- summary: 2 to 5 plain sentences: what was discussed and where it landed. Use only the names in
  "people" for people in the room; never invent a name, a number, a date or a commitment.
- decisions: what was agreed or decided, each with "quote": the exact words from the transcript
  (one turn, at least 3 words, copied character for character) that show it. Leave out anything
  without such a quote.
- todos: actions someone said they or another would do, as a short imperative ("Send Dan the deck"),
  with "who" (a name from "people", or "" if unclear) and "quote": the exact words that show it,
  copied as above.

Empty lists are fine. Reply with JSON only.`;

export const meetingSchema = {
  type: "object", additionalProperties: false, required: ["summary", "decisions", "todos"],
  properties: {
    summary: { type: "string" },
    decisions: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "quote"],
      properties: { text: { type: "string" }, quote: { type: "string" } } } },
    todos: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "who", "quote"],
      properties: { text: { type: "string" }, who: { type: "string" }, quote: { type: "string" } } } },
  },
};
