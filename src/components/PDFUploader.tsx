import { useRef, useState } from "react";
import { FileText, Loader2, UploadCloud, X } from "lucide-react";
import { formatFileSize } from "../services/pdfService";

interface Props {
  loading: boolean;
  extractProgress: number;
  error: string | null;
  onFile: (file: File) => void;
  onClearError: () => void;
}

export default function PDFUploader({ loading, extractProgress, error, onFile, onClearError }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [picked, setPicked] = useState<File | null>(null);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setPicked(file);
    onFile(file);
  };

  return (
    <div className="w-full">
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <button
        type="button"
        disabled={loading}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${
          dragOver
            ? "border-indigo-500 bg-indigo-50"
            : "border-slate-300 bg-white hover:border-indigo-400 hover:bg-indigo-50/50"
        } ${loading ? "opacity-70" : ""}`}
      >
        {loading ? (
          <Loader2 className="h-10 w-10 animate-spin text-indigo-600" />
        ) : (
          <UploadCloud className="h-10 w-10 text-indigo-600" />
        )}
        <span className="text-base font-semibold text-slate-800">
          {loading ? "Reading your PDF…" : "Upload a PDF book"}
        </span>
        <span className="text-sm text-slate-500">
          Tap to choose a file, or drag and drop it here. Text-based PDFs only.
        </span>
        {loading && (
          <span className="mt-1 text-sm font-medium text-indigo-700">
            Extracting text… {Math.round(extractProgress * 100)}%
          </span>
        )}
        {picked && !loading && (
          <span className="mt-1 flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-sm text-indigo-700">
            <FileText className="h-4 w-4" />
            {picked.name} · {formatFileSize(picked.size)}
          </span>
        )}
      </button>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="flex-1">{error}</p>
          <button
            type="button"
            onClick={onClearError}
            aria-label="Dismiss error"
            className="rounded-full p-1 hover:bg-red-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
