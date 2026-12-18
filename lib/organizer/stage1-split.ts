import type { Capture } from "../db/types";
import { complete } from "../model";
import { splitPrompt } from "../prompts/split";

import { completeSplit, type ModelSplitItem } from "./split-coverage";
export type { SplitItem } from "./split-coverage";
export const splitSchema = {
  type: "object", additionalProperties: false, required: ["items"],
  properties: {
    items: { type: "array", items: {
      type: "object", additionalProperties: false, required: ["topic", "quotes"],
      properties: { topic: { type: "string" }, quotes: { type: "array", items: { type: "string" } } },
    } },
  },
};

// B8: a shared link is one thing by construction: filed whole, without a model call, so its title and
// its link can never be split apart.
export function wholeCapture(capture: Capture, topic: string) {
  return { data: completeSplit(capture.body, [{ topic, quotes: [capture.body] }]),
    usage: { inputTokens: 0, outputTokens: 0, cachedTokens: 0, thinkingTokens: 0 }, model: "none" };
}

export async function splitCapture(capture: Capture) {
  if (capture.kind === "link") {
    const title = /^YouTube: (.+)$/m.exec(capture.body)?.[1] ?? "YouTube video";
    return wholeCapture(capture, title.slice(0, 120));
  }
  const result = await complete<{ items: ModelSplitItem[] }>({
    job: "split", system: splitPrompt, user: capture.body,
    schema: splitSchema, maxTokens: 8000,
  });
  return { ...result, data: completeSplit(capture.body, result.data.items) };
}
