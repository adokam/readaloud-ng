# ReadAloud NG

Your books, read aloud in a Nigerian voice.

ReadAloud NG is a mobile-first web app that turns a PDF book into an audiobook.
Upload a text-based PDF, press Play, and listen to the whole book read aloud
in a natural Nigerian English male voice — from the first page to the last,
without stopping between sections.

## Voice

- **Provider:** Microsoft Azure AI Speech
- **Voice:** `en-NG-AbeoNeural` — English (Nigeria), male
- **Language:** Proper English with a Nigerian accent. No Pidgin, no slang.

The voice is used for every section of the book. If the voice is unavailable,
the app shows a clear error instead of silently switching to another accent.

## Features

- PDF upload from phone or computer (text extraction runs locally in the
  browser with PDF.js — the PDF file is never uploaded anywhere)
- Continuous audiobook playback: audio is generated chunk by chunk and
  pre-generated while the current section plays, so reading flows from
  start to finish
- Play, Pause, Resume, Stop, Previous / Next section, Rewind / Forward 15s
- Reading speed: 0.75x, 1.0x, 1.25x, 1.5x, 1.75x, 2.0x
- Progress bar, percentage, current page and chapter, elapsed listening time
- Reading position saved locally in IndexedDB — refresh the page and pick up
  where you stopped; re-upload the same book and you are offered a resume
- Optional text panel that highlights the section being read and scrolls
  along with the narration
- Recently opened books
- Installable PWA (app shell cached; audio is never cached)
- Clear errors for scanned PDFs (no extractable text), password-protected
  PDFs and invalid files

## Tech stack

- React + Vite + TypeScript + Tailwind CSS + Lucide icons
- PDF.js (`pdfjs-dist`) for local text extraction
- Azure AI Speech REST API via a Vercel serverless function (`api/speech.ts`)
- IndexedDB (`idb-keyval`) for progress and recent books

## Setup

```bash
npm install
cp .env.example .env
# Edit .env and add your Azure Speech key and region
npm run dev
```

### Environment variables

| Variable | What it is |
| --- | --- |
| `AZURE_SPEECH_KEY` | Key for your Azure AI Speech resource |
| `AZURE_SPEECH_REGION` | Region of that resource, e.g. `uksouth` |

Create the Speech resource in the Azure portal, then copy the key and region.
The key is only read on the server (`api/speech.ts`) and is never sent to the
browser.

### Deploy on Vercel

1. Push this repo to GitHub.
2. Import it in Vercel.
3. Add `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` in the Vercel project
   settings (Environment Variables).
4. Deploy.

## How it works

1. The PDF is read page by page in the browser. Headers and footers that
   repeat on most pages are removed; chapter headings are detected where
   possible.
2. Cleaned text is split into chunks of at most ~800 characters, always on
   sentence boundaries, keeping a map from each chunk back to its page.
3. Pressing Play asks `/api/speech` for audio of the first chunk. While it
   plays, the next chunk is generated in the background. When one chunk ends,
   the next starts automatically, until the book is finished.
4. If one chunk fails, playback stops at that section with a Retry button —
   your place in the book is kept.

## Privacy

- No account, no database, no tracking.
- Your PDF stays on your device. Only the short piece of text being read is
  sent to Microsoft Azure Speech to be turned into audio.
- Book contents are not logged.

## Known limitations

- Scanned PDFs (images of pages with no text layer) cannot be read yet —
  they need OCR first.
- Background playback with the phone locked depends on the browser and the
  phone's media controls; Chrome on Android usually keeps playing, but this
  is not guaranteed on every device.
- The speech service needs an internet connection and a configured Azure
  Speech key. Without the key, the app shows a clear configuration error.
- Very long books generate audio on demand, a section at a time, so there is
  no waiting for the whole book — but each section takes a moment to generate
  the first time it is reached.
