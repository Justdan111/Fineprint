# Changelog

## 1.0.0 (2026-12-21)

A rewrite of the 0.1 prototype in strict TypeScript on WXT (Manifest V3), with alerts as a new core feature.

### Added

- **Detection** of "I agree" checkboxes (input or label clicks), clickwrap buttons, legal pages and sign-up modals in single-page apps. Cookie banners are ignored. Scanning takes under 15 ms.
- **Offline rules engine**: 32 rules across disputes, your data, your content, money, their power and liability. Each has plain-language, long-run and "what you can do" text, and positive and negative test sentences. New in 1.0: data-export fees, minimum terms, third-party terms, children's data, data location, and marketing opt-in by default.
- **Document reading**: HTML through an offscreen DOMParser, PDF through pdf.js, and a same-site helper tab for pages built with JavaScript. You can also paste a link.
- **"Before you agree" gate** with a configurable threshold, **Accept anyway** and acceptance records. Optional gating of clickwrap buttons.
- **Side panel report**: score ring, verdict, severity filters, flags grouped by category, "Show it in the document" text-fragment links, opt-outs, things in your favour, documents read, and a cost guard for very long AI runs.
- **Optional AI review**: Anthropic, OpenAI, OpenRouter, Ollama and custom OpenAI-compatible endpoints. Map/reduce over ~18k-character chunks, Zod-validated output with one retry, quote verification, merging with the rule flags, caching and **Test connection**.
- **Alerts**: watchlist with gzipped versions in IndexedDB; daily or weekly checks with jitter and offline retry; a cosmetic-change filter; paragraph and word diffs; rule-flag deltas; optional AI "better or worse" review of only the changed paragraphs; notifications that open the Changes view; an unread badge.
- **Reminders** for free trials, renewals and price changes, with edit and delete. Optional **high-risk sign-up** notifications, a **weekly digest**, and **quiet hours**.
- **History** (200 sites, saved reports), plus **export and import** of your data.

### Security

- Page and model text is only rendered as text: no `innerHTML` or `dangerouslySetInnerHTML`, enforced by lint.
- Document fetches never send cookies. Links to private networks are skipped unless you're on one, and redirects are re-checked.
- Documents reach the model inside a fenced, untrusted `<excerpt>`. The AI can raise the risk but never lower it below the offline check, for both reports and change alerts.
- Exports never include the API key, and imports never change the AI connection.
- Messages that change user data are accepted only from the extension's own pages. The on-page UI uses a closed shadow root and acts only on real clicks.

### Changed from 0.1

- One settings key with Zod validation and migration.
- Typed message protocol shared by every part of the extension.
- The side panel opens inside the user's click, and a keep-alive port covers long AI runs.
