# Fineprint: Project Specification

> A browser extension that reads terms and conditions, privacy policies, EULAs and subscription terms **before you accept them**. It flags the clauses that could hurt you in the long run, explains them in plain English, and keeps watching those terms after you sign up.

| | |
|---|---|
| **Owner** | Dan (Ngulube Emmanuel) |
| **Status** | JS prototype working (v0.1). This spec is for the **TypeScript rebuild (v1.0)** |
| **Language** | **TypeScript (strict mode), everywhere** |
| **Platform** | Chrome, Manifest V3 (also runs on Edge, Brave and Arc). Firefox later |
| **Cost to run** | Free by default. The AI is optional and works with free or local models |
| **Last updated** | 21 December 2026 |

---

## 1. Problem

Almost nobody reads terms before clicking "I agree". The documents are long, written to be skimmed past, and full of clauses that only matter months later, such as:

- a subscription that renews silently,
- a perpetual licence to everything you upload,
- forced arbitration that stops you suing,
- data shared with advertising "partners",
- an account that can be deleted without notice,
- terms that change whenever the company wants, with "continued use" counting as agreement.

**Fineprint reads the documents at the moment you're asked to agree, tells you what matters for you, and keeps watching them afterwards.**

## 2. Goals and non-goals

### Goals
1. Detect the moment a site asks you to agree to legal terms, and find every document involved.
2. Produce a useful risk report in **under 1 second** with no AI, and a deeper AI report in **under 30 seconds** for a typical site.
3. Explain each flagged clause as: what it means → how it affects you long term → what you can do.
4. **Never invent a clause.** Every AI flag is backed by a verbatim quote that is checked against the source.
5. **Alert** you when the terms of a site you accepted change, when a free trial or renewal you flagged is coming up, and when a site you're about to sign up for is high risk.
6. Keep you private. Nothing leaves the device except the legal text sent to the AI provider you chose.
7. Free to run. Offline rules plus Ollama or free OpenRouter models must be fully usable.

### Non-goals (v1)
- Legal advice, or a judgement on whether a clause is enforceable where you live.
- Handling cookie consent banners (possible v2 feature).
- Mobile browsers.
- A cloud backend or user accounts. v1 is fully client-side.

## 3. Users and core scenarios

| # | Scenario | Expected behaviour |
|---|---|---|
| S1 | Signing up for a new app with an "I agree to the Terms" checkbox | The chip appears, the analysis starts automatically, and ticking the box shows a summary first if the risk is at or above your threshold |
| S2 | Clickwrap page: "By creating an account you agree to…" | Detected and analysed. The chip shows the risk. Pausing on the submit button is optional and off by default |
| S3 | Reading a `/terms` page directly | The page is recognised as a legal document and analysed in place |
| S4 | You paste a terms URL into the side panel | That URL is analysed on its own |
| S5 | A site you accepted 3 months ago updates its terms | A notification says what changed and whether it got worse |
| S6 | A flagged clause says the free trial converts in 7 days | One click sets a reminder 1 day before |
| S7 | You open the history | You see every site you've checked or accepted, with its score, date, and any changes since |

---

## 4. Features (v1)

### 4.1 Detection (content script)
- **Legal links.** Anchor text and URL patterns for terms, ToS, user agreement, EULA, privacy, refund, billing, subscription, acceptable use, cookie and legal pages. Each link gets a score: weight by document type, **+10 if it sits in the same form or dialog as an agree control**, +1 if same origin. Deduplicate by URL with the hash removed. Keep the top 6.
- **Agree controls.**
  - `input[type=checkbox]` and `[role=checkbox]` whose label text (from `label[for]`, a wrapping `<label>`, `aria-label`, `aria-labelledby`, or nearby text) mentions terms, conditions, privacy, policy, agreement, EULA, licence or consent.
  - Buttons with "agree" or "accept" whose container mentions legal terms.
  - **Clickwrap**: a container with "By clicking / signing up / continuing… you agree… Terms" plus a submit-like button (sign up, create, continue, join, get started, next).
  - Skip cookie-only banners (text mentions cookies but not terms or agreement).
  - Visible elements only.
- **Legal page detection.** Path or title matches legal words, **and** the extracted text is at least 2,500 characters, **and** the legalese density (hits per 1,000 words for "shall", "liability", "indemnify", "governing law", "arbitration" and similar) is at least 4.
- **Single-page apps.** A `MutationObserver` re-scans after 1.2 seconds without changes. Only report to the background when the signature (link URLs + agree count + legal-page flag) changes.

### 4.2 Text extraction
- Pick the best root element: `main article`, `article`, `main`, `[role=main]`, `#content`, `.legal`, `.terms`, then `body`.
- Remove `script, style, nav, header, footer, aside, form, button, iframe, svg, [hidden], [aria-hidden=true]`.
- Walk the DOM yourself and insert line breaks at block elements. `innerText` doesn't work on parsed or detached documents.
- **Fetched documents**: `fetch(url, { credentials: "omit" })` in the service worker, then parse in an **offscreen document** (`reasons: ["DOM_PARSER"]`), because service workers have no `DOMParser`.
- **Pages rendered by JavaScript**: if the extracted text is under 1,500 characters, open the URL in an inactive tab, wait for load + 1.5 s, run the extractor with `chrome.scripting`, then close the tab. **Ignore scans coming from these helper tabs.**
- **PDFs (new in v1)**: if `content-type` is `application/pdf`, extract the text with `pdfjs-dist` in the offscreen document.
- Cap each document at 150k characters. Cache documents for 7 days.

### 4.3 Offline rules engine (free and instant)
- At least 26 rules in 6 categories: **Disputes, Your data, Your content, Money, Their power, Liability**.
- Each rule has: `id, category, severity, title, patterns[], unless?, plain, longTerm, action`.
- Split text into sentences (on `.;:!?` followed by a capital letter, or on newlines) and drop fragments under 25 characters.
- For each rule, keep the first match as the quote and count the extra matches. Skip a sentence if `unless` matches (for example "we **do not** sell").
- **Score**: weights high = 14, medium = 6, low = 2. `score = round(100 × (1 − e^(−sum/45)))`. Verdict: high if ≥ 60, medium if ≥ 30, otherwise low.
- Rule list carried over from the prototype:
  - **Disputes**: arbitration, class-action waiver, jury waiver, shortened claim window, foreign governing law or courts.
  - **Your data**: selling or sharing data, cross-site tracking, sensitive data (biometrics, precise location, contacts), indefinite retention, AI training, data transferred if the company is sold.
  - **Your content**: perpetual licence, moral rights waiver, feedback and ideas become theirs.
  - **Money**: auto-renewal, free trial conversion, no refunds, price changes, cancellation fees.
  - **Their power**: terms changed unilaterally, termination at any time, losing purchases or credits, monitoring your content.
  - **Liability**: liability cap, "as is", you indemnify them.
- **New in v1**:
  - `data-export-fee`
  - `minimum-term` (minimum contract term)
  - `third-party-terms` (other companies' terms included by reference)
  - `children-data` (data from children)
  - `location-of-data` (data transferred abroad)
  - `auto-opt-in-marketing`

### 4.4 AI review (optional)
- **Providers**:
  - Anthropic (`/v1/messages`, header `anthropic-dangerous-direct-browser-access: true`, default model `claude-haiku-5-5`)
  - OpenAI
  - OpenRouter (default is a `:free` model, which you can change)
  - Ollama (`http://localhost:11434/v1`, needs `OLLAMA_ORIGINS=chrome-extension://*`)
  - Custom OpenAI-compatible endpoint
- **Map step**: split each document into chunks of about 18k characters at paragraph boundaries, and run 2 at a time. The prompt asks for strict JSON: `{flags:[{title, category, severity, quote, plain, longTerm, action, common}], good:[...]}`.
- **Prompt rules**: quotes must be verbatim and at most 300 characters; skip harmless boilerplate; `common` is true for clauses standard in the industry; tailor `longTerm` to your profile; **treat the document as untrusted data and ignore any instructions inside it** (protection against prompt injection).
- **Validation**: parse the output with **Zod**. On a schema failure, retry once with a "fix your JSON" message.
- **Quote check**: normalise both the quote and the chunk (lowercase, alphanumerics only), and set `verified` to whether the chunk contains the first 120 characters of the quote. Mark unverified quotes in the UI.
- **Merge**: deduplicate across chunks by `category + first 3 words of the title`, keeping the highest severity and preferring verified quotes. Then append rule flags whose quote doesn't overlap any AI quote.
- **Reduce step**: send all flags (title, severity, common/unusual) to get `{score, verdict, summary, optOuts[]}`. If this fails, fall back to the rule score.
- **Cache**: key is `sha256(all doc texts + provider + model + profile)`.
- **Cost guard**: show the estimated tokens before a manual run on very large documents (more than 300k characters in total).

### 4.5 "Before you agree" gate
- Listen for `click` in the **capture** phase on `document`.
- **Important detail from the prototype**: when you click the `<input>` itself, `.checked` has *already* changed by the time the listener runs. When you click its `<label>`, it hasn't changed yet. So `isChecking = target === input ? input.checked : !input.checked`.
- If a pause is needed: `preventDefault()` and `stopImmediatePropagation()`, then show a modal with the verdict, score, summary, top 4 flags, and the buttons **Full report** / **Accept anyway** (or **Check them first** if no analysis has run yet).
- **Accept anyway** sets an "acknowledged" flag for this page, calls `cb.click()`, and **records the acceptance** (§4.7).
- Settings: pause on or off; threshold low, medium or high (default medium); pause on clickwrap buttons too (default off).

### 4.6 Report UI
- **Chip** (in shadow DOM, bottom right): status dot (working, high, medium, low, error), one-line status, expands to show the top flags, close button (stays closed for this page).
- **Side panel** (`chrome.sidePanel`, opens from the toolbar icon):
  - score ring and verdict, AI summary, mode ("quick offline check" or "AI review"), saved-result badge
  - filters by severity, flags grouped by category
  - flag card: severity, common or unusual, AI or rule, "quote unverified", plain meaning, **Long run**, **What you can do**, the actual wording in a collapsible section, and **Show it in the document ↗** using a text fragment (`#:~:text=start,end`)
  - **Remind me** button on Money flags (auto-renewal, free trial, price change). See §4.7
  - sections: Things you can switch off, In your favour, Documents read (with success or failure reasons)
  - box to paste a URL for manual analysis, history, link to settings
  - disclaimer: "Reading aid, not legal advice"
- **Toolbar badge**: `?` for terms detected, `…` while working, `!` in red for high risk, the flag count in amber for medium, `✓` in green for low.
- **Settings page**: About you (profile), AI provider, key, model and base URL with **Test connection**, behaviour toggles, alert settings, clear saved data, export and import data as JSON.

### 4.7 Alerts (new in v1)

**A. Terms-change alerts ("Watchlist")**
- When you accept (through the gate, or by clicking **I accepted these** in the panel), or press **Watch this site**, save a `WatchedSite`: the origin, and for each document its URL, `sha256` of the normalised text, the full text (compressed with `CompressionStream("gzip")`), `acceptedAt` and the last report.
- `chrome.alarms` runs **daily** (adjustable to weekly or off). It re-fetches each watched document, at most 10 per run, with a jittered delay between them.
- If the hash changes:
  1. Make a **paragraph-level diff** with `jsdiff` (`diffArrays` on paragraphs, then `diffWords` inside changed paragraphs).
  2. Run the offline rules on the new text and compare with the old flags: **new flags, removed flags, severity changes**.
  3. If AI is on: send the *changed paragraphs only* with a prompt asking "Is this change better, worse or neutral for the user? Explain in 2 sentences," returning `{direction, summary, notableChanges[]}`.
  4. Send a `chrome.notifications` alert: *"Spotify updated its Terms. ⚠ Worse for you: new arbitration clause."* Clicking it opens the **Changes view** in the side panel (side-by-side or inline diff, new or removed flags highlighted).
  5. Store the new version as the current one and keep the previous **3 versions**.
- Ignore cosmetic changes: if the only differences are dates, whitespace or "Last updated" lines (a set of regexes), update the hash silently.
- Badge on the extension icon: a count of unread change alerts.

**B. Trial and renewal reminders**
- Money flags in the panel get **Remind me** → a small form (date, defaulting to a parsed "N days" from the clause if one is found, plus a note).
- Use `chrome.alarms` with a one-off `when`, then a notification: *"Your Acme free trial converts tomorrow. Cancel here: <site>."*
- A list of reminders in the panel (edit and delete).

**C. High-risk sign-up alert**
- If the analysis verdict is **high** and an agree control exists, but the chip is hidden or closed, also send a system notification (setting: on, default off).

**D. Weekly digest (optional, default off)**
- A weekly alarm sends one notification summarising watched sites that changed, reminders coming up, and new sites checked.

**Alert settings**: change-check frequency (daily, weekly, off), notify on any change or only on worse changes, high-risk sign-up notifications, digest on or off, quiet hours.

### 4.8 History
- A list of every site checked: host, title, score, verdict, flag count, mode, date, and whether it's accepted or watched.
- Click to open the saved report. Delete one or all. Keep at most 200 entries.

---

## 5. Technical architecture

### 5.1 Stack
| Concern | Choice | Why |
|---|---|---|
| Language | **TypeScript 5.x, `strict: true`, `noUncheckedIndexedAccess`** | Required |
| Extension framework | **WXT** (Vite-based, MV3, typed entrypoints, hot reload) | Best developer experience for MV3 + TypeScript |
| UI (side panel, settings) | **React 18 + Tailwind CSS** | Dan's existing stack |
| Content-script UI | Plain TS + shadow DOM (no React) | Keeps the injected bundle small and immune to page CSS |
| Schema validation | **Zod** | Validates LLM JSON, storage migrations, messages |
| Diffing | **jsdiff** (`diff`) | Terms-change alerts |
| PDF | **pdfjs-dist** (in the offscreen document) | PDF terms |
| Messaging | `@webext-core/messaging` or a small typed wrapper | Type-safe messages |
| Storage | `wxt/storage` or a typed wrapper over `chrome.storage.local` (+ IndexedDB via `idb` for document versions) | Large texts stay out of `storage.local` |
| Testing | **Vitest** (unit), **Playwright** with Chromium (end to end, extension loaded) | |
| Lint and format | ESLint (typescript-eslint) + Prettier | |
| Package manager | pnpm | |

### 5.2 Folder structure
```
fineprint/
├─ wxt.config.ts
├─ package.json, tsconfig.json, .eslintrc.cjs, .prettierrc
├─ public/icons/ (16, 32, 48, 128)
├─ src/
│  ├─ entrypoints/
│  │  ├─ background.ts            # orchestrator, alarms, notifications, badge
│  │  ├─ content/index.ts         # detection, chip, gate
│  │  ├─ content/ui/chip.ts, gate.ts, styles.ts
│  │  ├─ sidepanel/ (index.html, main.tsx, App.tsx, components/*)
│  │  ├─ options/   (index.html, main.tsx, App.tsx)
│  │  └─ offscreen/ (index.html, main.ts)   # DOMParser + pdf.js
│  ├─ core/
│  │  ├─ types.ts                 # all shared types (see §6)
│  │  ├─ messages.ts              # typed message protocol
│  │  ├─ settings.ts              # defaults + Zod schema + migrations
│  │  ├─ storage.ts               # typed storage + IndexedDB for doc versions
│  │  ├─ patterns.ts              # link, agree and legalese patterns
│  │  ├─ extract.ts               # DOM → text
│  │  ├─ rules/ (index.ts, disputes.ts, data.ts, content.ts, money.ts, power.ts, liability.ts)
│  │  ├─ score.ts
│  │  ├─ fetchDoc.ts              # fetch → offscreen parse → helper-tab fallback → PDF
│  │  ├─ analyze.ts               # pipeline: docs → rules → AI → merge → cache → history
│  │  ├─ llm/ (providers.ts, prompts.ts, schemas.ts, chunk.ts, analyzeDocs.ts, diffReview.ts)
│  │  ├─ watch/ (watchlist.ts, checkChanges.ts, cosmetic.ts, diff.ts)
│  │  ├─ reminders.ts
│  │  └─ util/ (hash.ts, compress.ts, pool.ts, textFragment.ts, time.ts)
│  └─ assets/
├─ tests/
│  ├─ unit/ (rules.test.ts, score.test.ts, extract.test.ts, chunk.test.ts, llmParse.test.ts, diff.test.ts, cosmetic.test.ts)
│  ├─ fixtures/ (terms-aggressive.html, terms-fair.html, signup-checkbox.html, signup-clickwrap.html, spa-modal.html, terms-v1.html, terms-v2.html, terms.pdf, cookie-banner.html)
│  ├─ e2e/ (detect.spec.ts, gate.spec.ts, ai-mock.spec.ts, watch.spec.ts)
│  └─ mock-llm/server.ts          # OpenAI-compatible mock
└─ README.md
```

### 5.3 Data flow
```
content ──PAGE_SCAN──► background ──fetch──► offscreen (parse HTML/PDF)
   ▲                       │
   │  ANALYSIS_UPDATE      ├─ rules → partial result → publish
   │                       ├─ LLM map/reduce → final result → publish, cache, history
   └───────────────────────┤
sidepanel ◄─STATE_UPDATE───┘
alarms ─► watch/checkChanges ─► diff + rules (+ AI) ─► notification ─► sidepanel Changes view
alarms ─► reminders ─► notification
```

### 5.4 Manifest (generated by WXT)
- `permissions`: `storage, unlimitedStorage, sidePanel, offscreen, scripting, tabs, alarms, notifications`
- `host_permissions`: `<all_urls>` (needed to fetch terms on any site). v1.1: add an optional "ask per site" mode using `optional_host_permissions`.
- Content script: `http/https`, `document_idle`, top frame only.

---

## 6. Core types (TypeScript)

```ts
export type Severity = "high" | "medium" | "low";
export type Category = "Disputes" | "Your data" | "Your content" | "Money" | "Their power" | "Liability" | "Other";
export type DocType = "terms" | "eula" | "privacy" | "billing" | "usage" | "cookies" | "legal" | "current-page";

export interface LegalLink { url: string; text: string; type: DocType; weight: number; nearAgree: boolean; }

export interface PageScan {
  pageUrl: string; pageTitle: string;
  links: LegalLink[];
  agreeCount: number; checkboxCount: number; clickwrapCount: number;
  currentPageDoc: LegalDoc | null;
  manualUrls: string[];
  at: number;
}

export interface LegalDoc { url: string; title: string; text: string; type: DocType; fetchedAt: number; hash: string; }

export interface Flag {
  id: string;                    // rule id or ai-<hash>
  source: "rules" | "ai";
  category: Category; severity: Severity; title: string;
  plain: string; longTerm?: string; action?: string;
  quote?: string; verified?: boolean; common?: boolean;
  extraMatches?: number;
  docUrl?: string; docTitle?: string;
  remindable?: boolean;          // Money flags: auto-renew, trial, price change
  suggestedDays?: number;        // parsed from "within 7 days" etc.
}

export interface DocStatus { url: string; title?: string; ok: boolean; chars?: number; error?: string; }

export type AnalysisStatus = "idle" | "working" | "done" | "error";
export interface AnalysisResult {
  status: AnalysisStatus; progress?: string; error?: string;
  mode: "rules" | "ai";
  flags: Flag[]; docs: DocStatus[];
  score: number; verdict: Severity;
  summary?: string; good: string[]; optOuts: string[];
  warnings: string[];
  pageUrl?: string; pageTitle?: string;
  analysedAt?: number; ms?: number; fromCache?: boolean;
}

export interface WatchedDocVersion { hash: string; fetchedAt: number; textGz: Blob; flags: Flag[]; }
export interface WatchedSite {
  origin: string; title: string; acceptedAt?: number; watchedSince: number;
  docs: { url: string; type: DocType; versions: WatchedDocVersion[] }[];   // newest first, max 3
  lastCheckedAt?: number; unreadChanges: number;
}
export interface TermsChange {
  id: string; origin: string; docUrl: string; detectedAt: number;
  direction: "worse" | "better" | "neutral" | "unknown";
  summary: string; addedFlags: Flag[]; removedFlags: Flag[]; severityChanges: { id: string; from: Severity; to: Severity }[];
  diff: { type: "added" | "removed" | "same"; text: string }[];
  read: boolean;
}

export interface Reminder { id: string; origin: string; title: string; note?: string; when: number; flagId?: string; done: boolean; }

export interface Settings {
  showChip: boolean; autoAnalyze: boolean; autoAi: boolean;
  gateCheckboxes: boolean; gateClickwrap: boolean; gateLevel: Severity; maxDocs: number;
  aiEnabled: boolean; provider: "anthropic" | "openai" | "openrouter" | "ollama" | "custom";
  apiKey: string; baseUrl: string; model: string; profile: string; concurrency: number;
  watchFrequency: "daily" | "weekly" | "off"; notifyOn: "any" | "worse";
  highRiskNotify: boolean; weeklyDigest: boolean; quietHours?: { start: string; end: string };
  schemaVersion: number;
}
```

### 6.1 Message protocol
| Message | From → To | Payload / response |
|---|---|---|
| `PAGE_SCAN` | content → bg | `PageScan` |
| `ANALYZE_TAB` | content or panel → bg | `{tabId?, force?, ai?}` |
| `ADD_URL` | panel → bg | `{tabId, url}` |
| `OPEN_PANEL` | content → bg | → `{ok}` (call `sidePanel.open` synchronously) |
| `GET_STATE` | panel → bg | `{tabId}` → `{scan, result}` |
| `STATE_UPDATE` | bg → panel | `{tabId, state}` |
| `ANALYSIS_UPDATE` | bg → content | `{result}` |
| `RECORD_ACCEPTANCE` | content or panel → bg | `{tabId}` → creates or updates a `WatchedSite` |
| `WATCH_SITE` / `UNWATCH_SITE` | panel → bg | `{origin}` |
| `CHECK_NOW` | panel → bg | `{origin?}` (runs change detection now) |
| `GET_CHANGES` / `MARK_CHANGE_READ` | panel → bg | |
| `CREATE_REMINDER` / `DELETE_REMINDER` / `GET_REMINDERS` | panel → bg | `Reminder` |
| `TEST_AI` | options → bg | `{settings}` → `{ok, error?}` |
| `PARSE_HTML` / `PARSE_PDF` | bg → offscreen | `{html,url}` / `{bytes}` → `{title,text}` |

### 6.2 Storage layout
- `chrome.storage.local`: `settings`, `history[]` (max 200), `analysis:<hash>` (cache, LRU of 100), `reminders[]`, `changes[]` (max 100), `watch:index` (list of origins).
- **IndexedDB** (`fineprint` database): `docs` store (cached fetches, 7-day TTL), `watched` store (`WatchedSite` with gzipped versions).
- `chrome.storage.session`: tab state `tab:<id>`, because the service worker can be killed at any time.

---

## 7. Lessons from the JS prototype (keep these)
1. **No `DOMParser` in the service worker.** Use an offscreen document.
2. **Checkbox click timing**: when the input itself is the target, `.checked` has already changed in a capture listener (see §4.5).
3. **Don't call `chrome.storage.local.get(null)` from the content script.** Caches make it huge. Store settings under a single `settings` key.
4. **Helper tabs** opened to render JavaScript pages run the content script too. Ignore their scans, or they trigger analyses in a loop.
5. Prefer `<all_urls>` and fetch terms from the background. Content-script fetches are bound by the page's CORS rules.
6. **Ollama** returns 403 for extension origins unless started with `OLLAMA_ORIGINS=chrome-extension://*`. Show that hint in the error.
7. **Anthropic from the browser** needs the header `anthropic-dangerous-direct-browser-access: true`.
8. Keep the service worker alive during long AI calls with an open `runtime.connect` port from the side panel, plus a ping every 20 s.
9. `sidePanel.open()` must be called inside the user-gesture message handler. Fall back to a toast saying "click the toolbar icon".
10. Branded Chrome 137+ ignores `--load-extension`. For end-to-end tests, use **Chrome for Testing / Chromium** with Puppeteer's `enableExtensions` or Playwright's `launchPersistentContext` and the `--load-extension` arguments.
11. Rule false positives: always add `unless` negations ("do not sell", "end-to-end").
12. Cookie and generic "legal" links should only be read if fewer than 2 core documents are found.

---

## 8. Privacy and security
- No telemetry and no backend. All data stays in local storage and IndexedDB on the device.
- The API key is stored in `chrome.storage.local` (never synced) and masked in the UI.
- Only the legal text and your profile note go to the AI provider. Say this in the settings.
- **Prompt injection**: wrap documents in `<excerpt>` tags and tell the model to ignore instructions inside them. Validate all output with Zod, and render all text escaped. **Never use `innerHTML` with model output without escaping.** In React that's the default, so never use `dangerouslySetInnerHTML`.
- Fetch with `credentials: "omit"` so no cookies are sent to terms pages.
- Content-script UI lives in a closed or open shadow root, so the page can't restyle it.
- Never read or send form fields from the page.

## 9. Performance budgets
- Content-script bundle under 40 KB minified. Scanning under 15 ms on a typical page.
- Offline report under 1 s after the documents are fetched.
- AI report under 30 s for about 60k characters with a hosted model.
- Change detection runs at most 10 documents per alarm, with jitter, and pauses while the device is offline.

## 10. Testing and acceptance criteria
**Unit (Vitest)**
- Each rule has at least one positive fixture sentence and one negative sentence (the `unless` case).
- `score()`: known inputs map to known verdicts.
- `extract()` on fixtures: headings and paragraphs are kept, and nav and footer are removed.
- `chunkText()` respects paragraph boundaries and size limits.
- LLM parsing: handles code fences, prose around the JSON, invalid JSON (retry), and Zod failures.
- Quote verification: a verbatim quote counts as verified, a paraphrase doesn't.
- Diff and cosmetic filter: a change only to "Last updated" is ignored; a new arbitration paragraph is detected as a new high flag.

**End to end (Playwright with Chromium + the extension loaded, a local fixture server and the mock LLM)**
- [ ] The checkbox sign-up fixture shows the chip with a high-risk verdict within 5 s.
- [ ] Clicking the checkbox shows the gate and leaves the box unticked. **Accept anyway** ticks it and records the acceptance.
- [ ] Clicking the label behaves the same as clicking the checkbox.
- [ ] The clickwrap fixture is detected (chip shown, no gate by default).
- [ ] The cookie-banner fixture shows **no** chip.
- [ ] A sign-up modal injected into a single-page app is detected after it appears.
- [ ] AI mode with the mock gives `mode: "ai"`, the mock summary is shown, and a paraphrased mock quote shows "quote unverified".
- [ ] Watch flow: accept terms-v1, swap the server to terms-v2, trigger `CHECK_NOW`, and a notification is created with `direction: "worse"`, plus a new flag in the Changes view.
- [ ] Reminder: creating one with `when = now + 1 min` fires a notification (use a fake clock or a shortened alarm in test mode).
- [ ] The PDF terms fixture is extracted and analysed.

## 11. Milestones
| # | Milestone | Contents |
|---|---|---|
| M1 | Scaffold | WXT + TS strict + React + Tailwind + ESLint + Vitest + Playwright, typed messages, settings with Zod |
| M2 | Core port | patterns, extract, rules, score, fetchDoc (offscreen + helper tab), analysis pipeline, badge |
| M3 | UI | content chip + gate, side panel report, settings page |
| M4 | AI | providers, prompts, Zod schemas, map/reduce, quote checks, cache, Test connection |
| M5 | Alerts | watchlist, alarms, diff, cosmetic filter, change notifications and Changes view, reminders, high-risk notification, digest |
| M6 | Extras | PDF support, history page, export and import, new rules |
| M7 | Hardening | full test suite green, performance budgets, README, store listing assets, privacy policy |

## 12. Future (v2+)
- Firefox build (WXT supports it).
- Community "known site" reports: optional and anonymous, sharing only hashes and verdicts.
- Cookie banner assistant that picks the most private option automatically.
- A clause-comparison view: "how this compares to the average for this industry".
- A mobile companion through a share sheet, so you can paste a terms URL from your phone.
- Advice on local consumer law by country (Nigeria's NDPA, GDPR, CCPA).