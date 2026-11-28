import { useCallback, useState } from "react";
import Home from "./pages/Home";
import Reader from "./pages/Reader";
import { usePDFReader } from "./hooks/usePDFReader";
import { loadProgress } from "./services/storageService";
import { makeBookId } from "./services/pdfService";
import type { ExtractedBook } from "./types";

export default function App() {
  const [book, setBook] = useState<ExtractedBook | null>(null);
  const [resumeFrom, setResumeFrom] = useState<number | null>(null);

  const handleBookLoaded = useCallback((loaded: ExtractedBook, resume: number | null) => {
    setBook(loaded);
    setResumeFrom(resume);
  }, []);

  const pdfReader = usePDFReader(handleBookLoaded);

  const handleFile = useCallback(
    async (file: File) => {
      // Check for saved progress before extraction, so the reader can
      // offer to resume when the same book is uploaded again.
      const saved = await loadProgress(makeBookId(file));
      const resumeIndex =
        saved && saved.chunkIndex > 0 ? saved.chunkIndex : null;
      await pdfReader.loadFile(file, resumeIndex);
    },
    [pdfReader],
  );

  const closeReader = useCallback(() => {
    setBook(null);
    setResumeFrom(null);
  }, []);

  const removeBook = useCallback(() => {
    pdfReader.clearBook();
    setBook(null);
    setResumeFrom(null);
  }, [pdfReader]);

  return (
    <div className="min-h-screen bg-slate-50">
      {book ? (
        <Reader
          book={book}
          resumeFrom={resumeFrom}
          onClose={closeReader}
          onRemove={removeBook}
        />
      ) : (
        <Home
          loading={pdfReader.loading}
          extractProgress={pdfReader.extractProgress}
          error={pdfReader.error}
          onFile={handleFile}
          onClearError={pdfReader.clearError}
        />
      )}
    </div>
  );
}
