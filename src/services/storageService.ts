import { get, set, del, keys } from "idb-keyval";
import type { LibraryEntry, SavedProgress } from "../types";

const PROGRESS_PREFIX = "readaloud:progress:";
const LIBRARY_KEY = "readaloud:library";

/** Save the current reading position for a book. */
export async function saveProgress(progress: SavedProgress): Promise<void> {
  await set(`${PROGRESS_PREFIX}${progress.bookId}`, progress);
  await upsertLibraryEntry(progress);
}

export async function loadProgress(bookId: string): Promise<SavedProgress | null> {
  const value = await get<SavedProgress>(`${PROGRESS_PREFIX}${bookId}`);
  return value ?? null;
}

export async function clearProgress(bookId: string): Promise<void> {
  await del(`${PROGRESS_PREFIX}${bookId}`);
  const library = await getLibrary();
  const entry = library.find((e) => e.bookId === bookId);
  if (entry) {
    entry.progress = null;
    await set(LIBRARY_KEY, library);
  }
}

/** Recently opened books, newest first. Progress is stored separately. */
export async function getLibrary(): Promise<LibraryEntry[]> {
  const library = await get<LibraryEntry[]>(LIBRARY_KEY);
  return (library ?? []).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function upsertLibraryEntry(progress: SavedProgress): Promise<void> {
  const library = await getLibrary();
  const existing = library.find((e) => e.bookId === progress.bookId);
  if (existing) {
    existing.progress = progress;
    existing.lastOpenedAt = progress.updatedAt;
    existing.title = progress.title;
  } else {
    library.unshift({
      bookId: progress.bookId,
      title: progress.title,
      fileName: progress.fileName,
      fileSize: progress.fileSize,
      totalPages: 0,
      chunkCount: 0,
      lastOpenedAt: progress.updatedAt,
      progress,
    });
  }
  await set(LIBRARY_KEY, library.slice(0, 20));
}

/** Record that a book was opened (before any progress exists). */
export async function recordBookOpened(entry: Omit<LibraryEntry, "lastOpenedAt" | "progress">): Promise<void> {
  const library = await getLibrary();
  const existing = library.find((e) => e.bookId === entry.bookId);
  if (existing) {
    existing.lastOpenedAt = Date.now();
    existing.title = entry.title;
    existing.totalPages = entry.totalPages;
    existing.chunkCount = entry.chunkCount;
  } else {
    library.unshift({ ...entry, lastOpenedAt: Date.now(), progress: null });
  }
  await set(LIBRARY_KEY, library.slice(0, 20));
}

export async function removeFromLibrary(bookId: string): Promise<void> {
  const library = await getLibrary();
  await set(
    LIBRARY_KEY,
    library.filter((e) => e.bookId !== bookId),
  );
  await del(`${PROGRESS_PREFIX}${bookId}`);
}

/** Remove a book's stored text data (the PDF text itself is never stored). */
export async function listStoredKeys(): Promise<IDBValidKey[]> {
  return keys();
}
