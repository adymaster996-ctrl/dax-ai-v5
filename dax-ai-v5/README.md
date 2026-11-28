# Dax AI v5 — installable AI chat powered by Gemini

A mobile-friendly, installable chat app with accounts, guest mode and saved chats, powered by Google Gemini (free tier works for chat).

## Requirements

- Node.js 20 or newer
- A free Gemini API key from https://aistudio.google.com/

## Run locally

1. Unzip the project.
2. Copy `.env.example` to `.env` and add your `GEMINI_API_KEY` and a long random `SESSION_SECRET`.
3. Run `npm install`, then `npm start`.
4. Open `http://localhost:3000`.

## Features

- **Accounts and guests:** Log in, Sign up, or Continue as guest. Guests get `GUEST_DAILY_LIMIT` messages a day, accounts get `USER_DAILY_LIMIT`. Passwords are hashed.
- **Saved chats:** accounts save chats on the server (they follow you across devices); guests save them in that browser.
- **Installable:** works as an app on phones and computers (see below).
- **Modes:** All-around (everyday answers, depth matched to the question) and Research (thorough, organized, separates what is established from what is uncertain, and suggests sources to check), Fast (short, straight-to-the-point answers) and Simple (plain words, short, easy to follow).
- **Google Search grounding** for current facts (turn off with `GEMINI_GROUNDING=false` if your model doesn't support it).

## Install it as an app (PWA)

Browsers only allow installing from **HTTPS** (or `localhost`), so deploy it first.

- **Android / Chrome / Edge / desktop:** open the site, then tap **Install app** in the sidebar (or the browser's install icon).
- **iPhone / iPad:** open the site in Safari, tap Share, then **Add to Home Screen**.
- **APK for Android:** once the site is live on HTTPS, paste its link into https://www.pwabuilder.com/ and download the Android package.

## Free tier notes

- Google's free tier has its own daily and per-minute caps, and they can change. When they're hit, the app shows a friendly "try again in a few minutes" message. Keep the daily limits in `.env` modest.
- On the free tier, Google may use your prompts to improve its products, so don't put anything private into the app.

## Deploy

Deploy to a Node.js host that supports environment variables (Render, Railway, Fly.io). Set `GEMINI_API_KEY` and `SESSION_SECRET` in the host's dashboard.

### The + menu

The **+** button at the bottom-left of the message box opens a menu:

- **Scan a photo** (gallery) and **Take a photo** (camera): Dax describes the photo and reads any text in it.
- **Attach a file**: a PDF (up to about 2.8 MB) or a plain text file (txt, md, csv, json, code; up to about 400 KB). Dax reads it and answers about it. With no message it summarizes the file.
- **Research mode**: switches the Mode to Research.
- **Quick actions**: Summarize, Explain simply, Translate and Improve my writing put a starter into the message box for you to finish.

Later messages remember Dax's earlier answer about a photo or file, but not the photo or file itself. Photos and files need the internet.

### Scan a photo

The 📷 button next to the microphone scans a photo: it attaches a photo (from your gallery or camera). The photo is shrunk on your device, sent to Gemini together with your message, and Dax describes or answers questions about it. If you send a photo with no text, Dax describes it and reads out any text it can see.

- The chat keeps only a small thumbnail, not the full photo, so saved chats stay small. Dax sees the photo for that one message; for follow-up questions it remembers its own earlier description.
- A photo counts as one message. Photos need an internet connection.

### Offline mode

Once you've opened the app online once, it can open with no internet (it's an installable PWA). While offline:

- A yellow bar says you're offline.
- Dax answers a few basics on its own: greetings, the time and date, and simple maths like `12 * 7`. Anything else gets a short "ask me again when you're back online".
- Chats you already opened can still be read. New offline messages are saved on your device and sent to your account automatically when the internet returns.
- Gemini answers and voice chat need the internet.

### Voice chat (Talk button)

The 🎙 button next to Send opens a live voice conversation with Gemini (`gemini-3.8-live` by default). Allow microphone access when asked, and use headphones for the best result. When you press End, the spoken conversation is saved into the chat as text.

- Your API key stays on the server; the browser talks to `/api/live`, which relays to Google.
- One voice session counts as one message against the daily limit, and ends after `LIVE_MAX_SECONDS` (300 by default).
- Optional settings in `.env`: `GEMINI_LIVE_MODEL`, `GEMINI_LIVE_VOICE`, `LIVE_MAX_SECONDS`, `GEMINI_LIVE_SEARCH`.
- Needs HTTPS (or localhost) for the microphone, and a host that supports WebSockets (Render, Railway, Fly, etc.).

### Where your chats are saved

Chats are saved **on the device you use** (your browser's local storage), not on Render. Render only runs the AI connection, so a Render restart can't delete your chats.

- **💾 Save all my data** (sidebar, or in Settings) downloads your chats, photo thumbnails and a scrambled copy of your account as a `.json` file. **⬆ Load saved data** loads one back, merging with what's already there. The login page also has **Restore from a backup file**, for a new device or a wiped server. Keep the file private. Use these to move chats between your phone and computer, or to keep a copy.
- Chats are per device and per browser. They are lost if you clear the site's data in your browser, use a private window, or uninstall the app. Save a backup now and then.
- Installing the app to your home screen helps browsers keep the data.
- Each browser stores up to 100 chats.

### Settings menu

The **⚙ Settings** button at the bottom of the sidebar opens a menu with your account, the Gemini connection status, Save/Load backup, Install app, the setup guide and Log out. Tap outside it or press Esc to close it.

### Accounts

Accounts (email + password) are stored on the server, so on Render's free plan they are wiped on restart. After you sign in, this device keeps a scrambled (hashed) copy of your account. If the server forgets it, logging in again with the same email and password restores the account automatically, and your chats (saved on this device) are all still there. This only works on a device you signed in on before; on a new device, sign up again and use Load backup. For solo use, the simplest setup is guest mode: set `ALLOW_SIGNUP=false` and keep `ALLOW_GUEST=true`. To keep accounts permanently, set up a free Postgres database and add its link as `DATABASE_URL` (Neon works). Tables are created automatically, and the startup log says `Storage: Postgres`. Daily limits are kept in memory and reset on restart.

AI output may be incorrect. Verify important facts and calculations.
