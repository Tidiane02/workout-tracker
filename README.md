# Workout Tracker (v1)

Personal, offline-first workout app built from [WORKOUT_APP_SPEC.md](WORKOUT_APP_SPEC.md).
React + Vite + TypeScript, IndexedDB via Dexie, Recharts. No backend; all data lives on the device.

## Run it

```bash
npm install
npm run dev       # dev server, also reachable from your phone on the same Wi-Fi (http://<pc-ip>:5173)
npm run build     # production build in dist/ (type-checks first)
npm run preview   # serve the build (offline mode / service worker active here)
```

## Put it on your iPhone

The offline service worker needs HTTPS, so host the `dist/` folder on any static host
(Netlify drop, Cloudflare Pages, GitHub Pages — paths are relative, so a sub-folder works).
Open the URL in Safari → Share → **Add to Home Screen**. After the first load it works offline.

Data stays on that device. Use **Program → Data → Export JSON backup** regularly
(and **Import** to restore or move to a new phone).

## Where things are

| Path | What |
|---|---|
| `src/types.ts` | Data model (spec §5) + v2-ready `Profile` / `Readiness` |
| `src/seed.ts` | First-launch program, schedule, milestones and history (spec §8) |
| `src/db.ts` | Dexie database; tables for v2 already declared |
| `src/logic/progression.ts` | Progression rules (spec §6) — pure functions |
| `src/logic/build.ts` | Builds today's session with pre-filled weights (+ rule 7 re-entry) |
| `src/logic/finish.ts` | Finishing a session → applies rules to the template |
| `src/logic/stats.ts` | e1RM, projections to 225, milestones, chart series (spec §7) |
| `src/logic/backup.ts` | JSON export / import |
| `src/screens/*` | Today · Progress · History · Program (schedule, templates, exercises, data) |
| `src/sw-template.js` | Service worker; `vite.config.ts` fills in the file list at build time |
| `scripts/make-icons.mjs` | Regenerates the app icons (`npm run icons`) |

## Notes on behaviour

- Targets live on each template row, so the same exercise in Upper A and Upper B progresses separately.
- Next targets are computed from the weights you actually logged on the working sets.
- Only the first *N* planned sets count toward progression; extra sets are saved but ignored (rule 8).
- A set left unchecked when you finish counts as missed.
- Rule 7 (7+ days off) only changes the pre-filled weights of exercises marked **main lift**; stored targets are untouched.
- Editing a past session in History updates charts but doesn't re-run progression.
