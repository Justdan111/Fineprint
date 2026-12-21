// Zod schemas for model output (spec §4.4). Lenient where models commonly wobble
// (missing optional fields, unknown categories), strict where it matters (shape, severity).
import * as z from "zod/mini";
import type { Assert, Equals } from "../schemas";
import { CATEGORIES, SEVERITIES } from "../schemas";
import type { AiFlagRaw, DiffReviewResponse, MapResponse, ReduceResponse } from "../types";

const str = (max: number) =>
  z.pipe(
    z.string(),
    z.transform((s) => s.trim().slice(0, max)),
  );
const optStr = (max: number) => z.optional(str(max));

/** Unknown categories become "Other" rather than failing the whole chunk. */
const Category = z.catch(z.enum(CATEGORIES), "Other");
const Severity = z.pipe(
  z.pipe(
    z.string(),
    z.transform((s) => s.trim().toLowerCase()),
  ),
  z.enum(SEVERITIES),
);

export const AiFlagRawSchema = z.object({
  title: str(140),
  category: Category,
  severity: Severity,
  quote: str(600),
  plain: str(600),
  longTerm: optStr(600),
  action: optStr(600),
  common: z.optional(z.boolean()),
});

export const MapResponseSchema = z.object({
  flags: z.array(AiFlagRawSchema),
  good: z._default(z.array(str(300)), []),
});

export const ReduceResponseSchema = z.object({
  score: z.pipe(
    z.number(),
    z.transform((n) => Math.max(0, Math.min(100, Math.round(n)))),
  ),
  verdict: Severity,
  summary: str(800),
  optOuts: z._default(z.array(str(300)), []),
});

export const DiffReviewResponseSchema = z.object({
  direction: z.enum(["worse", "better", "neutral"]),
  summary: str(600),
  notableChanges: z._default(z.array(str(300)), []),
});

export type _Checks = [
  Assert<Equals<z.output<typeof AiFlagRawSchema>, AiFlagRaw>>,
  Assert<Equals<z.output<typeof MapResponseSchema>, MapResponse>>,
  Assert<Equals<z.output<typeof ReduceResponseSchema>, ReduceResponse>>,
  Assert<Equals<z.output<typeof DiffReviewResponseSchema>, DiffReviewResponse>>,
];
