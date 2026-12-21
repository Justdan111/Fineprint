// Offline clause rules. These run instantly, for free, with no API key.
// They catch the well-known "gotcha" clauses; the AI pass (if enabled)
// goes deeper and explains things in context.
//
// Each rule:
//   id, category, severity ("high" | "medium" | "low"), title,
//   patterns: regexes tested against each sentence,
//   unless:   optional regex — if it matches the same sentence, skip (reduces false positives),
//   plain:    what it means in plain English,
//   longTerm: why it can bite you later,
//   action:   what you can do about it.
(function (root) {
  const RULES = [
    // ── Disputes ────────────────────────────────────────────────
    {
      id: "arbitration", category: "Disputes", severity: "high",
      title: "Forced arbitration",
      patterns: [/\b(binding|mandatory|individual)\s+arbitration\b/i, /\bdisputes?\b.{0,80}\bresolved\s+(exclusively\s+)?(by|through)\s+arbitration\b/i, /\bagree\s+to\s+arbitrate\b/i],
      plain: "You can't take them to a normal court. Disputes go to a private arbitrator, often chosen or paid for by the company.",
      longTerm: "If they overcharge you, lose your data or harm you, your options for getting compensated are much weaker, and the outcome is usually private.",
      action: "Look for an arbitration opt-out window (often 30 days by email or post) and use it if offered.",
    },
    {
      id: "class-waiver", category: "Disputes", severity: "high",
      title: "Class-action waiver",
      patterns: [/\bclass[-\s]action\b.{0,60}\b(waive|waiver|not\s+permitted|may\s+not|will\s+not)\b/i, /\bwaive\b.{0,60}\bclass\b/i, /\bonly\s+in\s+(your|an)\s+individual\s+capacity\b/i, /\bnot\s+as\s+a\s+plaintiff\s+or\s+class\s+member\b/i],
      plain: "You give up the right to join other users in a group lawsuit.",
      longTerm: "Small harms spread across many users (e.g. a hidden $2 fee) become not worth fighting alone, so they go unchallenged.",
      action: "Usually bundled with the arbitration opt-out — opting out of one often covers both.",
    },
    {
      id: "jury-waiver", category: "Disputes", severity: "medium",
      title: "Jury trial waiver",
      patterns: [/\bwaive\b.{0,40}\b(right\s+to\s+a\s+)?(trial\s+by\s+)?jury\b/i],
      plain: "If it does go to court, a judge decides — not a jury.",
      longTerm: "Removes one of the main protections individuals have against large companies in court.",
      action: "Rarely negotiable for consumers; worth knowing before relying on the service for anything critical.",
    },
    {
      id: "short-claim-window", category: "Disputes", severity: "medium",
      title: "Shortened time to bring a claim",
      patterns: [/\bwithin\s+(one|1|two|2|six|6|three|3)\s*\(?\d*\)?\s*(year|month)s?\b.{0,80}\b(claim|cause\s+of\s+action)\b/i, /\b(claim|cause\s+of\s+action)\b.{0,120}\b(forever\s+barred|permanently\s+barred)\b/i],
      plain: "You have a shorter deadline than the law normally gives you to raise a complaint or claim.",
      longTerm: "Problems you discover late (billing errors, data misuse) may become impossible to pursue.",
      action: "Keep records and raise issues quickly; note the deadline.",
    },
    {
      id: "foreign-law", category: "Disputes", severity: "low",
      title: "Disputes handled under another country's law or courts",
      patterns: [/\bgoverned\s+by\s+(and\s+construed\s+in\s+accordance\s+with\s+)?the\s+laws?\s+of\b/i, /\bexclusive\s+jurisdiction\s+of\s+the\s+courts?\b/i],
      plain: "Any legal fight happens under the law and in the courts they chose — often far from you.",
      longTerm: "Practically makes it too expensive to enforce your rights from where you live.",
      action: "Check which country/state is named. Local consumer protection law may still apply to you regardless.",
    },

    // ── Your data ───────────────────────────────────────────────
    {
      id: "sell-data", category: "Your data", severity: "high",
      title: "May sell or share your personal data",
      patterns: [/\b(sell|rent|monetize)\b.{0,60}\b(personal\s+)?(data|information)\b/i, /\bshare\b.{0,80}\b(personal\s+)?(data|information)\b.{0,80}\b(advertis|marketing|partners|affiliates|third[-\s]part)/i],
      unless: /\b(do\s+not|don'?t|never|will\s+not|won'?t)\s+(sell|rent|share)\b/i,
      plain: "Your personal information can be passed to advertisers, partners or data brokers.",
      longTerm: "Once shared, you can't pull it back. It can follow you across sites for years and feed profiles you never see.",
      action: "Look for a 'Do not sell or share my information' link or privacy settings, and turn off ad personalisation.",
    },
    {
      id: "tracking", category: "Your data", severity: "medium",
      title: "Tracks you across other sites and apps",
      patterns: [/\b(across|on)\s+(other|third[-\s]party)\s+(websites|sites|apps|services|devices)\b/i, /\b(cross[-\s]device|cross[-\s]site)\s+track/i, /\bpixels?\b.{0,40}\b(track|collect)/i],
      plain: "They (or their partners) follow what you do outside their own site or app.",
      longTerm: "Builds a detailed behavioural profile used for ads, pricing and more.",
      action: "Block third-party cookies, use tracker blocking, and opt out in their privacy settings.",
    },
    {
      id: "sensitive-data", category: "Your data", severity: "high",
      title: "Collects sensitive data (biometrics, precise location, contacts…)",
      patterns: [/\bbiometric\b/i, /\b(face|voice)\s*(print|geometry|recognition)\b/i, /\bprecise\s+(geo)?location\b/i, /\b(access|upload|collect)\b.{0,40}\b(your\s+)?(contacts|address\s+book|call\s+logs?|sms|text\s+messages)\b/i],
      plain: "They collect data that's very personal and hard or impossible to change if leaked.",
      longTerm: "You can change a password, but not your face or your contacts' details. A breach here is permanent.",
      action: "Deny the related device permissions unless the feature truly needs them.",
    },
    {
      id: "retention", category: "Your data", severity: "medium",
      title: "Keeps your data indefinitely / after you delete your account",
      patterns: [/\b(retain|keep|store)\b.{0,80}\b(indefinitely|as\s+long\s+as\s+(we|necessary|needed)|after\s+(you\s+)?(delete|close|terminate))/i, /\bbackup\s+copies\b.{0,60}\b(remain|retain|persist)/i],
      plain: "Deleting your account may not delete your data.",
      longTerm: "Your data stays exposed to future breaches, policy changes, or a sale of the company.",
      action: "Before leaving, use the data-deletion request (GDPR/CCPA/NDPR-style rights may apply to you).",
    },
    {
      id: "ai-training", category: "Your data", severity: "medium",
      title: "Your content or data may be used to train AI",
      patterns: [/\b(train|improve|develop)\b.{0,50}\b(machine\s+learning|artificial\s+intelligence|\bai\b|models?|algorithms?)\b/i],
      unless: /\b(do\s+not|don'?t|never|will\s+not)\s+(use|train)\b/i,
      plain: "What you upload or type can be used to train their AI models.",
      longTerm: "Your private content can shape models you have no control over, and it's effectively impossible to remove later.",
      action: "Look for an AI/model-training opt-out in settings.",
    },
    {
      id: "business-transfer", category: "Your data", severity: "low",
      title: "Your data goes with the company if it's sold",
      patterns: [/\b(merger|acquisition|bankruptcy|sale\s+of\s+(all\s+or\s+)?(some|substantially|a\s+portion))\b.{0,120}\b(transfer|information|data|assets)\b/i],
      plain: "If the company is bought or goes bust, your data is an asset that can be sold.",
      longTerm: "A new owner with a worse privacy stance can end up holding your history.",
      action: "Nothing to do upfront — just be mindful how much you store there.",
    },

    // ── Your content ────────────────────────────────────────────
    {
      id: "content-license", category: "Your content", severity: "high",
      title: "Broad licence to everything you post",
      patterns: [/\b(perpetual|irrevocable)\b.{0,80}\blicen[cs]e\b/i, /\bworldwide\b.{0,40}\broyalty[-\s]free\b.{0,80}\blicen[cs]e\b/i, /\blicen[cs]e\b.{0,80}\b(sublicensable|transferable)\b.{0,80}\b(use|reproduce|modify|distribute)\b/i],
      plain: "You keep 'ownership', but they can use, copy, modify, and share your content — often forever and for free.",
      longTerm: "Your photos, writing, or designs could appear in their ads or products, even after you leave.",
      action: "Don't upload work you plan to sell or keep exclusive. Check if the licence ends when you delete content.",
    },
    {
      id: "moral-rights", category: "Your content", severity: "medium",
      title: "You waive moral rights / credit",
      patterns: [/\bwaive\b.{0,60}\bmoral\s+rights\b/i],
      plain: "They can use your work without crediting you and can alter it.",
      longTerm: "Matters a lot if you're a creator building a portfolio or reputation.",
      action: "Keep originals elsewhere and watermark creative work.",
    },
    {
      id: "feedback-ip", category: "Your content", severity: "low",
      title: "Your ideas/feedback become theirs",
      patterns: [/\b(feedback|suggestions|ideas)\b.{0,100}\b(without\s+(any\s+)?(obligation|compensation)|we\s+own|assign)/i],
      plain: "Any suggestions you send can be used commercially without paying or crediting you.",
      longTerm: "Matters if you share product ideas, code, or designs with them.",
      action: "Keep valuable ideas to yourself unless you're fine giving them away.",
    },

    // ── Money ───────────────────────────────────────────────────
    {
      id: "auto-renew", category: "Money", severity: "high",
      title: "Automatic renewal / recurring charges",
      patterns: [/\bauto(matic(ally)?)?[-\s]?renew/i, /\brenew\s+automatically\b/i, /\b(recurring|continuous)\s+(billing|charges?|payments?|subscription)\b/i, /\buntil\s+(you\s+)?cancel/i],
      plain: "You'll keep being charged every period until you actively cancel.",
      longTerm: "Forgotten subscriptions quietly drain money for months or years.",
      action: "Set a reminder before the renewal date and check how to cancel before you sign up.",
    },
    {
      id: "free-trial", category: "Money", severity: "medium",
      title: "Free trial turns into a paid plan",
      patterns: [/\b(free\s+trial|trial\s+period)\b.{0,140}\b(charge[sd]?|billed|convert(s|ed)?|paid\s+subscription)\b/i],
      plain: "When the trial ends you're charged automatically unless you cancel in time.",
      longTerm: "One of the most common ways people end up paying for things they don't use.",
      action: "Cancel a day or two before the trial ends if you're unsure.",
    },
    {
      id: "no-refunds", category: "Money", severity: "medium",
      title: "No refunds",
      patterns: [/\b(non[-\s]?refundable|no\s+refunds?|all\s+(sales|fees|payments)\s+are\s+final)\b/i, /\bnot\s+(be\s+)?(entitled\s+to|eligible\s+for)\s+(a\s+)?refund\b/i],
      plain: "Once you've paid, you generally can't get your money back — even if you stop using it.",
      longTerm: "Annual plans or upfront payments become sunk costs if the service changes or disappoints.",
      action: "Prefer monthly billing until you're sure. Your local consumer law may still give you rights.",
    },
    {
      id: "price-change", category: "Money", severity: "medium",
      title: "Can change prices or fees",
      patterns: [/\b(change|modify|increase|adjust)\b.{0,40}\b(prices?|fees?|pricing|charges)\b.{0,80}\b(at\s+any\s+time|without\s+(prior\s+)?notice|from\s+time\s+to\s+time|sole\s+discretion)/i],
      plain: "They can raise what you pay, sometimes with little or no notice.",
      longTerm: "A cheap plan today can become expensive once you're locked in or dependent.",
      action: "Watch for price-change emails; know how to cancel.",
    },
    {
      id: "cancellation-fee", category: "Money", severity: "medium",
      title: "Cancellation or early-termination fees",
      patterns: [/\b(early\s+termination|cancellation)\s+(fee|charge|penalty)\b/i, /\bremaining\s+(balance|payments?|term)\b.{0,60}\b(due|payable|charged)\b/i],
      plain: "Leaving early can cost you a fee or the rest of the contract.",
      longTerm: "You can get stuck paying for a service you no longer want.",
      action: "Check the minimum term and exit costs before committing.",
    },

    // ── Their power over you ────────────────────────────────────
    {
      id: "unilateral-changes", category: "Their power", severity: "medium",
      title: "They can change the terms whenever they like",
      patterns: [/\b(modify|change|amend|update|revise)\b.{0,60}\b(these\s+)?(terms|agreement)\b.{0,80}\b(at\s+any\s+time|sole\s+discretion|without\s+(prior\s+)?notice)/i, /\bcontinued\s+use\b.{0,80}\b(constitutes|means|deemed)\b.{0,40}\baccept/i],
      plain: "What you're agreeing to today can be rewritten later, and simply continuing to use the service counts as agreeing.",
      longTerm: "Every other protection in this document is only as stable as their willingness not to change it.",
      action: "Keep a copy of today's version (Fineprint saves your report) and watch for 'we updated our terms' emails.",
    },
    {
      id: "terminate-anytime", category: "Their power", severity: "medium",
      title: "Can suspend or delete your account at any time",
      patterns: [/\b(suspend|terminate|disable|close)\b.{0,60}\b(your\s+)?(account|access)\b.{0,80}\b(at\s+any\s+time|for\s+any\s+(or\s+no\s+)?reason|without\s+(prior\s+)?notice|sole\s+discretion)/i],
      plain: "They can cut you off without warning or explanation.",
      longTerm: "If you rely on this account (business, files, purchases, followers), you can lose it all overnight.",
      action: "Back up anything important regularly; don't make it your only copy.",
    },
    {
      id: "lose-purchases", category: "Their power", severity: "medium",
      title: "You may lose content, credits or purchases",
      patterns: [/\b(forfeit|lose|loss\s+of)\b.{0,60}\b(content|credits?|balance|purchases|virtual\s+(items|currency)|points)\b/i, /\b(licen[cs]e|right)\s+to\s+use\b.{0,60}\bnot\s+(a\s+)?(sale|ownership)\b/i],
      plain: "What you 'buy' may only be a revocable licence, and balances can vanish if your account closes.",
      longTerm: "Money spent on digital goods can disappear with the account or if they shut down.",
      action: "Avoid keeping large balances or buying expensive digital items there.",
    },
    {
      id: "monitoring", category: "Their power", severity: "low",
      title: "Can read or monitor your messages/content",
      patterns: [/\b(monitor|review|scan|access)\b.{0,40}\b(your\s+)?(communications|messages|content|files)\b/i],
      unless: /\bend[-\s]to[-\s]end\b/i,
      plain: "Your content isn't fully private from the company.",
      longTerm: "Don't treat it as a safe place for sensitive conversations or documents.",
      action: "Use end-to-end encrypted tools for anything sensitive.",
    },

    // ── Liability ───────────────────────────────────────────────
    {
      id: "liability-cap", category: "Liability", severity: "medium",
      title: "They limit what they owe you if things go wrong",
      patterns: [/\b(total|aggregate|maximum)\s+liability\b.{0,120}\b(exceed|limited\s+to|greater\s+of|lesser\s+of)\b/i, /\bin\s+no\s+event\b.{0,80}\bliable\b/i, /\bnot\s+(be\s+)?liable\s+for\s+any\s+(indirect|incidental|consequential|special)/i],
      plain: "Even if they mess up badly, the most you can recover is tiny — often what you paid in the last few months, or a fixed small amount.",
      longTerm: "Data breaches, lost files or service failures cost you, not them.",
      action: "Don't rely on them as your only store of anything valuable.",
    },
    {
      id: "as-is", category: "Liability", severity: "low",
      title: "Service provided 'as is'",
      patterns: [/\bas\s+is\b.{0,20}\b(and\s+)?(as\s+available)?/i, /\bdisclaim\b.{0,40}\b(all\s+)?warrant/i],
      plain: "They make no promise that it works, is secure, or is fit for your purpose.",
      longTerm: "Common in almost every service — mostly matters if you depend on it for business.",
      action: "Standard clause; just factor it into how much you rely on it.",
    },
    {
      id: "indemnify", category: "Liability", severity: "high",
      title: "You must cover their legal costs",
      patterns: [/\byou\s+(agree\s+to\s+|shall\s+|will\s+)?(indemnify|defend\s+and\s+indemnify|hold\s+(us\s+)?harmless)\b/i, /\bindemnify\b.{0,40}\b(us|the\s+company)\b/i],
      plain: "If someone sues them because of something you did on the service, you pay their legal bills.",
      longTerm: "Rare in practice for ordinary users, but the exposure is open-ended.",
      action: "Be careful what you post or upload, especially others' copyrighted content.",
    },
  ];

  function splitSentences(text) {
    // Split on sentence end or line breaks; keep reasonably sized chunks.
    return text
      .split(/(?<=[.;:!?])\s+(?=[A-Z(“"])|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 25);
  }

  /**
   * Run all rules over a document's text.
   * Returns one flag per rule (first + best match), with the matching sentence as evidence.
   */
  function runRules(text, docMeta = {}) {
    const sentences = splitSentences(text);
    const flags = [];
    for (const rule of RULES) {
      let matches = [];
      for (const s of sentences) {
        if (rule.unless && rule.unless.test(s)) continue;
        if (rule.patterns.some((re) => re.test(s))) matches.push(s);
        if (matches.length >= 3) break;
      }
      if (!matches.length) continue;
      flags.push({
        id: rule.id,
        source: "rules",
        category: rule.category,
        severity: rule.severity,
        title: rule.title,
        plain: rule.plain,
        longTerm: rule.longTerm,
        action: rule.action,
        quote: matches[0].slice(0, 400),
        extraMatches: matches.length - 1,
        docUrl: docMeta.url || null,
        docTitle: docMeta.title || null,
      });
    }
    return flags;
  }

  const SEVERITY_WEIGHT = { high: 14, medium: 6, low: 2 };

  function scoreFlags(flags) {
    const raw = flags.reduce((sum, f) => sum + (SEVERITY_WEIGHT[f.severity] || 0), 0);
    // Soft cap: diminishing returns so 20 low flags don't look like 5 high ones.
    const score = Math.round(100 * (1 - Math.exp(-raw / 45)));
    const verdict = score >= 60 ? "high" : score >= 30 ? "medium" : "low";
    return { score, verdict };
  }

  root.FineRules = { RULES, runRules, scoreFlags, splitSentences, SEVERITY_WEIGHT };
})(globalThis);
