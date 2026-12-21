import type { Rule } from "../types";

export const powerRules: Rule[] = [
  {
    id: "unilateral-changes",
    category: "Their power",
    severity: "medium",
    title: "They can change the terms whenever they like",
    patterns: [
      /\b(modify|change|amend|update|revise)\b.{0,60}\b(these\s+)?(terms|agreement)\b.{0,80}\b(at\s+any\s+time|sole\s+discretion|without\s+(prior\s+)?notice)/i,
      /\bcontinued\s+use\b.{0,80}\b(constitutes|means|deemed)\b.{0,40}\baccept/i,
    ],
    unless: /\bat\s+least\s+\d+\s+days\s+before\b/i,
    plain:
      "What you're agreeing to today can be rewritten later, and simply continuing to use the service counts as agreeing.",
    longTerm:
      "Every other protection in this document is only as stable as their willingness not to change it.",
    action:
      "Watch the site in Fineprint so you're alerted when the terms change, and keep an eye out for 'we updated our terms' emails.",
    examples: {
      match: ["We may modify these Terms at any time in our sole discretion."],
      noMatch: [
        "We will email you at least 30 days before any change to these terms takes effect.",
      ],
    },
  },
  {
    id: "terminate-anytime",
    category: "Their power",
    severity: "medium",
    title: "Can suspend or delete your account at any time",
    patterns: [
      /\b(suspend|terminate|disable|close)\b.{0,60}\b(your\s+)?(account|access)\b.{0,80}\b(at\s+any\s+time|for\s+any\s+(or\s+no\s+)?reason|without\s+(prior\s+)?notice|sole\s+discretion)/i,
    ],
    unless: /\byou\s+(can|may)\s+(delete|close|terminate)\s+your\s+account\s+at\s+any\s+time\b/i,
    plain: "They can cut you off without warning or explanation.",
    longTerm:
      "If you rely on this account (business, files, purchases, followers), you can lose it all overnight.",
    action: "Back up anything important regularly; don't make it your only copy.",
    examples: {
      match: [
        "We may suspend or terminate your account at any time, for any reason, without notice.",
      ],
      noMatch: ["You can delete your account at any time from the settings page."],
    },
  },
  {
    id: "lose-purchases",
    category: "Their power",
    severity: "medium",
    title: "You may lose content, credits or purchases",
    patterns: [
      /\b(forfeit|lose|loss\s+of)\b.{0,60}\b(content|credits?|balance|purchases|virtual\s+(items|currency)|points)\b/i,
      /\b(licen[cs]e|right)\s+to\s+use\b.{0,60}\bnot\s+(a\s+)?(sale|ownership)\b/i,
    ],
    unless: /\b(refund|keep)\b.{0,40}\b(unused|remaining)\s+(credits?|balance)\b/i,
    plain:
      "What you 'buy' may only be a revocable licence, and balances can vanish if your account closes.",
    longTerm: "Money spent on digital goods can disappear with the account or if they shut down.",
    action: "Avoid keeping large balances or buying expensive digital items there.",
    examples: {
      match: ["On termination you forfeit any unused credits and virtual items."],
      noMatch: ["If we close your account we will refund any unused credits."],
    },
  },
  {
    id: "monitoring",
    category: "Their power",
    severity: "low",
    title: "Can read or monitor your messages and content",
    patterns: [
      /\b(monitor|review|scan|access)\b.{0,40}\b(your\s+)?(communications|messages|content|files)\b/i,
    ],
    unless: [
      /\bend[-\s]to[-\s]end\b/i,
      /\b(cannot|can'?t|do\s+not|never)\s+(read|access|monitor)\b/i,
    ],
    plain: "Your content isn't fully private from the company.",
    longTerm: "Don't treat it as a safe place for sensitive conversations or documents.",
    action: "Use end-to-end encrypted tools for anything sensitive.",
    examples: {
      match: ["We may monitor and review your messages and content for any purpose."],
      noMatch: ["Your messages use end-to-end encryption, so we cannot access your messages."],
    },
  },
  {
    id: "third-party-terms",
    category: "Their power",
    severity: "low",
    title: "Other companies' terms apply too",
    patterns: [
      /\bthird[-\s]party\b.{0,80}\b(terms|policies)\b.{0,80}\b(incorporated|apply|govern|subject\s+to)/i,
      /\bsubject\s+to\s+the\s+terms\s+of\s+third[-\s]part/i,
      /\bincorporated\s+(herein\s+)?by\s+reference\b/i,
    ],
    plain:
      "By accepting, you also agree to terms written by other companies, which you haven't been shown.",
    longTerm:
      "Those documents can change separately and may carry their own arbitration, data or payment terms.",
    action: "Open the linked third-party terms for the features you'll actually use.",
    examples: {
      match: [
        "Certain features are subject to the terms of third-party providers, which are incorporated by reference.",
      ],
      noMatch: ["These terms are the entire agreement between you and us."],
    },
  },
];
