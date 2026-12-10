# toeic-master

Before non-trivial work, follow `~/.agents/institution/core.md` (read it
once if it is not already in context). This repository is an offline-capable
TOEIC vocabulary PWA (React + Vite + Tailwind, IndexedDB via Dexie, Gemini
for word generation and TTS). `README.md` holds architecture and setup.

- App code lives in `src/`; content-generation scripts and their prompts
  live in `scripts/`.
- `news/` holds copyrighted article text for personal use: never commit it.
- `VITE_` variables are bundled into the frontend. Never put a real API key
  in a tracked file; keys go in `.env.local`, which stays untracked.
- Verify with `npm run build`; changes to `src/story.js` also need
  `node scripts/story.test.mjs`.
- User-visible UI changes need screenshots in the PR (canon review card,
  risk 中).
