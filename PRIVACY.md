# Fineprint privacy policy

_Effective 21 December 2026, version 1.0.0_

Fineprint is a browser extension that reads legal documents (terms of service, privacy policies, licences, subscription terms) so you can see what you're agreeing to. This policy explains what it handles and where that goes.

## The short version

- Fineprint has **no servers, no accounts, no analytics and no telemetry**. Its developer never receives anything.
- Everything it stores stays **on your device**, in your browser's extension storage.
- If you turn on the optional AI review, the **text of the legal documents** and your **"About you" note** are sent to the AI provider _you_ choose. Nothing else is sent.

## What Fineprint reads

- **Pages you visit**, to spot "I agree" checkboxes, sign-up buttons, links to legal documents, and pages that are themselves legal documents. This happens inside your browser.
- **Legal documents** linked from those pages, which it downloads to analyse. These requests send **no cookies or login details** (`credentials: "omit"`), so sites can't tie them to your account.
- Fineprint **never reads or stores what you type into forms**: no names, emails, passwords or payment details.

## What it stores on your device

| Data                                                                           | Where                                                  | How long                                              |
| ------------------------------------------------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------- |
| Settings, including your API key if you add one                                | `chrome.storage.local` (never synced to other devices) | Until you change them or remove the extension         |
| History of sites checked (host, page title, score, date, whether you accepted) | `chrome.storage.local`                                 | Last 200 sites; delete one or all in History          |
| Saved reports                                                                  | `chrome.storage.local`                                 | Last 100; **Clear saved reports** in Settings         |
| Copies of downloaded legal documents                                           | IndexedDB                                              | 7 days, or until cleared                              |
| Watched sites: the documents' text (compressed) and the clauses found          | IndexedDB                                              | Last 3 versions per document, until you stop watching |
| Detected changes and reminders                                                 | `chrome.storage.local`                                 | Last 100 changes; reminders until you delete them     |
| The current tab's report                                                       | `chrome.storage.session`                               | Until the browser closes                              |

**Export data** in Settings saves your settings (without the API key), history, reminders and detected changes to a file you control. Saved reports, document copies and the watchlist stay in the browser. Removing the extension deletes all of it.

## What leaves your device

1. **Requests for legal documents**, to the sites that host them, without cookies. Watched documents are re-downloaded on the schedule you choose (daily, weekly or never).
2. **Only if you turn on AI review:** the document text (for change alerts, only the changed paragraphs), your "About you" note, and your API key as authentication go to the provider you configure. That's Anthropic, OpenAI, OpenRouter, a custom endpoint, or Ollama, which runs on your own computer, so nothing leaves it. What the provider does with that data is governed by **their** privacy policy and terms. Fineprint tells the model to treat document text as untrusted data.

Fineprint sends nothing to its developer or to any third party, and has no advertising or tracking of any kind.

## Permissions and why they're needed

- **Read and change data on all websites** (`<all_urls>`): to detect sign-up pages wherever they appear, and to download the legal documents they link to.
- **storage, unlimitedStorage**: to keep settings, history and watched documents on your device.
- **sidePanel**: to show the report beside the page.
- **offscreen**: to parse HTML and PDF documents (background workers can't).
- **scripting, tabs**: to read legal pages that are built with JavaScript, using a short-lived background tab that's closed straight away, and to know which tab a report belongs to.
- **alarms, notifications**: for change checks, reminders and the optional digest.

## Children

Fineprint isn't directed at children and collects nothing about anyone.

## Changes to this policy

Any change will be listed in [CHANGELOG.md](CHANGELOG.md) with a new effective date.

## Contact

Questions or concerns: open an issue in the project's repository.
