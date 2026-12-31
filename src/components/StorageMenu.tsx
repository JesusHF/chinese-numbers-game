import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HardDrive } from 'lucide-react';
import { clearAllModelCache, formatBytes, hasCachedModels, storageEstimate } from 'runonweb/core';
import { getLanguage } from '../languages';
import { CachedVoice, deleteVoice, listCachedVoices, SUPERTONIC_STORAGE_ID } from '../utils/voiceStorage';

interface StorageMenuProps {
  /** Called after cached voices were deleted so the app can drop its in-memory engine. */
  onCleared: () => void;
}

export const StorageMenu: React.FC<StorageMenuProps> = ({ onCleared }) => {
  const [open, setOpen] = useState(false);
  const [hasCache, setHasCache] = useState(false);
  const [voices, setVoices] = useState<[string, CachedVoice][]>([]);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const voiceNames: Record<string, { name: string }> = {
    ...getLanguage('zh').voices,
    [SUPERTONIC_STORAGE_ID]: { name: 'Supertonic 3 (Japanese voices)' },
  };

  const refresh = useCallback(async () => {
    try {
      const [map, est] = await Promise.all([listCachedVoices(), storageEstimate()]);
      setVoices([...map]);
      setUsage(est);
      setHasCache(map.size > 0);
    } catch {
      setVoices([]);
    }
  }, []);

  useEffect(() => {
    hasCachedModels().then(setHasCache).catch(() => setHasCache(false));
  }, []);

  useEffect(() => {
    if (open) void refresh();
    else setArmed(false);
  }, [open, refresh]);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleDelete = async (id: string, voice: CachedVoice) => {
    setDeleting(id);
    try {
      await deleteVoice(voice);
      onCleared();
    } finally {
      setDeleting(null);
      await refresh();
    }
  };

  const handleDeleteAll = async () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    setDeleting('*');
    try {
      await clearAllModelCache();
      onCleared();
    } finally {
      setDeleting(null);
      await refresh();
    }
  };

  const total = voices.reduce((n, [, v]) => n + v.bytes, 0);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Storage and settings"
        aria-expanded={open}
        title="Downloaded voices"
        className="relative p-2 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-stone-800 transition-colors"
      >
        <HardDrive className="w-5 h-5" />
        {hasCache && <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-400" />}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 z-50 bg-stone-900 border border-stone-700 rounded-xl shadow-2xl p-4 space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="bg-stone-800 rounded-lg py-2">
              <div className="text-lg font-semibold text-stone-100">{voices.length}</div>
              <div className="text-[11px] text-stone-400">Cached voices</div>
            </div>
            <div className="bg-stone-800 rounded-lg py-2">
              <div className="text-lg font-semibold text-stone-100">{formatBytes(total)}</div>
              <div className="text-[11px] text-stone-400">On disk</div>
            </div>
          </div>

          {voices.length === 0 ? (
            <p className="text-stone-400 text-center py-2">No voices cached yet</p>
          ) : (
            <ul className="space-y-2">
              {voices.map(([id, v]) => (
                <li key={id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-stone-100 truncate">{voiceNames[id]?.name ?? id}</div>
                    <div className="text-[11px] text-stone-400">
                      {v.urls.length} files · {formatBytes(v.bytes)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deleting !== null}
                    onClick={() => void handleDelete(id, v)}
                    className="px-2.5 py-1 rounded-lg text-xs bg-stone-800 text-stone-200 hover:bg-red-700 disabled:opacity-50"
                  >
                    {deleting === id ? 'Deleting…' : 'Delete'}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-stone-700 pt-3 space-y-2">
            {usage && (
              <p className="text-[11px] text-stone-400">
                Origin uses {formatBytes(usage.usage)} of {formatBytes(usage.quota)}.
              </p>
            )}
            <button
              type="button"
              disabled={deleting !== null || voices.length === 0}
              onClick={() => void handleDeleteAll()}
              className={`w-full px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50 ${
                armed ? 'bg-red-600 text-white' : 'bg-stone-800 text-stone-200 hover:bg-stone-700'
              }`}
            >
              {deleting === '*' ? 'Deleting…' : armed ? 'Confirm delete' : 'Delete all data'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
