import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchSpeechAudio,
  getModelProgress,
  SpeechError,
  subscribeModelProgress,
} from "../services/speechService";
import type { ModelProgress, TextChunk, PlaybackState } from "../types";

export interface AudioQueueState {
  state: PlaybackState;
  /** Index of the chunk currently playing (or about to play). */
  currentIndex: number;
  /** True while the next chunk's audio is being generated. */
  generatingNext: boolean;
  error: string | null;
  /** Seconds into the current chunk's audio. */
  currentTime: number;
  /** Duration of the current chunk's audio, when known. */
  duration: number;
  speed: number;
  /** Download / load state of the free voice model. */
  modelProgress: ModelProgress;
}

/**
 * Continuous playback controller.
 *
 * - Generates audio for the current chunk, plays it, and pre-generates the
 *   next chunk while the current one plays, so sections flow with minimal gaps.
 * - Auto-advances through all chunks until the end of the book.
 * - A failed chunk keeps the reading position and offers a retry; it never
 *   silently skips ahead.
 * - Duplicate generation for the same chunk is prevented with a per-chunk
 *   in-flight / cached map.
 */
export function useAudioQueue(chunks: TextChunk[], onChunkChange?: (index: number) => void) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cacheRef = useRef(new Map<number, string>());
  const inflightRef = useRef(new Map<number, Promise<string>>());
  const chunksRef = useRef(chunks);
  const onChunkChangeRef = useRef(onChunkChange);

  const [queue, setQueue] = useState<AudioQueueState>({
    state: "idle",
    currentIndex: 0,
    generatingNext: false,
    error: null,
    currentTime: 0,
    duration: 0,
    speed: 1,
    modelProgress: getModelProgress(),
  });
  const queueRef = useRef(queue);
  queueRef.current = queue;
  chunksRef.current = chunks;
  onChunkChangeRef.current = onChunkChange;

  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = "auto";
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  /** Generate (or reuse) the audio URL for one chunk. */
  const ensureAudio = useCallback(
    async (index: number, rate: number, signal?: AbortSignal): Promise<string> => {
      const cached = cacheRef.current.get(index);
      if (cached) return cached;
      const inflight = inflightRef.current.get(index);
      if (inflight) return inflight;

      const promise = (async () => {
        const chunk = chunksRef.current[index];
        if (!chunk) throw new SpeechError("That section no longer exists.");
        const { url } = await fetchSpeechAudio(chunk.text, rate, signal);
        cacheRef.current.set(index, url);
        return url;
      })();
      inflightRef.current.set(index, promise);
      try {
        return await promise;
      } finally {
        inflightRef.current.delete(index);
      }
    },
    [],
  );

  /** Pre-generate the next chunk's audio in the background. */
  const prefetch = useCallback(
    (index: number, rate: number) => {
      if (index < 0 || index >= chunksRef.current.length) return;
      if (cacheRef.current.has(index) || inflightRef.current.has(index)) return;
      setQueue((q) => ({ ...q, generatingNext: true }));
      ensureAudio(index, rate)
        .catch(() => {
          /* Prefetch failures are not fatal; the chunk retries on demand. */
        })
        .finally(() => {
          setQueue((q) => ({ ...q, generatingNext: false }));
        });
    },
    [ensureAudio],
  );

  const playIndex = useCallback(
    async (index: number, rate: number, startAt = 0) => {
      const list = chunksRef.current;
      if (index < 0 || index >= list.length) return;
      const audio = getAudio();
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setQueue((q) => ({
        ...q,
        state: "loading",
        currentIndex: index,
        error: null,
        currentTime: startAt,
        duration: 0,
      }));
      onChunkChangeRef.current?.(index);

      try {
        const url = await ensureAudio(index, rate, controller.signal);
        if (controller.signal.aborted) return;
        audio.src = url;
        audio.playbackRate = rate;
        await audio.play();
        if (startAt > 0 && Number.isFinite(audio.duration)) {
          audio.currentTime = Math.min(startAt, audio.duration);
        }
        setQueue((q) => ({ ...q, state: "playing", currentIndex: index }));
        // Pre-generate the next chunk while this one plays.
        prefetch(index + 1, rate);
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof SpeechError
            ? err.message
            : err instanceof Error
              ? `Could not generate audio for this section: ${err.message}`
              : "Could not generate audio for this section.";
        setQueue((q) => ({ ...q, state: "error", error: message }));
      }
    },
    [ensureAudio, getAudio, prefetch],
  );

  const play = useCallback(
    (fromIndex?: number) => {
      const index = fromIndex ?? queueRef.current.currentIndex;
      void playIndex(index, queueRef.current.speed);
    },
    [playIndex],
  );

  const pause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setQueue((q) => ({ ...q, state: "paused", currentTime: audio.currentTime }));
  }, []);

  const resume = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = queueRef.current.speed;
    void audio
      .play()
      .then(() => setQueue((q) => ({ ...q, state: "playing" })))
      .catch((err: unknown) => {
        setQueue((q) => ({
          ...q,
          state: "error",
          error: `Could not resume playback: ${err instanceof Error ? err.message : "unknown error"}`,
        }));
      });
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    // Release cached audio URLs.
    for (const url of cacheRef.current.values()) URL.revokeObjectURL(url);
    cacheRef.current.clear();
    inflightRef.current.clear();
    setQueue((q) => ({
      ...q,
      state: "idle",
      currentIndex: 0,
      currentTime: 0,
      duration: 0,
      error: null,
      generatingNext: false,
    }));
  }, []);

  const next = useCallback(() => {
    const nextIndex = queueRef.current.currentIndex + 1;
    if (nextIndex < chunksRef.current.length) {
      void playIndex(nextIndex, queueRef.current.speed);
    }
  }, [playIndex]);

  const previous = useCallback(() => {
    const audio = audioRef.current;
    // If more than 5 seconds into the section, restart it instead.
    if (audio && audio.currentTime > 5) {
      audio.currentTime = 0;
      setQueue((q) => ({ ...q, currentTime: 0 }));
      return;
    }
    const prevIndex = queueRef.current.currentIndex - 1;
    if (prevIndex >= 0) void playIndex(prevIndex, queueRef.current.speed);
  }, [playIndex]);

  const seekBy = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.max(
      0,
      Math.min(audio.duration, audio.currentTime + seconds),
    );
    setQueue((q) => ({ ...q, currentTime: audio.currentTime }));
  }, []);

  const setSpeed = useCallback((speed: number) => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = speed;
    setQueue((q) => ({ ...q, speed }));
  }, []);

  const retry = useCallback(() => {
    // Drop the cached/failed entry for this chunk so it regenerates.
    const index = queueRef.current.currentIndex;
    const url = cacheRef.current.get(index);
    if (url) URL.revokeObjectURL(url);
    cacheRef.current.delete(index);
    void playIndex(index, queueRef.current.speed, queueRef.current.currentTime);
  }, [playIndex]);

  // Mirror the voice-model download progress into the queue state so the
  // player can show it while the first section is being prepared.
  useEffect(() => {
    return subscribeModelProgress((modelProgress) => {
      setQueue((q) => ({ ...q, modelProgress }));
    });
  }, []);

  // Wire audio element events: auto-advance, time updates, end of book.
  useEffect(() => {
    const audio = getAudio();
    const onEnded = () => {
      const nextIndex = queueRef.current.currentIndex + 1;
      if (nextIndex < chunksRef.current.length) {
        // Free the finished chunk's audio URL to save memory.
        const finished = cacheRef.current.get(queueRef.current.currentIndex);
        if (finished) {
          URL.revokeObjectURL(finished);
          cacheRef.current.delete(queueRef.current.currentIndex);
        }
        void playIndex(nextIndex, queueRef.current.speed);
      } else {
        setQueue((q) => ({ ...q, state: "ended", currentTime: 0 }));
      }
    };
    const onTimeUpdate = () => {
      setQueue((q) => ({ ...q, currentTime: audio.currentTime }));
    };
    const onLoadedMetadata = () => {
      setQueue((q) => ({ ...q, duration: audio.duration || 0 }));
    };
    const onError = () => {
      if (queueRef.current.state === "playing" || queueRef.current.state === "loading") {
        setQueue((q) => ({
          ...q,
          state: "error",
          error: "Audio playback was interrupted. Tap Retry to continue from this section.",
        }));
      }
    };
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("error", onError);
    return () => {
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("error", onError);
    };
  }, [getAudio, playIndex]);

  // Clean up cached audio URLs on unmount.
  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      for (const url of cache.values()) URL.revokeObjectURL(url);
      cache.clear();
    };
  }, []);

  return {
    ...queue,
    totalChunks: chunks.length,
    play,
    pause,
    resume,
    stop,
    next,
    previous,
    seekBy,
    setSpeed,
    retry,
  };
}
