/// <reference lib="webworker" />
import { loadKokoroEngine, type KokoroEngine } from "./kokoroEngine";

/**
 * Kokoro runs in this Web Worker so generating speech never blocks the
 * player UI. The main thread only sends text and receives WAV bytes.
 *
 * Messages in (from the main thread):
 *   { type: "load" }                      start loading the model
 *   { type: "generate", id, text }         generate audio for one chunk
 *
 * Messages out (to the main thread):
 *   { type: "progress", loaded, total, percent, file, status }
 *   { type: "loaded", device }             model ready ("webgpu" | "wasm")
 *   { type: "result", id, wav, samplingRate, durationSeconds }
 *   { type: "error", id?, message }        load or generation failure
 *
 * The WAV ArrayBuffer is transferred, not copied, to keep memory low.
 */

type InMessage = { type: "load" } | { type: "generate"; id: number; text: string };

const scope = globalThis as unknown as {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<InMessage>) => void) | null;
};

let enginePromise: Promise<KokoroEngine> | null = null;

function ensureEngine(): Promise<KokoroEngine> {
  if (!enginePromise) {
    enginePromise = loadKokoroEngine((p) => {
      scope.postMessage({ type: "progress", ...p });
    })
      .then((engine) => {
        scope.postMessage({ type: "loaded", device: engine.device });
        return engine;
      })
      .catch((err: unknown) => {
        // Allow a later retry to try loading again.
        enginePromise = null;
        throw err;
      });
  }
  return enginePromise;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return "The voice model could not be loaded on this device.";
}

scope.onmessage = (event: MessageEvent<InMessage>) => {
  const msg = event.data;
  if (msg.type === "load") {
    ensureEngine().catch((err: unknown) => {
      scope.postMessage({ type: "error", message: errorMessage(err) });
    });
    return;
  }
  if (msg.type === "generate") {
    ensureEngine()
      .then((engine) => engine.generate(msg.text))
      .then((audio) => {
        scope.postMessage(
          {
            type: "result",
            id: msg.id,
            wav: audio.wav,
            samplingRate: audio.samplingRate,
            durationSeconds: audio.durationSeconds,
          },
          [audio.wav],
        );
      })
      .catch((err: unknown) => {
        scope.postMessage({ type: "error", id: msg.id, message: errorMessage(err) });
      });
  }
};
