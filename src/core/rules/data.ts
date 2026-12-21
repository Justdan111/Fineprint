import type { Rule } from "../types";

const NEGATED_COLLECT =
  /\b(do\s+not|don'?t|never|will\s+not|won'?t|not)\s+(knowingly\s+)?(collect|process|solicit)\b/i;

export const dataRules: Rule[] = [
  {
    id: "sell-data",
    category: "Your data",
    severity: "high",
    title: "May sell or share your personal data",
    patterns: [
      /\b(sell|rent|monetize)\b.{0,60}\b(personal\s+)?(data|information)\b/i,
      /\bshare\b.{0,80}\b(personal\s+)?(data|information)\b.{0,80}\b(advertis|marketing|partners|affiliates|third[-\s]part)/i,
    ],
    unless: /\b(do\s+not|don'?t|never|will\s+not|won'?t)\s+(sell|rent|share)\b/i,
    plain: "Your personal information can be passed to advertisers, partners or data brokers.",
    longTerm:
      "Once shared, you can't pull it back. It can follow you across sites for years and feed profiles you never see.",
    action:
      "Look for a 'Do not sell or share my information' link or privacy settings, and turn off ad personalisation.",
    examples: {
      match: ["We may sell your personal information to data brokers."],
      noMatch: ["We do not sell or share your personal information with advertisers."],
    },
  },
  {
    id: "tracking",
    category: "Your data",
    severity: "medium",
    title: "Tracks you across other sites and apps",
    patterns: [
      /\b(across|on)\s+(other|third[-\s]party|different)\s+(websites|sites|apps|services|devices)\b/i,
      /\b(cross[-\s]device|cross[-\s]site)\s+track/i,
      /\bpixels?\b.{0,40}\b(track|collect)/i,
    ],
    unless: /\b(do\s+not|don'?t|never)\s+(use\s+)?(third[-\s]party\s+)?track/i,
    plain: "They (or their partners) follow what you do outside their own site or app.",
    longTerm: "Builds a detailed behavioural profile used for ads, pricing and more.",
    action:
      "Block third-party cookies, use tracker blocking, and opt out in their privacy settings.",
    examples: {
      match: ["Our partners use cookies to track your activity across other websites and apps."],
      noMatch: ["We do not use third-party trackers in the app."],
    },
  },
  {
    id: "sensitive-data",
    category: "Your data",
    severity: "high",
    title: "Collects sensitive data (biometrics, precise location, contacts…)",
    patterns: [
      /\bbiometric\b/i,
      /\b(face|voice)\s*(print|geometry|recognition)\b/i,
      /\bprecise\s+(geo)?location\b/i,
      /\b(access|upload|collect)\b.{0,40}\b(your\s+)?(contacts|address\s+book|call\s+logs?|sms|text\s+messages)\b/i,
    ],
    unless: NEGATED_COLLECT,
    plain: "They collect data that's very personal and hard or impossible to change if leaked.",
    longTerm:
      "You can change a password, but not your face or your contacts' details. A breach here is permanent.",
    action: "Deny the related device permissions unless the feature truly needs them.",
    examples: {
      match: ["We collect your precise location while the app is open."],
      noMatch: ["We do not collect biometric data of any kind."],
    },
  },
  {
    id: "retention",
    category: "Your data",
    severity: "medium",
    title: "Keeps your data indefinitely or after you delete your account",
    patterns: [
      /\b(retain|keep|store)\b.{0,80}\b(indefinitely|as\s+long\s+as\s+(we|necessary|needed)|after\s+(you\s+)?(delete|close|terminate))/i,
      /\bbackup\s+copies\b.{0,60}\b(remain|retain|persist)/i,
    ],
    plain: "Deleting your account may not delete your data.",
    longTerm:
      "Your data stays exposed to future breaches, policy changes, or a sale of the company.",
    action:
      "Before leaving, use the data-deletion request (GDPR, CCPA or NDPA-style rights may apply to you).",
    examples: {
      match: [
        "We retain your personal data indefinitely, including after you delete your account.",
      ],
      noMatch: ["When you delete your account we erase your data within 30 days."],
    },
  },
  {
    id: "ai-training",
    category: "Your data",
    severity: "medium",
    title: "Your content or data may be used to train AI",
    patterns: [
      /\b(train|improve|develop)\b.{0,50}\b(machine\s+learning|artificial\s+intelligence|ai|models?|algorithms?)\b/i,
    ],
    unless: /\b(do\s+not|don'?t|never|will\s+not)\s+(use|train)\b/i,
    plain: "What you upload or type can be used to train their AI models.",
    longTerm:
      "Your private content can shape models you have no control over, and it's effectively impossible to remove later.",
    action: "Look for an AI or model-training opt-out in the settings.",
    examples: {
      match: ["We may use your content to train and improve our machine learning models."],
      noMatch: ["We do not use your notes to train any models."],
    },
  },
  {
    id: "business-transfer",
    category: "Your data",
    severity: "low",
    title: "Your data goes with the company if it's sold",
    patterns: [
      /\b(merger|acquisition|bankruptcy|sale\s+of\s+(all\s+or\s+)?(some|substantially|a\s+portion))\b.{0,120}\b(transfer|information|data|assets)\b/i,
    ],
    plain: "If the company is bought or goes bust, your data is an asset that can be sold.",
    longTerm: "A new owner with a worse privacy stance can end up holding your history.",
    action: "Nothing to do upfront; just be mindful of how much you store there.",
    examples: {
      match: [
        "In the event of a merger or acquisition, your information may be transferred to the buyer.",
      ],
      noMatch: ["We will never transfer your account to another company."],
    },
  },
  {
    id: "children-data",
    category: "Your data",
    severity: "medium",
    title: "Collects data from children",
    patterns: [
      /\b(collect|process|obtain)\b.{0,80}\b(children|minors|kids)\b/i,
      /\b(children|minors)\b.{0,40}\bunder\s+(the\s+age\s+of\s+)?\d{1,2}\b.{0,80}\b(collect|use|process)/i,
    ],
    unless: NEGATED_COLLECT,
    plain: "The service collects personal information from children.",
    longTerm:
      "Data gathered about a child can follow them into adulthood, long before they could understand or agree to it.",
    action:
      "If a child uses it, check the parental controls and ask for the child's data to be deleted when they stop.",
    examples: {
      match: ["We may collect personal information from children under 13 who use the Service."],
      noMatch: ["We do not knowingly collect personal information from children under 13."],
    },
  },
  {
    id: "location-of-data",
    category: "Your data",
    severity: "low",
    title: "Your data may be moved to other countries",
    patterns: [
      /\btransferred\s+to\b.{0,40}\b(stored|processed)?.{0,60}\b(countries|country|united\s+states|outside)\b/i,
      /\b(processed|stored)\s+in\s+(other\s+)?(countries|the\s+united\s+states)\b/i,
      /\boutside\s+(of\s+)?(your\s+country|the\s+(eea|european\s+(economic\s+area|union)|uk))\b/i,
    ],
    unless: /\bonly\s+(store|process)\b.{0,40}\bin\s+the\s+(eu|european)/i,
    plain: "Your data can be stored or processed in countries with weaker privacy laws than yours.",
    longTerm:
      "Your local privacy rights may be harder to enforce, and foreign governments may be able to access it.",
    action:
      "Check which countries are named and whether they promise safeguards such as standard contractual clauses.",
    examples: {
      match: [
        "Your information may be transferred to and processed in countries outside your country of residence.",
      ],
      noMatch: ["We only store and process your data in the European Union."],
    },
  },
  {
    id: "auto-opt-in-marketing",
    category: "Your data",
    severity: "low",
    title: "Signed up to marketing by default",
    patterns: [
      /\b(automatically|by\s+default)\b.{0,60}\b(subscribed|enrolled|opted[-\s]in|receive)\b.{0,60}\b(marketing|promotional|newsletters?|offers)\b/i,
      /\b(you\s+)?(agree|consent)\s+to\s+receive\b.{0,60}\b(marketing|promotional)\b/i,
    ],
    unless: /\bonly\s+if\s+you\s+(opt|choose|tick)/i,
    plain: "Accepting the terms also signs you up for marketing messages.",
    longTerm:
      "Your inbox (and sometimes phone) fills with promotions, and your contact details get treated as marketing data.",
    action:
      "Unsubscribe straight after signing up, or untick marketing options in your account settings.",
    examples: {
      match: ["By creating an account you are automatically subscribed to our marketing emails."],
      noMatch: ["We will send you marketing emails only if you opt in."],
    },
  },
];
