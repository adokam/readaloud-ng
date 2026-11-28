export interface TextChunk {
  /** Index of this chunk in reading order (0-based). */
  index: number;
  /** Cleaned text to be read aloud. */
  text: string;
  /** 1-based PDF page this chunk starts on. */
  startPage: number;
  /** 1-based PDF page this chunk ends on. */
  endPage: number;
  /** Chapter or section heading in effect for this chunk, if one was found. */
  chapter?: string;
}

export interface ExtractedPage {
  pageNumber: number;
  /** Raw text as extracted from the PDF page. */
  rawText: string;
  /** Cleaned text for this page. */
  cleanedText: string;
  /** Possible chapter/heading line found on this page. */
  heading?: string;
}

export interface ExtractedBook {
  title: string;
  fileName: string;
  fileSize: number;
  /** Stable id: name + size + lastModified, used to match saved progress. */
  bookId: string;
  totalPages: number;
  pages: ExtractedPage[];
  chunks: TextChunk[];
  /** Total characters across all chunks. */
  totalChars: number;
}

export type PlaybackState =
  | "idle"
  | "loading"
  | "playing"
  | "paused"
  | "ended"
  | "error";

export interface SavedProgress {
  bookId: string;
  title: string;
  fileName: string;
  fileSize: number;
  chunkIndex: number;
  /** Seconds into the current chunk when saved. */
  timeInChunk: number;
  elapsedSeconds: number;
  speed: number;
  updatedAt: number;
}

export interface LibraryEntry {
  bookId: string;
  title: string;
  fileName: string;
  fileSize: number;
  totalPages: number;
  chunkCount: number;
  lastOpenedAt: number;
  progress: SavedProgress | null;
}

export const SPEEDS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0] as const;

export const VOICE_NAME = "en-NG-AbeoNeural";
export const VOICE_LABEL = "Nigerian English · Male (en-NG-AbeoNeural)";

export const MAX_CHUNK_CHARS = 800;
export const MAX_REQUEST_CHARS = 1000;
