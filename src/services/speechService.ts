import { MAX_REQUEST_CHARS } from "../types";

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
 * Ask the backend (/api/speech) to turn text into audio with the Nigerian
 * English male voice. The Azure key never leaves the server.
 * Returns an object URL for an audio/mpeg blob.
 */
export async function fetchSpeechAudio(
  text: string,
  rate: number,
  signal?: AbortSignal,
): Promise<SpeechResult> {
  if (!text.trim()) {
    throw new SpeechError("There is no text to read for this section.");
  }
  if (text.length > MAX_REQUEST_CHARS) {
    throw new SpeechError(
      `This section is too long to read in one request (${text.length} characters, limit ${MAX_REQUEST_CHARS}).`,
    );
  }

  const response = await fetch("/api/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, rate }),
    signal,
  });

  if (!response.ok) {
    let message = `Audio could not be generated (server returned ${response.status}).`;
    try {
      const data = await response.json();
      if (data && typeof data.error === "string" && data.error.trim()) {
        message = data.error;
      }
    } catch {
      // Keep the default message if the body is not JSON.
    }
    throw new SpeechError(message, response.status);
  }

  const blob = await response.blob();
  if (blob.size === 0) {
    throw new SpeechError("The speech service returned an empty audio file.");
  }
  const url = URL.createObjectURL(blob);
  return { url, blob };
}

/** Map a 0.75–2.0 speed to an SSML prosody rate string. */
export function rateToSsml(rate: number): string {
  const pct = Math.round((rate - 1) * 100);
  if (pct === 0) return "0%";
  return pct > 0 ? `+${pct}%` : `${pct}%`;
}
