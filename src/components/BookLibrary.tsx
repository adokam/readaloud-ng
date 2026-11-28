import { BookOpen, Trash2 } from "lucide-react";
import { formatFileSize } from "../services/pdfService";
import type { LibraryEntry } from "../types";

interface Props {
  entries: LibraryEntry[];
  onRemove: (bookId: string) => void;
}

export default function BookLibrary({ entries, onRemove }: Props) {
  if (entries.length === 0) return null;

  return (
    <section className="mt-6 w-full">
      <h2 className="mb-2 text-base font-semibold text-slate-800">Recently opened books</h2>
      <ul className="space-y-2">
        {entries.map((entry) => {
          const pct = entry.progress
            ? Math.round(
                ((entry.progress.chunkIndex + 1) / Math.max(1, entry.chunkCount)) * 100,
              )
            : 0;
          return (
            <li
              key={entry.bookId}
              className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <BookOpen className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800">{entry.title}</p>
                <p className="text-xs text-slate-500">
                  {formatFileSize(entry.fileSize)} · {entry.totalPages} pages
                  {entry.progress ? ` · ${pct}% listened` : " · Not started"}
                </p>
                <p className="text-xs text-slate-400">
                  Upload the same file again to continue where you stopped.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRemove(entry.bookId)}
                aria-label={`Remove ${entry.title} from recent books`}
                className="rounded-full p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
