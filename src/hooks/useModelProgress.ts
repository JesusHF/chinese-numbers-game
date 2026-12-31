import { useCallback, useRef, useState } from 'react';
import type { ProgressInfo } from 'runonweb/core';

const SPEED_WINDOW_MS = 250;
const UI_THROTTLE_MS = 40;

export interface SpeedTracker {
  /** Feeds a `loaded` byte count taken at `now` (ms); returns the smoothed bytes/sec (0 if unknown). */
  update(loaded: number, now: number): number;
}

export function createSpeedTracker(): SpeedTracker {
  let lastBytes = 0;
  let lastTime = 0;
  let speed = 0;
  return {
    update(loaded, now) {
      if (lastTime === 0) {
        lastTime = now;
        lastBytes = loaded;
      } else if (now - lastTime >= SPEED_WINDOW_MS) {
        const delta = loaded - lastBytes;
        if (delta > 0) {
          const instant = delta / ((now - lastTime) / 1000);
          speed = speed === 0 ? instant : speed * 0.65 + instant * 0.35;
        }
        lastBytes = loaded;
        lastTime = now;
      }
      return speed;
    },
  };
}

export function formatProgressStatus(info: ProgressInfo, percent: number): string {
  return `${info.status}${info.file ? `: ${info.file}` : ''} (${Math.round(percent)}%)`;
}

export function useModelProgress() {
  const [progress, setProgress] = useState<number | null>(null);
  const [speed, setSpeed] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const tracker = useRef<SpeedTracker>(createSpeedTracker());
  const lastUi = useRef(0);

  const reset = useCallback(() => {
    tracker.current = createSpeedTracker();
    lastUi.current = 0;
    setProgress(null);
    setSpeed(null);
    setStatus('');
  }, []);

  const onProgress = useCallback((info: ProgressInfo) => {
    const now = performance.now();
    const currentSpeed = typeof info.loaded === 'number' ? tracker.current.update(info.loaded, now) : 0;
    if (typeof info.progress === 'number') {
      const done = info.progress >= 100 || info.status === 'ready' || info.status === 'done';
      if (!done && now - lastUi.current < UI_THROTTLE_MS) return;
      lastUi.current = now;
      setProgress(info.progress);
      setSpeed(currentSpeed || null);
      setStatus(formatProgressStatus(info, info.progress));
    } else if (info.status === 'preparing') {
      setProgress(100);
      setSpeed(null);
      setStatus('preparing voice…');
    }
  }, []);

  return { progress, speed, status, onProgress, reset };
}
