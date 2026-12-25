# AGENTS.md — دليل تطوير MUSASHI BOT لأي ذكاء اصطناعي

> **بالعربي:** هذا الملف يشرح المشروع لأي مساعد برمجي (Claude Code، Codex، Cursor، Gemini CLI، Copilot، إلخ).
> اقرأه أولاً، ثم اتبع الأوامر والاصطلاحات أدناه. لا ترفع `.env` أو `session/` أو قواعد البيانات إلى Git.

---

## 1. What this project is

**MUSASHI BOT** is an Arabic-first WhatsApp bot built on **Baileys**
(`@whiskeysockets/baileys`), exposed through a vendored client in
`core/meowsab.js`. It is a **Node.js ESM** project (`"type": "module"`).

- Node.js **>= 22.12.0** (the start script uses `--env-file-if-exists`).
- Entry point: `index.js`.
- Sub-bot manager: `sub.js`.
- Config: `.env` (never committed) → `core/loadEnv.js` → `core/config.js`.
- Persistence: `core/UltraDB.js` plus JSON state under `state/`.
- ~200 command modules under `modules/<category>/`.

## 2. Setup

```bash
cp .env.example .env        # then fill BOT_PHONE_NUMBER, OWNER_*, API keys
npm install
npm run check               # syntax + command audit
npm test                    # node:test suites
npm start                   # starts the bot (reads .env)
```

- `.env` is **never tracked** — it is ignored by Git. Create your local copy
  with `cp .env.example .env` and fill in your own keys. If any key was ever
  committed or shared, rotate it immediately (Gemini, Groq, OpenRouter, Hugging
  Face, OpenAI, Fish Audio…).
- `session/`, `sub/`, `tmp/`, `backups/`, `node_modules/`, `database*.json`
  and `*.log` are ignored as well.
- The bot pairs with WhatsApp by scanning a QR / pairing code on first run.

## 3. Layout

```text
index.js              startup, WhatsApp event wiring, lifecycle
config.js             re-exports core/config.js + BOT_CONFIG (prefixes, modulesPath)
sub.js                sub-bot manager
core/                 runtime: meowsab client, config, control/access, UltraDB,
                      feature gates, limits, anti-bot, anti-spam, roles, theme,
                      Arabic normalisation, dashboard, design system
lib/                  helpers: AI/LLM, downloaders, ffmpeg, STT, subtitles,
                      Moviebox, PDF, PPT, networking
modules/<category>/   command modules (admin, ai, auto, bank, documents,
                      downloads, duels, gacha, games, group, islamic, movies,
                      owner, quests, samurai, search, stealth, sticker, subs,
                      system, tools, voices)
state/                small JSON state files
assets/ fonts/        media and fonts used by replies/rendering
scripts/              check-syntax.js, check-commands.js, run-tests.js
test/                 node:test suites
docs/                 command reference, audits, fixes log
```

## 4. How to add or change a command

A module is a single file in `modules/<category>/` exporting a default handler:

```js
const handler = async (m, { conn, args, command, prefix, isOwner, isAdmin }) => {
  await m.reply("...");
};

handler.command = ["اسم_الأمر", "alias2"]; // Arabic names + aliases
handler.category = "tools";
handler.usage = ["اسم_الأمر"];
handler.desc = "وصف قصير";

export default handler;
```

- The client loads every file under `BOT_CONFIG.modulesPath` (`./modules`).
- Prefixes are `.`, `/`, `!`; Arabic text is normalised by
  `core/normalizeArabic.js`, with aliases registered in `core/arabicAliases.js`.
- Reuse existing helpers before writing new ones: `core/theme.js` (identity,
  media, styling), `core/design/*` (cards/palette/console), `core/control.js`
  (access/roles), `core/features.js` + `modules/auto/01-feature-gate.js`
  (per-group feature toggles), `lib/*` (AI, downloads, media).
- Keep command names Arabic-first and UI text consistent with the existing
  box-drawing style. Do not rename existing commands without aliases.

## 5. Conventions & guardrails

- **Secrets:** read them from `process.env` only. Never hardcode API keys,
  tokens, phone numbers for new instances, or session data.
- **Owner identity:** `core/theme.js` intentionally holds the current instance
  owner (`CURRENT_INSTANCE_OWNER`, `DEVELOPER`) and falls back to it when env
  vars are absent. Treat it as configuration, not a place for new secrets.
- **Testing:** every change must keep `npm run check` and `npm test` green.
  Tests use `node:test`; add a focused test under `test/` when you add
  non-trivial logic.
- **Style:** match the surrounding file (2-space indent for modules, existing
  Arabic copy, ESM imports). Avoid new dependencies unless necessary; if you
  add one, update `package.json` and explain why.
- **State:** do not commit runtime databases, sessions, or generated media.
- **Docs:** when adding user-facing commands, update `docs/COMMANDS.md` if it
  is generated/maintained for that category.

## 6. Useful commands

| Command | Purpose |
| --- | --- |
| `npm run check` | syntax check + duplicate/broken command audit |
| `npm test` | full test suite (`scripts/run-tests.js`) |
| `node scripts/check-syntax.js` | fast syntax-only pass (no deps needed) |
| `npm start` | run the bot |

## 7. Before committing

Run `node scripts/check-syntax.js` (dependency-free) or `npm run check` when
dependencies are installed. Keep the working tree free of secrets, sessions and
generated data. CI ships in `.github/workflows/check.yml` («فحص واختبار موشي»):
it runs on every pull request and on pushes to `main`/`vibe/*`, sets up Node 22,
copies `.env.example` to `.env` (no secrets), then runs `npm ci`,
`npm run check`, and `npm test`. A green local run is not a green CI run —
check the workflow result on the PR before merging.
