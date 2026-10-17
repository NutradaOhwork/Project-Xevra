# Project Xevra

A Discord bot (Xevra) that fixes Thai/English keyboard layout mistakes, reads messages aloud in voice channels, and hosts community tools at [xevradotgpt.onrender.com](https://xevradotgpt.onrender.com).

## What it does

**Keyboard fix** — @mention the bot while replying to a mistyped message, or react with 👁️‍🗨️:

| Typed | Intended | Case |
|---|---|---|
| `l;ylfu8iy[` | `สวัสดีครับ` | English keys, Thai layout active |
| `สวัสดีควัั` | `สวัสดีครับ` | Thai keys, Caps Lock on |
| `สห,ำหำีกำ` | `hello world` | Thai keys, English layout active |

**Commands** (direct @mention, no reply needed):

| Command | Example |
|---|---|
| Dice rolling | `ทอย 2d6+3`, `ทอย 4d6kh3`, `ทอย 3#d20>=15` |
| Coin flip | `ทอยเหรียญ`, `หัวก้อย` |
| Random number | `สุ่ม 1-100`, `สุ่ม 50` |
| Choose | `เลือก A หรือ B หรือ C`, `อะไรดี X Y Z` |
| Slot machine | `slot`, `สล็อต` |

**TTS** — join a voice channel and Xevra reads every message aloud:

```
@Xevra join    — enter your current VC and start reading
@Xevra leave   — stop and disconnect
@Xevra voice   — list available voices
@Xevra voice th th-aoede   — change voice
```

## Setup

```bash
npm install
cp .env.example .env   # fill in BOT_TOKEN and GOOGLE_CREDENTIALS_JSON
npm start
```

Local dev (avoid conflicting with production on Render):
```powershell
$env:PORT=3001; npm start
```

Community access uses Discord OAuth2. Set `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`,
`DISCORD_REDIRECT_URI`, and `COMMUNITY_GUILD_ID` in `.env` (see `.env.example`). Register
the exact redirect URI in the Discord Developer Portal. For local preview on port 3000,
use `http://localhost:3000/auth/discord/callback`; use your deployed HTTPS URL for
production. The Community link checks membership before serving RNC pages.

Google TTS credentials: place `xevra-tts-functions-f5a8e0b7b1f1.json` in the project root, or set `GOOGLE_CREDENTIALS_JSON` env var (stringified JSON).

## Tech Stack

- Node.js 20, Discord.js v14, @discordjs/voice
- Google Cloud Text-to-Speech (Chirp3-HD Sulafat — no FFmpeg needed, OGG_OPUS stream)
- Vanilla HTML/CSS/JS frontend (PWA)
- Deployed on [Render](https://keyboard-fix-bot.onrender.com)
