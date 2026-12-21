import type { Rule } from "../types";

export const disputesRules: Rule[] = [
  {
    id: "arbitration",
    category: "Disputes",
    severity: "high",
    title: "Forced arbitration",
    patterns: [
      /\b(binding|mandatory|individual)\s+arbitration\b/i,
      /\bdisputes?\b.{0,80}\bresolved\s+(exclusively\s+)?(by|through)\s+arbitration\b/i,
      /\bagree\s+to\s+arbitrate\b/i,
    ],
    unless: /\b(not|never)\s+(be\s+)?(required|forced)\s+to\s+arbitrate\b|\bno\s+arbitration\b/i,
    plain:
      "You can't take them to a normal court. Disputes go to a private arbitrator, often chosen or paid for by the company.",
    longTerm:
      "If they overcharge you, lose your data or harm you, your options for getting compensated are much weaker, and the outcome is usually private.",
    action:
      "Look for an arbitration opt-out window (often 30 days by email or post) and use it if offered.",
    examples: {
      match: ["Any dispute shall be resolved through binding arbitration administered by JAMS."],
      noMatch: ["You will never be required to arbitrate; you may go to court where you live."],
    },
  },
  {
    id: "class-waiver",
    category: "Disputes",
    severity: "high",
    title: "Class-action waiver",
    patterns: [
      /\bclass[-\s]action\b.{0,60}\b(waive|waiver|not\s+permitted|may\s+not|will\s+not)\b/i,
      /\bwaives?\b.{0,60}\bclass\b/i,
      /\bonly\s+in\s+(your|an)\s+individual\s+capacity\b/i,
      /\bnot\s+as\s+a\s+plaintiff\s+or\s+class\s+member\b/i,
    ],
    plain: "You give up the right to join other users in a group lawsuit.",
    longTerm:
      "Small harms spread across many users (say, a hidden $2 fee) aren't worth fighting alone, so they go unchallenged.",
    action: "Usually bundled with the arbitration opt-out: opting out of one often covers both.",
    examples: {
      match: ["You waive any right to participate in a class action against the Company."],
      noMatch: ["You may join a class action if other users were harmed in the same way."],
    },
  },
  {
    id: "jury-waiver",
    category: "Disputes",
    severity: "medium",
    title: "Jury trial waiver",
    patterns: [/\bwaives?\b.{0,40}\b(right\s+to\s+a\s+)?(trial\s+by\s+)?jury\b/i],
    plain: "If it does go to court, a judge decides, not a jury.",
    longTerm:
      "Removes one of the main protections individuals have against large companies in court.",
    action:
      "Rarely negotiable for consumers; worth knowing before relying on the service for anything critical.",
    examples: {
      match: ["Each party hereby waives the right to a trial by jury."],
      noMatch: ["Nothing in these terms affects your right to a jury trial."],
    },
  },
  {
    id: "short-claim-window",
    category: "Disputes",
    severity: "medium",
    title: "Shortened time to bring a claim",
    patterns: [
      /\bwithin\s+(one|1|two|2|six|6|three|3)\s*\(?\d*\)?\s*(year|month)s?\b.{0,80}\b(claim|cause\s+of\s+action)\b/i,
      /\b(claim|cause\s+of\s+action)\b.{0,120}\b(forever\s+barred|permanently\s+barred)\b/i,
    ],
    plain:
      "You have a shorter deadline than the law normally gives you to raise a complaint or claim.",
    longTerm:
      "Problems you discover late (billing errors, data misuse) may become impossible to pursue.",
    action: "Keep records and raise issues quickly; note the deadline.",
    examples: {
      match: [
        "Any claim must be filed within one (1) year after the cause of action arises, or it is permanently barred.",
      ],
      noMatch: ["You can bring a claim within the time allowed by the law where you live."],
    },
  },
  {
    id: "foreign-law",
    category: "Disputes",
    severity: "low",
    title: "Disputes handled under another country's law or courts",
    patterns: [
      /\bgoverned\s+by\s+(and\s+construed\s+in\s+accordance\s+with\s+)?the\s+laws?\s+of\b/i,
      /\bexclusive\s+jurisdiction\s+of\s+the\s+courts?\b/i,
    ],
    unless: /\bcourts?\s+(of|in)\s+the\s+(country|place)\s+where\s+you\s+live\b/i,
    plain:
      "Any legal fight happens under the law and in the courts they chose, often far from you.",
    longTerm: "Can make enforcing your rights from where you live too expensive to be practical.",
    action:
      "Check which country or state is named. Local consumer protection law may still apply to you regardless.",
    examples: {
      match: ["These Terms are governed by the laws of the State of Delaware."],
      noMatch: ["You may bring a claim in the courts of the country where you live."],
    },
  },
];
