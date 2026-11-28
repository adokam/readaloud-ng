import { useCallback, useEffect, useRef, useState } from "react";
import { loadProgress, saveProgress } from "../services/storageService";
import type { ExtractedBook, SavedProgress } from "../types";

export interface ReadingProgress {
  chunkIndex: number;
  timeInChunk: number;
  elapsedSeconds: number;
  speed: number;
}

const EMPTY: ReadingProgress = {
  chunkIndex: 0,
  timeInChunk: 0,
  elapsedSeconds: 0,
  speed: 1,
};

/**
 * Persists reading position for a book in IndexedDB and restores it.
 * Position is saved whenever the chunk changes or playback pauses, so a
 * refresh never sends the reader back to the start.
 */
export function useReadingProgress(book: ExtractedBook | null) {
  const [progress, setProgress] = useState<ReadingProgress>(EMPTY);
  const [saved, setSaved] = useState<SavedProgress | null>(null);
  const progressRef = useRef<ReadingProgress>(EMPTY);
  const bookRef = useRef<ExtractedBook | null>(null);
  bookRef.current = book;

  // Load saved progress when a book is opened.
  useEffect(() => {
    if (!book) {
      setSaved(null);
      progressRef.current = EMPTY;
      setProgress(EMPTY);
      return;
    }
    let cancelled = false;
    void loadProgress(book.bookId).then((p) => {
      if (cancelled) return;
      setSaved(p);
      if (p) {
        const restored: ReadingProgress = {
          chunkIndex: Math.min(p.chunkIndex, book.chunks.length - 1),
          timeInChunk: p.timeInChunk,
          elapsedSeconds: p.elapsedSeconds,
          speed: p.speed,
        };
        progressRef.current = restored;
        setProgress(restored);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [book]);

  const persist = useCallback(async (next: ReadingProgress) => {
    const current = bookRef.current;
    if (!current) return;
    const record: SavedProgress = {
      bookId: current.bookId,
      title: current.title,
      fileName: current.fileName,
      fileSize: current.fileSize,
      chunkIndex: next.chunkIndex,
      timeInChunk: next.timeInChunk,
      elapsedSeconds: next.elapsedSeconds,
      speed: next.speed,
      updatedAt: Date.now(),
    };
    progressRef.current = next;
    setProgress(next);
    await saveProgress(record);
    setSaved(record);
  }, []);

  const update = useCallback(
    (patch: Partial<ReadingProgress>) => {
      void persist({ ...progressRef.current, ...patch });
    },
    [persist],
  );

  return { progress, saved, update, persist };
}
