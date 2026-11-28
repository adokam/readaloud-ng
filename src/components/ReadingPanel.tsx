import { useEffect, useRef } from "react";
import { BookOpenText, Eye, EyeOff } from "lucide-react";
import type { TextChunk } from "../types";

interface Props {
  chunks: TextChunk[];
  currentIndex: number;
  visible: boolean;
  onToggle: () => void;
}

/**
 * Optional text panel. The chunk currently being read is highlighted and
 * scrolled into view so the text follows the narration.
 */
export default function ReadingPanel({ chunks, currentIndex, visible, onToggle }: Props) {
  const currentRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    if (visible && currentRef.current) {
      currentRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [currentIndex, visible]);

  return (
    <div className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
          <BookOpenText className="h-5 w-5 text-indigo-600" />
          Read along with the text
        </span>
        <span className="inline-flex items-center gap-1 text-sm text-slate-500">
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {visible ? "Hide" : "Show"}
        </span>
      </button>

      {visible && (
        <div className="max-h-[50vh] overflow-y-auto border-t border-slate-100 px-4 py-3">
          {chunks.map((chunk, i) => {
            const isCurrent = i === currentIndex;
            return (
              <p
                key={chunk.index}
                ref={isCurrent ? currentRef : undefined}
                className={`mb-3 rounded-lg px-2 py-1.5 text-[15px] leading-relaxed ${
                  isCurrent
                    ? "bg-indigo-50 text-slate-900 ring-1 ring-indigo-200"
                    : "text-slate-600"
                }`}
              >
                <span className="mb-0.5 block text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Page {chunk.startPage}
                  {chunk.chapter ? ` · ${chunk.chapter}` : ""}
                </span>
                {chunk.text}
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}
