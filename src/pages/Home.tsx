import { useEffect, useState } from "react";
import { BookOpenText, Headphones, ShieldCheck, UploadCloud } from "lucide-react";
import PDFUploader from "../components/PDFUploader";
import BookLibrary from "../components/BookLibrary";
import { getLibrary, removeFromLibrary } from "../services/storageService";
import type { LibraryEntry } from "../types";

interface Props {
  loading: boolean;
  extractProgress: number;
  error: string | null;
  onFile: (file: File) => void;
  onClearError: () => void;
}

export default function Home({ loading, extractProgress, error, onFile, onClearError }: Props) {
  const [library, setLibrary] = useState<LibraryEntry[]>([]);

  useEffect(() => {
    void getLibrary().then(setLibrary);
  }, []);

  const handleRemove = async (bookId: string) => {
    await removeFromLibrary(bookId);
    setLibrary((prev) => prev.filter((e) => e.bookId !== bookId));
  };

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center px-4 pb-10 pt-8">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-md">
        <Headphones className="h-8 w-8" />
      </div>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">ReadAloud NG</h1>
      <p className="mt-1 text-center text-base text-slate-600">
        Your books, read aloud in a clear male voice.
      </p>

      <div className="mt-6 w-full">
        <PDFUploader
          loading={loading}
          extractProgress={extractProgress}
          error={error}
          onFile={onFile}
          onClearError={onClearError}
        />
      </div>

      <div className="mt-6 w-full rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-base font-semibold text-slate-800">How it works</h2>
        <ol className="mt-2 space-y-2 text-sm text-slate-600">
          <li className="flex gap-2">
            <UploadCloud className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <span>Upload a text-based PDF from your phone or computer.</span>
          </li>
          <li className="flex gap-2">
            <BookOpenText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <span>The book is read out in a clear male English voice, generated free on your device.</span>
          </li>
          <li className="flex gap-2">
            <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <span>Press Play and listen from start to finish. Your place is saved if you leave.</span>
          </li>
        </ol>
      </div>

      <BookLibrary entries={library} onRemove={handleRemove} />

      <p className="mt-6 flex items-start gap-2 text-center text-xs leading-relaxed text-slate-500">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <span>
          Privacy: your PDF stays on your device and is never uploaded. The
          voice is generated on your device with the free Kokoro model. The
          model downloads once from Hugging Face (about 90 MB) and is then
          saved on your device. No account, no key, no paid service.
        </span>
      </p>
    </div>
  );
}
