# Fineprint: a watchdog for terms and conditions (Chrome extension)

Fineprint reads the terms of service, privacy policies, EULAs and subscription terms that a site asks you to accept. It flags the clauses that could hurt you later, and it pauses you **before** you tick "I agree".

- **Free offline check.** 26 built-in rules catch the usual traps instantly: forced arbitration, class-action waivers, auto-renewal, free trials that turn into paid plans, no refunds, selling or sharing your data, AI training on your content, perpetual licences to your uploads, account termination at any time, indemnity and more. You don't need an API key.
- **Optional AI review.** The AI goes through the documents clause by clause. Each flag says what the clause means, how it could affect *you* in the long run, and what you can do about it. Each one is also marked *common* or *unusual*. The AI must quote the exact wording, and Fineprint checks every quote against the document. A quote it can't find gets the label **quote unverified**.
- **Pause before agreeing.** If the risk is above the level you set, ticking an "I agree" box opens a summary first. You can then choose **Full report** or **Accept anyway**.
- **Side panel report.** Shows a risk score, a short summary, filters by severity, the flags grouped by category, things you can switch off, points in your favour, and a "Show it in the document" link. That link jumps straight to the clause using Chrome's text highlight.
- **Saved results.** Reports are cached on your device, so a site you've already checked opens instantly.

> Fineprint helps you read. It is not legal advice.

---

## Install (about 1 minute)

1. Unzip `fineprint.zip`.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `fineprint` folder (the one that contains `manifest.json`).
4. The settings page opens. Add a sentence about yourself and, if you want it, set up AI review.
5. Pin the Fineprint icon. Clicking the icon opens the side panel.

It also works in Edge, Brave and Arc, which all run on Chromium.

## AI providers (free options included)

| Provider | Cost | Notes |
|---|---|---|
| **Ollama** (local) | Free and private | `ollama pull llama3.1:8b`, then start it with `OLLAMA_ORIGINS=chrome-extension://* ollama serve`. If you skip `OLLAMA_ORIGINS`, Ollama blocks the extension with a 403. |
| **OpenRouter** | Free models available | Create a key and pick a model ending in `:free` (see openrouter.ai/models?q=free). Free model names change often, so put the current one in **Model**. |
| **Anthropic** | Paid | Default model `claude-haiku-5-5`, which is cheap and good at this. Use Sonnet for more thorough reviews. |
| **OpenAI** / any OpenAI-compatible API | Varies | Works with LM Studio, Groq, Together and similar. Base URL ends in `/v1`. |

Use **Test connection** in the settings to check your setup.

What gets sent to the provider: only the text of the legal documents plus your "About you" note. Settings and the API key are stored in `chrome.storage.local` on your device and are never synced.

---

## How it works

```
page loads
  └─ content.js ── finds legal links + "I agree" controls, and checks whether this page IS a legal document
        │  PAGE_SCAN
        ▼
  background.js (service worker)
        ├─ picks the best docs (links next to the "I agree" box come first; cookie pages last)
        ├─ fetch() each doc ──► offscreen.html parses the HTML (service workers have no DOMParser)
        │     └─ less than 1,500 characters? It's probably rendered by JS, so load it in a hidden background tab and read the real DOM
        ├─ rules.js  → instant flags + score      ──► sent to the chip, the "I agree" pause and the side panel
        └─ llm.js    → map: each ~18k-char chunk → JSON flags (quotes checked)
                       reduce: all flags → score, verdict, summary, opt-outs
                       merge with rule flags (skips rule flags the AI already covered)
        └─ caches docs (7 days) + the full analysis (keyed by text hash + model) + history
```

### Files

```
manifest.json              MV3 manifest
src/background.js          state per tab, fetching, running the analysis, caching, toolbar badge
src/llm.js                 provider adapters, chunking, prompts, JSON parsing, quote checks
src/shared/rules.js        offline rules (easy to extend: add an object to RULES)
src/shared/patterns.js     regexes for legal links, agree controls and legal-sounding text
src/shared/extract.js      HTML → clean text with paragraph breaks
src/content/content.js     detection, chip, "I agree" pause (UI in shadow DOM so the page's CSS can't break it)
src/sidepanel/*            full report
src/options/*              settings
src/offscreen/*            HTML parsing for the service worker
```

### Adding a rule

```js
{
  id: "data-export-fee", category: "Money", severity: "medium",
  title: "Charges to export your data",
  patterns: [/\bfee\b.{0,60}\b(export|download)\b.{0,30}\bdata\b/i],
  unless: /\bfree\s+of\s+charge\b/i,          // optional: skip sentences that also match this
  plain: "...", longTerm: "...", action: "...",
}
```

## Debugging tips

- Service worker logs: `chrome://extensions` → Fineprint → **service worker**.
- Open the report for a specific tab in a normal tab: `chrome-extension://<id>/src/sidepanel/sidepanel.html?tab=<tabId>`.
- **Clear saved reports** in the settings removes cached docs and analyses, so the next check runs from scratch.

## Known limitations / next steps

- **PDF terms** are skipped. Possible fix: add `pdf.js` to the offscreen document.
- **Terms inside iframes or modals on another origin** are only found if the link is in the main page.
- The "I agree" pause covers **checkboxes**. Clickwrap buttons ("By signing up you agree…") are detected and analysed but not paused, because intercepting submit buttons breaks too many sites.
- **Watching for changes in the terms.** Store the text hash per site and alert when it changes.
- **Cookie banners** are ignored on purpose. They could be a separate feature.
- **Porting to TypeScript.** The code is plain JS with no build step, so you can load it straight away. It maps cleanly onto WXT or Plasmo if you want TS and hot reload.
