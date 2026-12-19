# tamilpoets

Interactive full-body standing **9:16** animated portraits (`756 × 1344`) of **Thiruvalluvar** and **Mahakavi Subramania Bharati (Bharathiyar)** powered by **Gemini Live (`gemini-live-1`)** over WebRTC with real-time audio-driven lip sync.

## Features

- Switch between **Thiruvalluvar** and **Bharathiyar** via the **round avatar icons in the top-right corner**, URL (`/?c=thiruvalluvar` / `/?c=bharathiyar`), or `CHARACTER` env var.
- Single floating **mic button** with live connection state (idle dark teal, amber connecting, green live listening, red error pill with exact message).
- **Settings (gear button)** to paste your own Gemini API key. It stays in your browser (optionally remembered on this device) and is used for live sessions instead of any server key.
- First-person in-character voice personas in Tamil and English.
- WebGL layered mesh animation (with CPU fallback): breathing, sway, blinks, gaze tracking, writing with live ink strokes, and spectral lip sync.

## Run locally on Windows

1. Copy [`.env.example`](.env.example) to `.env` and set `GEMINI_API_KEY=`, or leave it empty and paste a key into the in-app **Settings** panel.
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
