# Chrome Web Store listing

**Name:** Fineprint: Terms & Conditions Watchdog

**Category:** Productivity. **Language:** English.

**Short description (132 characters max):**
Reads terms and privacy policies before you agree, flags the clauses that can hurt you, and tells you when accepted terms change.

**Detailed description:**

Nobody reads the terms. Fineprint does it for you, right when it matters: on the sign-up page, before you tick "I agree".

What you get:

- A quick risk check of the terms, privacy policy and licence behind any "I agree" box. It's free, works offline and needs no account.
- Each worrying clause in plain English: what it means, what it could mean for you in the long run, and what you can do about it. You get the exact wording too, with a link that jumps to it in the document.
- A pause before you agree to high-risk terms, so the decision is yours and not a reflex.
- Alerts when terms you accepted change, with what's new, what's gone, and whether it's worse for you.
- Reminders before free trials turn into paid plans and subscriptions renew.
- An optional AI review, using your own Anthropic, OpenAI or OpenRouter key, or Ollama running on your computer.

Private by design: no servers, no accounts, no tracking. Everything stays in your browser. With the AI review on, only the legal text goes to the provider you pick.

Fineprint is a reading aid, not legal advice.

**Single purpose:** Help users understand the legal terms they're asked to accept, and notice when those terms change.

**Permission justifications:**

- Host access (all sites): to detect sign-up pages and download the legal documents they link to, without cookies.
- storage, unlimitedStorage: settings, history and the watched documents, all stored locally.
- sidePanel: shows the report beside the page.
- offscreen: parses HTML and PDF documents.
- scripting, tabs: reads legal pages built with JavaScript in a short-lived background tab; knows which tab a report is for.
- alarms, notifications: change checks, reminders and optional digests.

**Data use disclosure:** collects no user data. The optional AI review sends legal document text to the provider the user configures.

**Screenshots (1280×800, in `docs/store/`, regenerate with `pnpm store-assets`):** upload in this order:
1-chip.png, 2-before-you-agree.png, 3-report.png, 4-clause-detail.png, 5-changes.png, 6-settings.png.

**Small promo tile (440×280):** `docs/store/promo-tile-440x280.png`.

The screenshots come from the real extension on a fictional sign-up page (`tests/fixtures/store-signup.html`). The AI text in them is canned by the mock LLM's store mode, written to match what those fixture terms say.

**Privacy policy:** PRIVACY.md (host it at a public URL before submitting).
