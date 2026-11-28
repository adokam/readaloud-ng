import { Pause, Play, RotateCcw, RotateCw, SkipBack, SkipForward, Square, Loader2, RefreshCw } from "lucide-react";
import type { PlaybackState } from "../types";
import VoiceSettings from "./VoiceSettings";

interface Props {
  state: PlaybackState;
  generatingNext: boolean;
  error: string | null;
  speed: number;
  canPrevious: boolean;
  canNext: boolean;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeekBy: (seconds: number) => void;
  onSpeedChange: (speed: number) => void;
  onRetry: () => void;
}

export default function AudioPlayer(props: Props) {
  const { state, generatingNext, error, speed } = props;
  const isPlaying = state === "playing";
  const isLoading = state === "loading";

  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      {error && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p>{error}</p>
          <button
            type="button"
            onClick={props.onRetry}
            className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 text-sm font-medium text-white"
          >
            <RefreshCw className="h-4 w-4" /> Retry this section
          </button>
          <p className="mt-2 text-xs text-red-600">
            Your place in the book is saved — retrying continues from the same section.
          </p>
        </div>
      )}

      <div className="flex items-center justify-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={props.onPrevious}
          disabled={!props.canPrevious}
          aria-label="Previous section"
          className="rounded-full p-3 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
        >
          <SkipBack className="h-6 w-6" />
        </button>
        <button
          type="button"
          onClick={() => props.onSeekBy(-15)}
          disabled={state === "idle" || state === "ended"}
          aria-label="Rewind 15 seconds"
          className="rounded-full p-3 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
        >
          <RotateCcw className="h-6 w-6" />
        </button>

        {isPlaying ? (
          <button
            type="button"
            onClick={props.onPause}
            aria-label="Pause"
            className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-600 text-white shadow-md hover:bg-indigo-700"
          >
            <Pause className="h-8 w-8" />
          </button>
        ) : (
          <button
            type="button"
            onClick={state === "paused" ? props.onResume : props.onPlay}
            disabled={isLoading}
            aria-label={state === "paused" ? "Resume" : "Play"}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-600 text-white shadow-md hover:bg-indigo-700 disabled:opacity-60"
          >
            {isLoading ? (
              <Loader2 className="h-8 w-8 animate-spin" />
            ) : (
              <Play className="ml-1 h-8 w-8" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => props.onSeekBy(15)}
          disabled={state === "idle" || state === "ended"}
          aria-label="Forward 15 seconds"
          className="rounded-full p-3 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
        >
          <RotateCw className="h-6 w-6" />
        </button>
        <button
          type="button"
          onClick={props.onNext}
          disabled={!props.canNext}
          aria-label="Next section"
          className="rounded-full p-3 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
        >
          <SkipForward className="h-6 w-6" />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={props.onStop}
          disabled={state === "idle"}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <Square className="h-4 w-4" /> Stop
        </button>
        {generatingNext && (
          <span className="inline-flex items-center gap-1.5 text-sm text-indigo-700">
            <Loader2 className="h-4 w-4 animate-spin" /> Preparing next section…
          </span>
        )}
        {state === "ended" && (
          <span className="text-sm font-medium text-indigo-700">
            You finished the book.
          </span>
        )}
      </div>

      <div className="mt-4 border-t border-slate-100 pt-3">
        <VoiceSettings speed={speed} onSpeedChange={props.onSpeedChange} />
      </div>
    </div>
  );
}
