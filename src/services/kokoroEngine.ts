import { KokoroTTS } from "kokoro-js";
import { env } from "@huggingface/transformers";
import { VOICE_NAME } from "../types";

/**
 * Kokoro text-to-speech engine (free, open source, runs on the device).
 *
 * The model is `onnx-community/Kokoro-82M-v1.0-ONNX` at q8 precision
 * (about 88 MB to download once, then cached by the browser). Speech is
 * generated with the American English male voice `am_michael`. Kokoro
 * ships American and British English voices only, so the app never
 * describes the voice as anything else.
 *
 * This module is used from the Web Worker (src/services/kokoro.worker.ts)
 * and, only if Workers are unavailable, from the main thread. It holds no
 * UI state: callers pass a progress callback and get plain audio back.
 */

export const KOKORO_MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
export const KOKORO_DTYPE = "q8" as const;
/** Kokoro ships American and British English voices only; am_michael is American English. */
export const KOKORO_VOICE = VOICE_NAME;

export interface EngineProgress {
  /** Bytes downloaded so far across all model files. */
  loaded: number;
  /** Total bytes across all model files, 0 while still unknown. */
  total: number;
  /** loaded / total, or null while the total is still unknown. */
  percent: number | null;
  /** File currently being fetched, if any. */
  file: string;
  /** Raw status string from the model loader (initiate/progress/done/...). */
  status: string;
}

export interface GeneratedAudio {
  /** Complete WAV file bytes (16-bit PCM, mono). */
  wav: ArrayBuffer;
  samplingRate: number;
  durationSeconds: number;
}

type Device = "webgpu" | "wasm";

function webGpuAvailable(): boolean {
  try {
    return (
      typeof navigator !== "undefined" &&
      "gpu" in navigator &&
      (navigator as Navigator & { gpu?: unknown }).gpu != null
    );
  } catch {
    return false;
  }
}

/**
 * Single-threaded WASM: no SharedArrayBuffer and no cross-origin isolation
 * headers are needed, so the app works as a plain static site on Vercel.
 * Set once, before the model loads.
 */
function configureEnvironment(): void {
  try {
    const wasm = (
      env.backends.onnx as unknown as {
        wasm?: { numThreads?: number };
      }
    ).wasm;
    if (wasm) wasm.numThreads = 1;
  } catch {
    // If the runtime does not expose this setting, loading still works.
  }
}

/** Aggregate per-file progress events into one overall figure. */
function createProgressTracker(onProgress?: (p: EngineProgress) => void) {
  const files = new Map<string, { loaded: number; total: number; done: boolean }>();
  return (info: {
    status?: string;
    file?: string;
    loaded?: number;
    total?: number;
  }) => {
    if (!onProgress) return;
    const file = info.file ?? "";
    if (file) {
      const entry = files.get(file) ?? { loaded: 0, total: 0, done: false };
      if (typeof info.loaded === "number") entry.loaded = info.loaded;
      if (typeof info.total === "number") entry.total = info.total;
      if (info.status === "done") {
        entry.done = true;
        if (entry.total > 0) entry.loaded = entry.total;
      }
      files.set(file, entry);
    }
    let loaded = 0;
    let total = 0;
    for (const entry of files.values()) {
      loaded += entry.loaded;
      total += entry.total;
    }
    onProgress({
      loaded,
      total,
      percent: total > 0 ? loaded / total : null,
      file,
      status: info.status ?? "",
    });
  };
}

export class KokoroEngine {
  /** Generations run one at a time: the model is not used concurrently. */
  private chain: Promise<void> = Promise.resolve();
  private readonly tts: KokoroTTS;
  readonly device: Device;

  constructor(tts: KokoroTTS, device: Device) {
    this.tts = tts;
    this.device = device;
  }

  generate(text: string): Promise<GeneratedAudio> {
    const run = this.chain.then(async () => {
      const audio = await this.tts.generate(text, { voice: KOKORO_VOICE });
      return {
        wav: audio.toWav(),
        samplingRate: audio.sampling_rate,
        durationSeconds: audio.audio.length / audio.sampling_rate,
      };
    });
    // Keep the chain alive even if this generation fails.
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

/**
 * Load the model, trying WebGPU first and falling back to WASM when WebGPU
 * is unavailable or fails to initialise. Throws on failure; callers must
 * show a clear message and must not substitute another voice.
 */
export async function loadKokoroEngine(
  onProgress?: (p: EngineProgress) => void,
): Promise<KokoroEngine> {
  configureEnvironment();
  const report = createProgressTracker(onProgress);
  const attempts: Device[] = webGpuAvailable() ? ["webgpu", "wasm"] : ["wasm"];
  let lastError: unknown = null;
  for (const device of attempts) {
    try {
      const tts = await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
        dtype: KOKORO_DTYPE,
        device,
        progress_callback: (info: {
          status?: string;
          file?: string;
          loaded?: number;
          total?: number;
        }) => report(info),
      });
      return new KokoroEngine(tts, device);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("The Kokoro voice model could not be loaded.");
}
