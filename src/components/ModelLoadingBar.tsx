import React from 'react';
import { formatBytes } from 'runonweb/core';

interface ModelLoadingBarProps {
  progress: number | null;
  speed: number | null;
  status: string;
  elapsedMs: number;
  /** Short engine label, e.g. `WASM · Piper`. */
  engineLabel: string;
}

export const ModelLoadingBar: React.FC<ModelLoadingBarProps> = ({ progress, speed, status, elapsedMs, engineLabel }) => {
  if (progress == null) return null;
  const speedText = speed ? `${formatBytes(speed)}/s` : `${Math.round(progress)}%`;
  return (
    <div
      role="status"
      aria-live="polite"
      className="font-mono text-[11px] uppercase bg-stone-900/80 border border-stone-700/60 rounded-xl overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 border-b border-stone-700/60 px-3 py-2">
        <span className="text-stone-400 shrink-0">{engineLabel}</span>
        <span className="flex-1 truncate text-stone-200">{status || 'loading'}</span>
        <span className="text-amber-400 shrink-0">{(elapsedMs / 1000).toFixed(2)} s</span>
      </div>
      <div className="flex items-center gap-3 px-3 py-2.5">
        <progress
          className="h-1.5 flex-1 accent-amber-400"
          value={progress}
          max={100}
          aria-valuetext={`${Math.round(progress)}%${speed ? `, ${formatBytes(speed)}/s` : ''}`}
        />
        <span className="w-20 text-right text-amber-400">{speedText}</span>
      </div>
    </div>
  );
};
