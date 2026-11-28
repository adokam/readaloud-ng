import { MAX_REQUEST_CHARS, type ModelProgress } from "../types";
import KokoroWorker from "./kokoro.worker.ts?worker";
import type { KokoroEngine } from "./kokoroEngine";

export class SpeechError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "SpeechError";
    this.status = status;
  }
}

export interface SpeechResult {
  /** Object URL for the generated audio. Caller must revoke it when done. */
  url: string;
  blob: Blob;
}

/**
 * Speech generation with Kokoro TTS — free, open source, and running
 * entirely on this device. There is no server, no account and no API key.
 * The voice model (about 88 MB) downloads once from Hugging Face and is
 * then cached by the browser.
 *
 * Generation runs in a Web Worker so the player UI stays responsive while
 * a section is being read aloud. If the browser cannot create a Worker,
 * generation falls back to the main thread.
 *
 * `fetchSpeechAudio` keeps the same signature the audio queue already
 * uses. The `rate` argument is accepted but not passed to the model:
 * reading speed is applied with the audio element's playbackRate, exactly
 * as before.
 */

const LOAD_FAILED_MESSAGE =
  "Kokoro could not run on this device. The free voice model needs " +
  "WebGPU or WebAssembly and enough free memory, and this device or " +
  "browser could not provide it. No other voice will be used instead. " +
  "Try closing other apps or tabs and tap Retry.";

const DOWNLOAD_FAILED_MESSAGE =
  "The free voice model could not be downloaded. Check your internet " +
  "connection and tap Retry. The download is about 90 MB, once only, " +
  "and then it is saved on your device.";

function describeLoadError(err: unknown): string {
  const text = err instanceof Error ? err.message : "";
  if (/fetch|network|Failed to load|ERR_INTERNET|offline/i.test(text)) {
    return DOWNLOAD_FAILED_MESSAGE;
  }
  return LOAD_FAILED_MESSAGE;
}

type WorkerOutMessage =
  | {
      type: "progress";
      loaded: number;
      total: number;
      percent: number | null;
      file: string;
      status: string;
    }
  | { type: "loaded"; device: string }
  | {
      type: "result";
      id: number;
      wav: ArrayBuffer;
      samplingRate: number;
      durationSeconds: number;
    }
  | { type: "error"; id?: number; message: string };

const MB = 1024 * 1024;

let progressState: ModelProgress = {
  status: "idle",
  percent: null,
  loadedMB: 0,
  totalMB: 0,
  device: null,
  message: null,
};
const progressListeners = new Set<(p: ModelProgress) => void>();

function setProgress(patch: Partial<ModelProgress>): void {
  progressState = { ...progressState, ...patch };
  for (const listener of progressListeners) listener(progressState);
}

export function getModelProgress(): ModelProgress {
  return progressState;
}

export function subscribeModelProgress(
  listener: (p: ModelProgress) => void,
): () => void {
  progressListeners.add(listener);
  listener(progressState);
  return () => {
    progressListeners.delete(listener);
  };
}

// ---- Web Worker plumbing ----

let worker: Worker | null = null;
let workerUnusable = false;
let loadPromise: Promise<void> | null = null;
let loadResolve: (() => void) | null = null;
let loadReject: ((err: Error) => void) | null = null;
let nextId = 1;
const pending = new Map<
  number,
  {
    resolve: (wav: ArrayBuffer) => void;
    reject: (err: Error) => void;
  }
>();

function failLoad(err: Error): void {
  loadPromise = null;
  const reject = loadReject;
  loadResolve = null;
  loadReject = null;
  setProgress({ status: "error", message: err.message });
  reject?.(err);
}

function createWorker(): Worker {
  const w = new KokoroWorker();
  w.onmessage = (event: MessageEvent<WorkerOutMessage>) => {
    const msg = event.data;
    if (msg.type === "progress") {
      setProgress({
        status: "downloading",
        percent: msg.percent,
        loadedMB: Math.round((msg.loaded / MB) * 10) / 10,
        totalMB: Math.round((msg.total / MB) * 10) / 10,
      });
      return;
    }
    if (msg.type === "loaded") {
      setProgress({
        status: "ready",
        percent: 1,
        device: msg.device,
        message: null,
      });
      loadPromise = null;
      const resolve = loadResolve;
      loadResolve = null;
      loadReject = null;
      resolve?.();
      return;
    }
    if (msg.type === "result") {
      const entry = pending.get(msg.id);
      if (entry) {
        pending.delete(msg.id);
        entry.resolve(msg.wav);
      }
      return;
    }
    if (msg.type === "error") {
      if (typeof msg.id === "number") {
        const entry = pending.get(msg.id);
        if (entry) {
          pending.delete(msg.id);
          entry.reject(new SpeechError(msg.message));
        }
      } else {
        // A load failure (no generation id attached).
        failLoad(new SpeechError(describeLoadError(new Error(msg.message))));
      }
    }
  };
  w.onerror = () => {
    // A worker-level failure (e.g. the worker file could not start).
    // Mark Workers unusable so the next attempt uses the main thread.
    workerUnusable = true;
    const err = new SpeechError(
      "The voice worker could not start on this device. Trying on the main thread instead.",
    );
    for (const entry of pending.values()) entry.reject(err);
    pending.clear();
    if (loadPromise) failLoad(err);
  };
  return w;
}

function ensureWorkerLoaded(): Promise<void> {
  if (progressState.status === "ready") return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<void>((resolve, reject) => {
    loadResolve = resolve;
    loadReject = reject;
    let workerInstance: Worker;
    try {
      if (!worker) worker = createWorker();
      workerInstance = worker;
    } catch {
      workerUnusable = true;
      failLoad(
        new SpeechError(
          "This browser cannot run the voice worker. Trying on the main thread instead.",
        ),
      );
      return;
    }
    setProgress({ status: "downloading", message: null });
    workerInstance.postMessage({ type: "load" });
  });
  return loadPromise;
}

// ---- Main-thread fallback (only when Workers are unavailable) ----

let mainThreadEngine: KokoroEngine | null = null;
let mainThreadLoad: Promise<KokoroEngine> | null = null;

async function ensureMainThreadEngine(): Promise<KokoroEngine> {
  if (mainThreadEngine) return mainThreadEngine;
  if (!mainThreadLoad) {
    // Dynamic import on purpose: kokoro-js stays out of the main bundle
    // and is only downloaded if the Worker path is unavailable.
    const { loadKokoroEngine } = await import("./kokoroEngine");
    mainThreadLoad = loadKokoroEngine((p) => {
      setProgress({
        status: "downloading",
        percent: p.percent,
        loadedMB: Math.round((p.loaded / MB) * 10) / 10,
        totalMB: Math.round((p.total / MB) * 10) / 10,
      });
    })
      .then((engine) => {
        mainThreadEngine = engine;
        setProgress({ status: "ready", percent: 1, device: engine.device });
        return engine;
      })
      .catch((err: unknown) => {
        mainThreadLoad = null;
        throw err;
      });
  }
  return mainThreadLoad;
}

async function generateOnMainThread(text: string): Promise<ArrayBuffer> {
  try {
    const engine = await ensureMainThreadEngine();
    const audio = await engine.generate(text);
    return audio.wav;
  } catch (err) {
    throw new SpeechError(describeLoadError(err));
  }
}

// ---- Public API (unchanged signature) ----

export async function fetchSpeechAudio(
  text: string,
  rate: number,
  signal?: AbortSignal,
): Promise<SpeechResult> {
  void rate; // Speed is applied with playbackRate, not by the model.
  if (!text.trim()) {
    throw new SpeechError("There is no text to read for this section.");
  }
  if (text.length > MAX_REQUEST_CHARS) {
    throw new SpeechError(
      `This section is too long to read in one request (${text.length} characters, limit ${MAX_REQUEST_CHARS}).`,
    );
  }
  if (signal?.aborted) {
    throw new DOMException("The request was stopped.", "AbortError");
  }

  let wav: ArrayBuffer;
  if (!workerUnusable && typeof Worker !== "undefined") {
    try {
      await ensureWorkerLoaded();
    } catch (err) {
      // If Workers themselves are the problem, try the main thread once.
      if (workerUnusable) {
        wav = await generateOnMainThread(text);
        return toResult(wav);
      }
      throw err instanceof SpeechError ? err : new SpeechError(describeLoadError(err));
    }
    wav = await generateInWorker(text, signal);
  } else {
    wav = await generateOnMainThread(text);
  }
  return toResult(wav);
}

function generateInWorker(text: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    if (!worker) {
      reject(new SpeechError("The voice worker is not running."));
      return;
    }
    const id = nextId++;
    const onAbort = () => {
      pending.delete(id);
      reject(new DOMException("The request was stopped.", "AbortError"));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    pending.set(id, {
      resolve: (buffer) => {
        signal?.removeEventListener("abort", onAbort);
        resolve(buffer);
      },
      reject: (err) => {
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      },
    });
    worker.postMessage({ type: "generate", id, text });
  });
}

function toResult(wav: ArrayBuffer): SpeechResult {
  const blob = new Blob([wav], { type: "audio/wav" });
  if (blob.size === 0) {
    throw new SpeechError("The voice model returned an empty audio file.");
  }
  const url = URL.createObjectURL(blob);
  return { url, blob };
}
