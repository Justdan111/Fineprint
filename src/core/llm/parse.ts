import type * as z from "zod/mini";
import { formatIssues } from "../messages";

/** Pulls the JSON object out of a reply that may have code fences or prose around it. */
export function extractJson(text: string): unknown {
  const t = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  const body = fenced?.[1]?.trim() ?? t;
  try {
    return JSON.parse(body);
  } catch {
    // Prose around the object: take the outermost {...}.
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(body.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new Error("the model's reply wasn't valid JSON");
  }
}

export function parseWith<S extends z.ZodMiniType>(schema: S, text: string): z.output<S> {
  const raw = extractJson(text);
  const r = schema.safeParse(raw);
  if (!r.success)
    throw new Error(`the model's reply had the wrong shape (${formatIssues(r.error.issues)})`);
  return r.data;
}
