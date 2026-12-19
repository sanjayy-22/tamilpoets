# tamilpoets

Interactive full-body standing **9:16** animated portraits (`756 × 1344`) of **Thiruvalluvar** and **Mahakavi Subramania Bharati (Bharathiyar)** powered by **Gemini Live (`gemini-live-1`)** over WebRTC with real-time audio-driven lip sync.

## Features

- Switch between **Thiruvalluvar** and **Bharathiyar** via the **round avatar icons in the top-right corner**, URL (`/?c=thiruvalluvar` / `/?c=bharathiyar`), or `CHARACTER` env var.
- Single floating **mic button** with live connection state (idle dark teal, amber connecting, green live listening, red error pill with exact message).
- First-person in-character voice personas in Tamil and English.
- WebGL layered mesh animation (with CPU fallback): breathing, sway, blinks, gaze tracking, writing with live ink strokes, and spectral lip sync.

## Deploy to Cloudflare Pages (via GitHub)

1. Push this repo to GitHub (`.env` is ignored via `.gitignore` and never committed).
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select `sanjayy-22/tamilpoets`.
3. Build settings:
   - **Framework preset:** `None`
   - **Build command:** *(leave empty)*
   - **Build output directory:** `public`
4. Under **Settings → Variables and Secrets**, add:
   - `GEMINI_API_KEY` *(Secret)* — your [Google AI Studio API key](https://aistudio.google.com/apikey)
   - `GEMINI_VOICE` *(optional)* — `Charon` (default, male) or `Fola`
   - `GEMINI_LANGUAGE` *(optional)* — `auto` (default), `ta`, or `en`
   - `CHARACTER` *(optional)* — `bharathiyar` (default) or `thiruvalluvar`
5. Redeploy so the Pages Functions (`functions/`) pick up the secret.

Direct CLI deploy alternative:
```sh
npx wrangler pages deploy public --project-name tamilpoets
```

## Run locally on Windows

1. Copy [`.env.example`](.env.example) to `.env` and set `GEMINI_API_KEY=`.
2. Run `Start.cmd` (requires Node.js 22+; no `npm install` needed).

## Controls

- **Mic button** or **`Space`** — start/stop live listening.
- **`P`** — play/stop the 12-second silent recitation preview.
- **`M`** — mute/unmute microphone during a live call.
- **`Esc`** — stop the current call or preview.

## Verification

```sh
node verify.mjs
```
