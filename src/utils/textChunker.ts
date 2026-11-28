import { MAX_CHUNK_CHARS } from "../types";
import type { TextChunk } from "../types";

/** Split text into sentences, keeping the ending punctuation with each one. */
export function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  // Match a run of characters ending in sentence punctuation (or the end).
  const re = /[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g;
  const matches = text.match(re);
  if (!matches) return [];
  for (const m of matches) {
    const s = m.trim();
    if (s) sentences.push(s);
  }
  return sentences;
}

export interface ChunkInput {
  text: string;
  startPage: number;
  endPage: number;
  chapter?: string;
}

/**
 * Split cleaned page texts into chunks of at most MAX_CHUNK_CHARS.
 * Never cuts a sentence in half: sentences are packed into a chunk until
 * the next sentence would exceed the limit. A single over-long sentence is
 * split at a comma or word boundary as a last resort.
 */
export function chunkPages(pages: ChunkInput[]): TextChunk[] {
  const chunks: TextChunk[] = [];
  let index = 0;
  let current = "";
  let currentStartPage = pages[0]?.startPage ?? 1;
  let currentChapter = pages[0]?.chapter;

  const flush = (endPage: number) => {
    if (!current.trim()) return;
    chunks.push({
      index: index++,
      text: current.trim(),
      startPage: currentStartPage,
      endPage,
      chapter: currentChapter,
    });
    current = "";
  };

  for (const page of pages) {
    const sentences = splitSentences(page.text);
    for (const sentence of sentences) {
      const next = current ? `${current} ${sentence}` : sentence;
      if (next.length <= MAX_CHUNK_CHARS) {
        if (!current) {
          currentStartPage = page.startPage;
          currentChapter = page.chapter;
        }
        current = next;
        continue;
      }
      // Current chunk is full; flush it, then place the sentence.
      flush(page.startPage);
      if (sentence.length <= MAX_CHUNK_CHARS) {
        current = sentence;
        currentStartPage = page.startPage;
        currentChapter = page.chapter;
      } else {
        // Over-long sentence: split on word boundaries.
        const words = sentence.split(" ");
        let part = "";
        for (const word of words) {
          const candidate = part ? `${part} ${word}` : word;
          if (candidate.length > MAX_CHUNK_CHARS && part) {
            chunks.push({
              index: index++,
              text: part.trim(),
              startPage: page.startPage,
              endPage: page.endPage,
              chapter: page.chapter,
            });
            part = word;
          } else {
            part = candidate;
          }
        }
        if (part.trim()) {
          current = part.trim();
          currentStartPage = page.startPage;
          currentChapter = page.chapter;
        }
      }
    }
  }
  flush(pages[pages.length - 1]?.endPage ?? 1);
  return chunks;
}
