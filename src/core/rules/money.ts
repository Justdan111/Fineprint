import type { Rule } from "../types";

const FREE_OF_CHARGE =
  /\b(free\s+of\s+charge|at\s+no\s+(extra\s+)?(cost|charge)|without\s+charge)\b/i;

export const moneyRules: Rule[] = [
  {
    id: "auto-renew",
    category: "Money",
    severity: "high",
    title: "Automatic renewal and recurring charges",
    remindable: true,
    patterns: [
      /\bauto(matic(ally)?)?[-\s]?renew/i,
      /\brenew\s+automatically\b/i,
      /\b(recurring|continuous)\s+(billing|charges?|payments?|subscription|basis)\b/i,
      /\buntil\s+(you\s+)?cancel\b/i,
    ],
    unless: /\b(does|will)\s+not\s+(auto(matically)?[-\s]?)?renew\b/i,
    plain: "You'll keep being charged every period until you actively cancel.",
    longTerm: "Forgotten subscriptions quietly drain money for months or years.",
    action: "Set a reminder before the renewal date and check how to cancel before you sign up.",
    examples: {
      match: ["Your subscription will automatically renew each month."],
      noMatch: ["Your plan does not renew automatically; we'll ask before charging you again."],
    },
  },
  {
    id: "free-trial",
    category: "Money",
    severity: "medium",
    title: "Free trial turns into a paid plan",
    remindable: true,
    patterns: [
      /\b(free\s+trial|trial\s+period)\b.{0,140}\b(charge[sd]?|billed|convert(s|ed)?|paid\s+subscription)\b/i,
    ],
    unless: /\bwon'?t\s+be\s+charged\s+unless\s+you\s+(choose|upgrade)|\bno\s+card\s+required\b/i,
    plain: "When the trial ends you're charged automatically unless you cancel in time.",
    longTerm: "One of the most common ways people end up paying for things they don't use.",
    action: "Cancel a day or two before the trial ends if you're unsure.",
    examples: {
      match: ["Your free trial lasts 7 days, after which it converts to a paid subscription."],
      noMatch: [
        "The free trial needs no card, and you won't be charged unless you choose to upgrade.",
      ],
    },
  },
  {
    id: "no-refunds",
    category: "Money",
    severity: "medium",
    title: "No refunds",
    patterns: [
      /\b(non[-\s]?refundable|no\s+refunds?|all\s+(sales|fees|payments)\s+are\s+final)\b/i,
      /\bnot\s+(be\s+)?(entitled\s+to|eligible\s+for)\s+(a\s+)?refund\b/i,
    ],
    plain: "Once you've paid, you generally can't get your money back, even if you stop using it.",
    longTerm:
      "Annual plans or upfront payments become sunk costs if the service changes or disappoints.",
    action:
      "Prefer monthly billing until you're sure. Your local consumer law may still give you rights.",
    examples: {
      match: ["All fees are non-refundable, including for partially used periods."],
      noMatch: ["Email us within 30 days of a payment for a full refund."],
    },
  },
  {
    id: "price-change",
    category: "Money",
    severity: "medium",
    title: "Can change prices or fees",
    remindable: true,
    patterns: [
      /\b(change|modify|increase|adjust)\b.{0,40}\b(prices?|fees?|pricing|charges)\b.{0,80}\b(at\s+any\s+time|without\s+(prior\s+)?notice|from\s+time\s+to\s+time|sole\s+discretion)/i,
    ],
    unless: /\bat\s+least\s+\d+\s+days'?\s+notice\b/i,
    plain: "They can raise what you pay, sometimes with little or no notice.",
    longTerm: "A cheap plan today can become expensive once you're locked in or dependent.",
    action: "Watch for price-change emails and know how to cancel.",
    examples: {
      match: ["We may change our prices and fees at any time without prior notice."],
      noMatch: ["We will give you at least 60 days' notice before we change prices."],
    },
  },
  {
    id: "cancellation-fee",
    category: "Money",
    severity: "medium",
    title: "Cancellation or early-termination fees",
    patterns: [
      /\b(early\s+termination|cancellation)\s+(fee|charge|penalty)\b/i,
      /\bremaining\s+(balance|payments?|term)\b.{0,60}\b(due|payable|charged)\b/i,
    ],
    unless: /\bno\s+(cancellation|early\s+termination)\s+(fee|charge)s?\b/i,
    plain: "Leaving early can cost you a fee or the rest of the contract.",
    longTerm: "You can get stuck paying for a service you no longer want.",
    action: "Check the minimum term and exit costs before committing.",
    examples: {
      match: ["If you cancel early, an early termination fee of three months applies."],
      noMatch: ["There are no cancellation fees; leave whenever you like."],
    },
  },
  {
    id: "minimum-term",
    category: "Money",
    severity: "medium",
    title: "Minimum contract term",
    patterns: [
      /\bminimum\s+(contract\s+|subscription\s+|commitment\s+)?(term|period|commitment)\b/i,
      /\bcommit(ment)?\s+to\s+(a\s+)?\d+[-\s]?(month|year)/i,
      /\blocked\s+in\b.{0,40}\b(months?|years?)\b/i,
    ],
    unless: /\bno\s+minimum\b/i,
    plain: "You're tied in for a fixed period and can't simply leave whenever you want.",
    longTerm:
      "If your needs change or the service gets worse, you may still owe money until the term ends.",
    action: "Prefer a rolling monthly plan, or note the end date of the minimum term.",
    examples: {
      match: ["Annual plans have a minimum term of 12 months."],
      noMatch: ["There is no minimum term: plans are month to month."],
    },
  },
  {
    id: "data-export-fee",
    category: "Money",
    severity: "medium",
    title: "Charges to export your data",
    patterns: [
      /\bfees?\b.{0,60}\b(export|download|copy|copies)\b.{0,40}\b(data|information|content)\b/i,
      /\b(export|download)\b.{0,40}\b(your\s+)?(data|information|content)\b.{0,60}\b(fee|charge|cost)s?\b/i,
    ],
    unless: FREE_OF_CHARGE,
    plain: "Getting a copy of your own data costs money.",
    longTerm: "Makes leaving harder: the more you store, the more it costs to take it with you.",
    action:
      "Export what you need regularly while you're a member, and check whether privacy law gives you a free copy where you live.",
    examples: {
      match: ["A fee of $25 applies to each request to export your account data."],
      noMatch: ["You can export your data at any time, free of charge."],
    },
  },
];
