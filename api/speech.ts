/**
 * POST /api/speech
 *
 * Turns text into audio with the Nigerian English male voice
 * (en-NG-AbeoNeural) using Microsoft Azure AI Speech.
 *
 * Body: { "text": string, "rate": number }
 *   - text: 1–1000 characters.
 *   - rate: speaking speed, 0.75–2.0 (default 1.0).
 *
 * Returns audio/mpeg on success, or a JSON error. The voice is never
 * silently switched: if Azure is unavailable or the voice is missing,
 * the request fails with a clear error.
 *
 * Credentials come from environment variables only:
 *   AZURE_SPEECH_KEY, AZURE_SPEECH_REGION
 */

const VOICE_NAME = "en-NG-AbeoNeural";
const MAX_TEXT_LENGTH = 1000;
const MIN_RATE = 0.75;
const MAX_RATE = 2.0;

// Basic in-memory rate limiting: 30 requests per minute per IP.
// (Vercel functions may run on several instances, so this is a best-effort
// guard against casual abuse, not a hard quota.)
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 30;
const requestLog = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const stamps = (requestLog.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (stamps.length >= MAX_REQUESTS_PER_WINDOW) {
    requestLog.set(ip, stamps);
    return true;
  }
  stamps.push(now);
  requestLog.set(ip, stamps);
  return false;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildSsml(text: string, rate: number): string {
  const pct = Math.round((rate - 1) * 100);
  const rateValue = pct === 0 ? "0%" : pct > 0 ? `+${pct}%` : `${pct}%`;
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-NG">` +
    `<voice name="${VOICE_NAME}"><prosody rate="${rateValue}">${escapeXml(text)}</prosody></voice>` +
    `</speak>`
  );
}

interface SpeechRequestBody {
  text?: unknown;
  rate?: unknown;
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request: Request): Promise<Response> {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  if (isRateLimited(ip)) {
    return jsonError(
      429,
      "Too many requests. Please wait a moment and try again.",
    );
  }

  let body: SpeechRequestBody;
  try {
    body = (await request.json()) as SpeechRequestBody;
  } catch {
    return jsonError(400, "Request body must be valid JSON.");
  }

  const { text, rate } = body;

  if (typeof text !== "string" || text.trim().length === 0) {
    return jsonError(400, "Text is required and must not be empty.");
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return jsonError(
      400,
      `Text is too long (${text.length} characters). Maximum is ${MAX_TEXT_LENGTH} characters per request.`,
    );
  }

  const speed = typeof rate === "number" && Number.isFinite(rate) ? rate : 1.0;
  if (speed < MIN_RATE || speed > MAX_RATE) {
    return jsonError(
      400,
      `Speed must be between ${MIN_RATE}x and ${MAX_RATE}x.`,
    );
  }

  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) {
    return jsonError(
      500,
      "Speech service is not configured. The server is missing the Azure Speech key or region. Please set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.",
    );
  }

  const endpoint = `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;

  let azureResponse: Response;
  try {
    azureResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-16khz-128kbitrate-mono-mp3",
        "User-Agent": "ReadAloudNG",
      },
      body: buildSsml(text, speed),
    });
  } catch (err) {
    return jsonError(
      502,
      `Could not reach the Azure Speech service: ${err instanceof Error ? err.message : "network error"}`,
    );
  }

  if (!azureResponse.ok) {
    const detail = await azureResponse.text().catch(() => "");
    if (azureResponse.status === 401 || azureResponse.status === 403) {
      return jsonError(
        502,
        "Azure Speech rejected the request. The speech key or region on the server looks wrong or expired.",
      );
    }
    if (azureResponse.status === 400) {
      return jsonError(
        502,
        "Azure Speech could not use the requested voice (en-NG-AbeoNeural). The voice may be unavailable in this region. No other voice was substituted.",
      );
    }
    return jsonError(
      502,
      `Azure Speech returned an error (${azureResponse.status}). ${detail.slice(0, 200)}`,
    );
  }

  const audio = await azureResponse.arrayBuffer();
  if (audio.byteLength === 0) {
    return jsonError(502, "Azure Speech returned an empty audio file.");
  }

  return new Response(audio, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
    },
  });
}

export default POST;
