import type { Rule } from "../types";

export const contentRules: Rule[] = [
  {
    id: "content-license",
    category: "Your content",
    severity: "high",
    title: "Broad licence to everything you post",
    patterns: [
      /\b(perpetual|irrevocable)\b.{0,80}\blicen[cs]e\b/i,
      /\bworldwide\b.{0,40}\broyalty[-\s]free\b.{0,80}\blicen[cs]e\b/i,
      /\blicen[cs]e\b.{0,80}\b(sublicensable|transferable)\b.{0,80}\b(use|reproduce|modify|distribute)\b/i,
    ],
    unless: /\bends?\s+when\s+you\s+delete\b|\bnon[-\s]exclusive,\s+revocable\b/i,
    plain:
      "You keep 'ownership', but they can use, copy, modify and share your content, often forever and for free.",
    longTerm:
      "Your photos, writing or designs could appear in their ads or products, even after you leave.",
    action:
      "Don't upload work you plan to sell or keep exclusive. Check whether the licence ends when you delete content.",
    examples: {
      match: [
        "You grant us a worldwide, royalty-free, perpetual, irrevocable licence to use your content.",
      ],
      noMatch: ["You own everything you write, and we claim no licence beyond showing it to you."],
    },
  },
  {
    id: "moral-rights",
    category: "Your content",
    severity: "medium",
    title: "You waive moral rights (credit and integrity)",
    patterns: [/\bwaives?\b.{0,60}\bmoral\s+rights\b/i],
    plain: "They can use your work without crediting you and can alter it.",
    longTerm: "Matters a lot if you're a creator building a portfolio or reputation.",
    action: "Keep originals elsewhere and watermark creative work.",
    examples: {
      match: ["To the extent permitted by law, you waive any moral rights in your content."],
      noMatch: ["We will always credit you as the author of your work."],
    },
  },
  {
    id: "feedback-ip",
    category: "Your content",
    severity: "low",
    title: "Your ideas and feedback become theirs",
    patterns: [
      /\b(feedback|suggestions|ideas)\b.{0,100}\b(without\s+(any\s+)?(obligation|compensation)|we\s+own|assign)/i,
    ],
    plain: "Any suggestions you send can be used commercially without paying or crediting you.",
    longTerm: "Matters if you share product ideas, code or designs with them.",
    action: "Keep valuable ideas to yourself unless you're fine giving them away.",
    examples: {
      match: [
        "Any feedback or suggestions you send may be used by us without any obligation to you.",
      ],
      noMatch: ["We welcome your feedback and read every message."],
    },
  },
];
