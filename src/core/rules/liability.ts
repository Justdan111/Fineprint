import type { Rule } from "../types";

export const liabilityRules: Rule[] = [
  {
    id: "liability-cap",
    category: "Liability",
    severity: "medium",
    title: "They limit what they owe you if things go wrong",
    patterns: [
      /\b(total|aggregate|maximum)\s+liability\b.{0,120}\b(exceed|limited\s+to|greater\s+of|lesser\s+of)\b/i,
      /\bin\s+no\s+event\b.{0,80}\bliable\b/i,
      /\bnot\s+(be\s+)?liable\s+for\s+any\s+(indirect|incidental|consequential|special)/i,
    ],
    plain:
      "Even if they mess up badly, the most you can recover is tiny: often what you paid in the last few months, or a small fixed amount.",
    longTerm: "Data breaches, lost files or service failures cost you, not them.",
    action: "Don't rely on them as your only store of anything valuable.",
    examples: {
      match: ["In no event shall the Company be liable for any indirect or consequential damages."],
      noMatch: ["We are responsible for foreseeable losses caused by our breaking these terms."],
    },
  },
  {
    id: "as-is",
    category: "Liability",
    severity: "low",
    title: "Service provided 'as is'",
    // "as is" is also ordinary English ("leave it as is"), so each pattern needs warranty context.
    patterns: [
      /\b(provided|offered|available|supplied)\b.{0,20}["“']?as\s+is\b/i,
      /["“']?\bas\s+is["”']?.{0,40}\b(warrant(y|ies)?|as\s+available|basis)\b/i,
      /\bdisclaim\b.{0,40}\b(all\s+)?warrant/i,
    ],
    plain: "They make no promise that it works, is secure, or is fit for your purpose.",
    longTerm: "Common in almost every service; it mostly matters if you depend on it for business.",
    action: "Standard clause; just factor it into how much you rely on it.",
    examples: {
      match: ['The Service is provided "as is" and "as available" without warranty of any kind.'],
      noMatch: ["You can leave your profile picture as is if you like it."],
    },
  },
  {
    id: "indemnify",
    category: "Liability",
    severity: "high",
    title: "You must cover their legal costs",
    patterns: [
      /\byou\s+(agree\s+to\s+|shall\s+|will\s+)?(indemnify|defend\s+and\s+indemnify|hold\s+(us\s+)?harmless)\b/i,
      /\bindemnify\b.{0,40}\b(us|the\s+company)\b/i,
    ],
    unless: /\bwe\s+(will|shall|agree\s+to)\s+indemnify\s+you\b/i,
    plain:
      "If someone sues them because of something you did on the service, you pay their legal bills.",
    longTerm: "Rare in practice for ordinary users, but the exposure is open-ended.",
    action: "Be careful what you post or upload, especially other people's copyrighted content.",
    examples: {
      match: ["You agree to indemnify, defend and hold harmless the Company from any claim."],
      noMatch: ["We will indemnify you against claims that our software infringes a patent."],
    },
  },
];
