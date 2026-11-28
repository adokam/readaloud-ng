import { Gauge, Volume2 } from "lucide-react";
import { SPEEDS, VOICE_LABEL } from "../types";

interface Props {
  speed: number;
  onSpeedChange: (speed: number) => void;
}

function formatSpeed(speed: number): string {
  return Number.isInteger(speed) ? String(speed) : speed.toFixed(2).replace(/0$/, "");
}

export default function VoiceSettings({ speed, onSpeedChange }: Props) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-slate-700">
        <Volume2 className="h-4 w-4 text-indigo-600" />
        <span className="font-medium">Voice:</span>
        <span>{VOICE_LABEL}</span>
      </div>

      <div>
        <label className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-700">
          <Gauge className="h-4 w-4 text-indigo-600" />
          Reading speed: {formatSpeed(speed)}x
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Reading speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onSpeedChange(s)}
              aria-pressed={speed === s}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                speed === s
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {formatSpeed(s)}x
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
