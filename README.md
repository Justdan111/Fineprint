# Fineprint

A Chrome extension that reads terms of service, privacy policies, EULAs and subscription terms before you accept them. It points out the clauses that could cost you later. It pauses you before you tick "I agree". And it tells you when terms you accepted change.

It's free and works offline: 32 built-in rules run on your device with no account and no API key. If you want a deeper read, you can add an AI review using Anthropic, OpenAI, OpenRouter (which has free models), Ollama on your own machine, or any OpenAI-compatible endpoint.

Fineprint is a reading aid, not legal advice.

| Chip                               | Before you agree                   | Report                                                   | AI review                                | Changes                                  |
| ---------------------------------- | ---------------------------------- | -------------------------------------------------------- | ---------------------------------------- | ---------------------------------------- |
| ![chip](docs/screenshots/chip.png) | ![gate](docs/screenshots/gate.png) | ![report](docs/screenshots/sidepanel-rules-filtered.png) | ![ai](docs/screenshots/sidepanel-ai.png) | ![changes](docs/screenshots/changes.png) |

## Setup

You need Node 22+, pnpm 10 and Chrome 116+.

```sh
pnpm install          # also runs `wxt prepare`
pnpm dev              # opens Chrome with the extension loaded and hot reload
pnpm build            # production build in .output/chrome-mv3
pnpm zip              # .output/fineprint-1.0.0-chrome.zip, for the Chrome Web Store
```

To load a build by hand, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and choose `.output/chrome-mv3`. The settings page opens on first install.

## What it does

- **Detection.** On any page with an "I agree" checkbox, a "By signing up you agree" button, or a legal document, a small chip appears. Cookie banners are ignored.
- **Offline check.** Fineprint fetches the linked terms (HTML or PDF) and runs its rules. You get a 0–100 risk score, a verdict, and each flagged clause with its plain meaning, what it means in the long run, what you can do about it, and the exact wording, with a link that jumps to that wording in the document.
- **Before you agree.** If the risk reaches your chosen level (some risk or higher, by default), ticking the box opens a pause screen first. **Accept anyway** ticks it for you and records that you accepted.
- **AI review (optional).** It reads the documents in chunks and adds clauses the rules don't know. It checks every quote against the document and marks quotes it can't find as "Quote unverified". The AI can raise the risk score but never lower it below the offline check.
- **Alerts.** Accepting a site's terms (or pressing **Watch this site**) saves a copy. A daily or weekly check re-reads it. Cosmetic edits like dates and "Last updated" lines are ignored. A real change gets a notification such as "Streamly updated its Terms. ⚠ Worse for you: new forced arbitration." It opens a word-level diff with new and removed clauses marked.
- **Reminders.** Free-trial, auto-renewal and price-change clauses get a **Remind me** button. Fineprint reminds you the day before the trial ends or the plan renews.
- **High-risk sign-up and weekly digest notifications.** Both are optional and off by default. You can also set quiet hours.
- **History, export and import.** Exports never include your API key. Imports never change your AI connection.

## AI providers

AI is off until you turn it on in **Settings → AI review**. Only the text of the legal documents and your "About you" note are sent, and only to the provider you choose. Use **Test connection** to check your setup.

| Provider   | Base URL (default)                                           | Key                     | Default model                                                                                                      |
| ---------- | ------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Anthropic  | `https://api.anthropic.com`                                  | required                | `claude-haiku-5-5`                                                                                                 |
| OpenAI     | `https://api.openai.com/v1`                                  | required                | `gpt-5-mini`                                                                                                       |
| OpenRouter | `https://openrouter.ai/api/v1`                               | required (free account) | a `:free` model. Free model names change often, so check openrouter.ai/models and paste the current one into Model |
| Ollama     | `http://localhost:11434/v1`                                  | none                    | `llama3.1:8b`                                                                                                      |
| Custom     | any OpenAI-compatible `/v1` URL (LM Studio, Groq, Together…) | optional                | required                                                                                                           |

Anthropic is called directly from the browser with the `anthropic-dangerous-direct-browser-access: true` header. Your key stays in `chrome.storage.local` on this device.

### Ollama: allow the extension's origin

Ollama refuses requests from browser extensions unless you allow their origin. Fineprint shows this hint whenever Ollama answers with a 403.

```sh
# macOS / Linux, for this session
OLLAMA_ORIGINS="chrome-extension://*" ollama serve

# macOS app: set it once, then restart Ollama
launchctl setenv OLLAMA_ORIGINS "chrome-extension://*"

# Windows (PowerShell): set it for your user, then restart Ollama
[Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "chrome-extension://*", "User")
```

Then pull a model (`ollama pull llama3.1:8b`), choose **Ollama** in Settings, and click **Test connection**.

## Architecture

```
src/
├─ entrypoints/
│  ├─ background/   orchestration: tab state, analysis, alarms, notifications, badge
│  ├─ content/      detection, chip and gate (plain TS in a shadow root, < 40 KB)
│  ├─ sidepanel/    React report, Changes, Reminders, History
│  ├─ options/      React settings page
│  ├─ offscreen/    DOMParser and pdf.js (service workers have neither)
│  └─ extractor.ts  injected into helper tabs to read pages built with JavaScript
├─ core/            pure TypeScript, no chrome.* (unit-tested in Node)
│  ├─ types.ts, schemas.ts, messages.ts, settings.ts, storage.ts, db.ts
│  ├─ patterns.ts, detect.ts, extract.ts, pickDocs.ts, fetchDoc.ts, pdf.ts
│  ├─ rules/        32 rules in six category files
│  ├─ score.ts, analyze.ts, chip.ts, gate.ts, exportData.ts, reminders.ts
│  ├─ llm/          providers, prompts, schemas, chunking, map/reduce, diff review
│  ├─ watch/        watchlist, change check, cosmetic filter, diff
│  └─ util/         hash, gzip, pool, text fragments, time, URL safety
└─ adapters/        the chrome.* side: typed messaging, storage, offscreen, helper tab
```

**Data flow.**

1. The content script scans the page and sends `PAGE_SCAN`.
2. The background picks the legal links, fetches them with `credentials: "omit"`, and parses them in the offscreen document. Pages built with JavaScript fall back to a short-lived helper tab, used only for same-site or pasted links.
3. The rules run and the result is published at once, so the chip and gate can act.
4. The AI review, if on, runs the map step in a pool of 2, then the reduce step, and the result is published again.
5. The result is cached and added to history.

**Messaging.** Each message is declared once in `core/messages.ts` with Zod schemas for its request and response. `send()` and `handle()` take that same declaration, so senders and handlers can't drift apart. Payloads are validated on arrival, and replies are validated on the way back. Messages that change user data only work from Fineprint's own pages.

**Storage.** Settings live under one `settings` key in `chrome.storage.local`, alongside history (200 entries), cached reports (100) and reminders. Tab state is kept in `chrome.storage.session`. Fetched documents and the watchlist, with its gzipped versions, are in IndexedDB.

**Security.** Page and model text is only ever rendered as text: React escaping plus a lint rule that bans `dangerouslySetInnerHTML`, `innerHTML` and `insertAdjacentHTML`. Documents go to the model inside `<excerpt>` tags, with instructions to treat them as untrusted. Model output is validated with Zod. Links that point to private networks are skipped unless you're on a private network yourself, and redirects are re-checked. Form fields are never read. [PLAN.md](PLAN.md) records each decision and why.

## Adding a rule

1. Pick the category file in `src/core/rules/`: `disputes`, `data`, `content`, `money`, `power` or `liability`.
2. Add an entry with a stable `id`. Change detection compares rules by id, so never reuse or rename one.

   ```ts
   {
     id: "unilateral-fees",
     category: "Money",
     severity: "medium",
     title: "They can add new fees",
     patterns: [/\bmay\s+(introduce|add|charge)\s+(new\s+)?fees?\b/i],
     unless: /\bwill\s+not\s+(introduce|add)\s+(new\s+)?fees?\b/i, // skip the reassuring version
     plain: "They can start charging for things that are free today.",
     longTerm: "A service you rely on can get more expensive without a new agreement.",
     action: "Check how much notice they must give, and how to cancel before a fee applies.",
     examples: {
       match: ["We may introduce new fees for premium features at any time."],
       noMatch: ["We will not introduce new fees without your consent."],
     },
   },
   ```

3. `pnpm test` runs every rule's `match` and `noMatch` sentences automatically. It also checks that every rule fires somewhere in the aggressive fixtures and that the fair fixture stays low risk, so add a matching sentence to `tests/fixtures/terms-aggressive.html` if needed.
4. If the change alters results, bump `RULES_VERSION` in `src/core/rules/index.ts`, so cached reports are recomputed.

## Running tests

```sh
pnpm typecheck && pnpm lint && pnpm test   # strict TS, ESLint + Prettier, ~270 Vitest unit tests
pnpm size                                  # content script must stay under 40 KB minified
pnpm e2e                                   # test build + Playwright with the extension loaded
```

- `pnpm e2e` builds `.output/chrome-mv3-test`, where `__FP_TEST__` is on. That build exposes a test hook (raised notifications, firing alarms on demand, pretending to be offline). It loads the extension into Playwright's Chromium with `--load-extension`; branded Chrome 137+ ignores that flag.
- Playwright starts two local servers. One is the fixture server on port 4317; `/__set?watched=v2` swaps the watched terms to a new version. The other is the **mock LLM** on port 4318: an OpenAI-compatible endpoint with canned map, reduce and diff replies, including one deliberately paraphrased quote. End-to-end tests never use a real key.
- E2E runs save screenshots to `docs/screenshots/`. Set `HEADED=1` to watch them run.
- To run the servers by hand: `pnpm fixtures`, `pnpm mock-llm`.

CI (`.github/workflows/ci.yml`) runs all of the above on every push and pull request.

## Known limitations

- **Sites that need a login or an app to show their terms.** Fineprint fetches anonymously (`credentials: "omit"`), so it never sees terms behind a login. Paste the link, or open the document and check it there.
- **Pages built with JavaScript.** These need a helper tab, and Fineprint only opens one for same-site or pasted links. Background change checks never open tabs, so terms that only appear with JavaScript can't be re-checked for changes; the check records an error instead.
- **Scanned PDFs.** Image-only PDFs have no text to read (there's no OCR).
- **The rules are English patterns.** Terms in other languages get few or no offline flags; the AI review copes better.
- **Free AI models are inconsistent.** Smaller models paraphrase quotes (Fineprint marks them unverified), miss clauses, or reply with broken JSON (retried once, then the offline check stands). OpenRouter's free model list changes often.
- **Notification clicks.** Chrome doesn't always treat a notification click as the user gesture the side panel needs. When it doesn't, the Changes view opens in a tab.
- **Change checks** read at most 10 documents per run and pause while you're offline. A long watchlist takes a few runs to cover.
- **Not legal advice.** The score is a heuristic for reading attention, not a legal judgement.

## Privacy

See [PRIVACY.md](PRIVACY.md). In short: no account, no telemetry, no servers of ours. Everything stays on your device unless you turn on an AI provider.

## Licence

MIT. See [LICENSE](LICENSE).
