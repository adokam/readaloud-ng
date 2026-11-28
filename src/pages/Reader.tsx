import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, FileText, Trash2 } from "lucide-react";
import AudioPlayer from "../components/AudioPlayer";
import ProgressBar from "../components/ProgressBar";
import ReadingPanel from "../components/ReadingPanel";
import { useAudioQueue } from "../hooks/useAudioQueue";
import { useReadingProgress } from "../hooks/useReadingProgress";
import { formatFileSize } from "../services/pdfService";
import { recordBookOpened } from "../services/storageService";
import { VOICE_LABEL, type ExtractedBook } from "../types";

interface Props {
  book: ExtractedBook;
  resumeFrom: number | null;
  onClose: () => void;
  onRemove: () => void;
}

export default function Reader({ book, resumeFrom, onClose, onRemove }: Props) {
  const [showText, setShowText] = useState(true);
  const [resumeOffer, setResumeOffer] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const { progress, update } = useReadingProgress(book);
  const progressRef = useRef(progress);
  progressRef.current = progress;

  // When a saved position exists for this book, offer to resume from it.
  useEffect(() => {
    if (resumeFrom !== null && resumeFrom > 0) {
      setResumeOffer(resumeFrom);
    }
  }, [resumeFrom]);

  const handleChunkChange = useCallback(
    (index: number) => {
      update({ chunkIndex: index, timeInChunk: 0 });
    },
    [update],
  );

  const audio = useAudioQueue(book.chunks, handleChunkChange);

  // Record the book in the recent list.
  useEffect(() => {
    void recordBookOpened({
      bookId: book.bookId,
      title: book.title,
      fileName: book.fileName,
      fileSize: book.fileSize,
      totalPages: book.totalPages,
      chunkCount: book.chunks.length,
    });
  }, [book]);

  // Track elapsed listening time while playing.
  useEffect(() => {
    if (audio.state !== "playing") return;
    const timer = window.setInterval(() => {
      setElapsed((e) => e + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [audio.state]);

  // Persist elapsed time and position when playback pauses or stops.
  useEffect(() => {
    if (audio.state === "paused" || audio.state === "ended") {
      update({
        chunkIndex: audio.currentIndex,
        timeInChunk: audio.currentTime,
        elapsedSeconds: progressRef.current.elapsedSeconds + elapsed,
      });
      setElapsed(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio.state]);

  // Keep the chosen speed in saved progress.
  useEffect(() => {
    update({ speed: audio.speed });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio.speed]);

  const currentChunk = book.chunks[audio.currentIndex];
  const totalChunks = book.chunks.length;
  const progressFraction =
    totalChunks > 0 ? (audio.currentIndex + (audio.duration > 0 ? audio.currentTime / audio.duration : 0)) / totalChunks : 0;
  const elapsedTotal = progress.elapsedSeconds + elapsed;

  const startPlayback = (index: number) => {
    setResumeOffer(null);
    audio.play(index);
  };

  const handleStop = () => {
    update({
      chunkIndex: audio.currentIndex,
      timeInChunk: 0,
      elapsedSeconds: progressRef.current.elapsedSeconds + elapsed,
    });
    setElapsed(0);
    audio.stop();
  };

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-10 pt-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-200/60"
        >
          <ArrowLeft className="h-4 w-4" /> Library
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50"
        >
          <Trash2 className="h-4 w-4" /> Remove book
        </button>
      </div>

      {resumeOffer !== null && (
        <div className="mt-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
          <p className="text-sm font-semibold text-indigo-900">
            Welcome back — you stopped at section {resumeOffer + 1} of {totalChunks}.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => startPlayback(resumeOffer)}
              className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Resume from section {resumeOffer + 1}
            </button>
            <button
              type="button"
              onClick={() => {
                setResumeOffer(null);
                audio.play(0);
              }}
              className="rounded-full border border-indigo-300 bg-white px-4 py-2 text-sm font-medium text-indigo-700"
            >
              Start from the beginning
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 flex gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <span className="flex h-20 w-16 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <FileText className="h-9 w-9" />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold leading-snug text-slate-900">{book.title}</h1>
          <p className="mt-0.5 truncate text-sm text-slate-500">{book.fileName}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatFileSize(book.fileSize)} · {book.totalPages} pages · {totalChunks} sections
          </p>
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
            <BookOpen className="h-3.5 w-3.5" />
            {VOICE_LABEL}
          </p>
        </div>
      </div>

      <div className="mt-3">
        <ProgressBar
          progress={progressFraction}
          currentPage={currentChunk?.startPage ?? 1}
          totalPages={book.totalPages}
          chapter={currentChunk?.chapter}
          elapsedSeconds={elapsedTotal}
        />
      </div>

      <div className="mt-3">
        <AudioPlayer
          state={audio.state}
          generatingNext={audio.generatingNext}
          error={audio.error}
          speed={audio.speed}
          canPrevious={audio.currentIndex > 0}
          canNext={audio.currentIndex < totalChunks - 1}
          modelProgress={audio.modelProgress}
          onPlay={() => startPlayback(audio.currentIndex)}
          onPause={audio.pause}
          onResume={audio.resume}
          onStop={handleStop}
          onPrevious={audio.previous}
          onNext={audio.next}
          onSeekBy={audio.seekBy}
          onSpeedChange={audio.setSpeed}
          onRetry={audio.retry}
        />
      </div>

      <div className="mt-3">
        <ReadingPanel
          chunks={book.chunks}
          currentIndex={audio.currentIndex}
          visible={showText}
          onToggle={() => setShowText((v) => !v)}
        />
      </div>

      <p className="mt-4 text-center text-xs leading-relaxed text-slate-500">
        Your book and your place in it stay on this device. The free voice
        is generated on your device with Kokoro; the voice model downloads
        once from Hugging Face (about 90 MB) and is then saved on your
        device. No account, no key, no paid service.
      </p>
    </div>
  );
}
