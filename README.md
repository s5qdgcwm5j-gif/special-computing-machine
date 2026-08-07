# Marginalia

A one-deck-per-language reading app: pull in a real news passage (or paste
your own text) in the language you're learning, tap any word to translate
and save it, then review saved words with a Leitner-box spaced-repetition
schedule.

## Getting started

```bash
npm install
npm run dev
```

## Notes on the environment this expects

- **Storage.** The app persists settings and vocabulary through a
  `window.storage.get/set` bridge, matching the Claude Artifacts runtime.
  Outside that host, `src/storagePolyfill.js` backs it with `localStorage`
  so the app still works standalone.
- **Translation & passage generation.** `src/Marginalia.jsx` calls
  `https://api.anthropic.com/v1/messages` directly from the browser with no
  API key header. That only works behind a host/proxy that injects
  authentication (again, as in the Claude Artifacts runtime). To run this
  standalone against the real Anthropic API, add a small server-side proxy
  that attaches your API key and forwards requests, and point the app at it.
