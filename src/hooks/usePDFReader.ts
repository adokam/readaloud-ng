import { useCallback, useRef, useState } from "react";
import { extractPdf, PdfError } from "../services/pdfService";
import type { ExtractedBook } from "../types";

export interface PdfReaderState {
  book: ExtractedBook | null;
  loading: boolean;
  /** 0–1 while extracting. */
  extractProgress: number;
  error: string | null;
  /** True when the same book was seen before and has saved progress. */
  resumeAvailable: boolean;
  savedChunkIndex: number | null;
}

/**
 * Handles PDF file selection and text extraction.
 * `onBookLoaded` is called with the extracted book and any saved chunk
 * index to resume from (or null).
 */
export function usePDFReader(onBookLoaded?: (book: ExtractedBook, resumeFrom: number | null) => void) {
  const [state, setState] = useState<PdfReaderState>({
    book: null,
    loading: false,
    extractProgress: 0,
    error: null,
    resumeAvailable: false,
    savedChunkIndex: null,
  });
  const runId = useRef(0);

  const loadFile = useCallback(
    async (file: File, savedChunkIndex?: number | null) => {
      const id = ++runId.current;
      setState((s) => ({ ...s, loading: true, error: null, extractProgress: 0 }));
      try {
        const book = await extractPdf(file, (page, total) => {
          if (runId.current === id) {
            setState((s) => ({ ...s, extractProgress: page / total }));
          }
        });
        if (runId.current !== id) return;
        const resumeFrom = savedChunkIndex ?? null;
        setState({
          book,
          loading: false,
          extractProgress: 1,
          error: null,
          resumeAvailable: resumeFrom !== null && resumeFrom > 0,
          savedChunkIndex: resumeFrom,
        });
        onBookLoaded?.(book, resumeFrom);
      } catch (err) {
        if (runId.current !== id) return;
        const message =
          err instanceof PdfError
            ? err.message
            : err instanceof Error
              ? `Could not read this PDF: ${err.message}`
              : "Could not read this PDF.";
        setState((s) => ({ ...s, loading: false, error: message }));
      }
    },
    [onBookLoaded],
  );

  const clearBook = useCallback(() => {
    runId.current++;
    setState({
      book: null,
      loading: false,
      extractProgress: 0,
      error: null,
      resumeAvailable: false,
      savedChunkIndex: null,
    });
  }, []);

  const clearError = useCallback(() => {
    setState((s) => ({ ...s, error: null }));
  }, []);

  return { ...state, loadFile, clearBook, clearError };
}
