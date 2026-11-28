# ReadAloud NG

Your books, read aloud in a clear male voice.

ReadAloud NG is a mobile-first web app that turns a PDF book into an audiobook.
Upload a text-based PDF, press Play, and listen to the whole book read aloud
from the first page to the last, without stopping between sections.

No account, no API key, no subscription, no paid service. The voice is
generated free on your device with Kokoro TTS, an open-source model.

## Voice

- **Engine:** Kokoro TTS (`kokoro-js`), model
  `onnx-community/Kokoro-82M-v1.0-ONNX` at q8 precision
- **Voice:** `am_michael` — American English, male, calm and deep
- **Where it runs:** 100% in the browser on your device, in a Web Worker
  (WebGPU when available, otherwise WebAssembly). No text or audio leaves
  your device.

Kokoro ships American and British English voices only. This app uses an
American English male voice and never describes it as anything else.

## First use: the voice model download

The first time you press Play, the app downloads the voice model — about
88 MB — from Hugging Face. A progress bar shows the download while it
happens. After that the model is saved on your device by the browser, so
later books start without downloading again. The download needs an internet
connection; playback afterwards works with the model already on the device.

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
- Kokoro TTS (`kokoro-js` + `@huggingface/transformers`) for on-device speech
- IndexedDB (`idb-keyval`) for progress and recent books

## Setup

```bash
npm install
npm run dev
```

There are no environment variables and no keys to set up. One install note:
`onnxruntime-node` (a Node-only dependency of Transformers.js) tries to
download an optional CUDA binary during `npm install`, and that download
can fail with a 404. The repo includes an `.npmrc` that skips it
(`onnxruntime-node-install-cuda=skip`); the browser build does not need it.

### Deploy on Vercel

1. Push this repo to GitHub.
2. Import it in Vercel (framework: Vite, build command `npm run build`,
   output directory `dist`).
3. Deploy. That is all — it is a static site with no server functions and
   no environment variables.

## How it works

1. The PDF is read page by page in the browser. Headers and footers that
   repeat on most pages are removed; chapter headings are detected where
   possible.
2. Cleaned text is split into chunks of at most ~500 characters, always on
   sentence boundaries, keeping a map from each chunk back to its page.
   Chunks are kept short on purpose: on a phone without WebGPU the model
   generates at roughly 1.5x real time, so a shorter section means a
   shorter wait before playback starts and a smaller audio file in memory.
3. Pressing Play loads the Kokoro model if it is not loaded yet (WebGPU
   first, WebAssembly as fallback), then generates audio for the first
   chunk in a Web Worker. While it plays, the next chunk is generated in
   the background. When one chunk ends, the next starts automatically,
   until the book is finished.
4. If one chunk fails, playback stops at that section with a Retry button —
   your place in the book is kept.
5. Only one chunk ahead is pre-generated, finished audio is released from
   memory, and the whole book's audio is never held in memory at once.

## Privacy

- No account, no database, no tracking.
- Your PDF stays on your device. Your book text is never sent anywhere:
  speech is generated on the device.
- The only download is the voice model itself, fetched once from
  Hugging Face and cached by the browser.
- Book contents are not logged.

## Known limitations

- Scanned PDFs (images of pages with no text layer) cannot be read yet —
  they need OCR first.
- The first Play needs an internet connection for the one-time model
  download (about 88 MB). After that, the model is cached.
- Speed of speech generation depends on the device. On a phone with
  WebGPU it is fast. On a phone with WebAssembly only, generation runs at
  roughly 1.5x real time, so there can be a short pause while the next
  section is prepared — the player shows "Preparing next section…" while
  it works. Low-end phones with little free memory may fail to load the
  model at all; the app then shows a clear message and does not switch to
  any other voice or paid service.
- The model needs about 90 MB of download and a few hundred MB of memory
  while running. Very old or low-memory phones may struggle.
- Background playback with the phone locked depends on the browser and the
  phone's media controls; Chrome on Android usually keeps playing, but this
  is not guaranteed on every device.
- The voice is American English. There is no African English voice in
  Kokoro, so the app does not offer one.
