import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Settings } from 'lucide-react';
import { StorageMenu } from './StorageMenu';
import { GameSettings } from '../types/game';
import { LanguageId } from '../types/language';
import { LANGUAGES, getLanguage } from '../languages';
import { convertClassicNumber } from '../languages/zh/classicMode';
import { convertJapaneseClassicNumber } from '../languages/ja/classicMode';
import {
  audioPlayer,
  DEFAULT_DATE_WORD_GAP_MS,
  DEFAULT_PHONE_WORD_GAP_MS,
  DEFAULT_TIME_WORD_GAP_MS,
  DEFAULT_WORD_GAP_MS,
  getDefaultTokenGapMs,
  getTokenGapStepIndex,
  MAX_WORD_GAP_MS,
  MIN_WORD_GAP_MS,
  TOKEN_GAP_STEPS,
} from '../utils/audioPlayer';

interface HeaderProps {
  settings: GameSettings;
  onLanguageChange: (langId: LanguageId) => void;
  tokenGapMs: number;
  onTokenGapChange: (gapMs: number) => void;
  wordGapMs: number;
  onWordGapChange: (gapMs: number) => void;
  phoneWordGapMs: number;
  onPhoneWordGapChange: (gapMs: number) => void;
  dateWordGapMs: number;
  onDateWordGapChange: (gapMs: number) => void;
  timeWordGapMs: number;
  onTimeWordGapChange: (gapMs: number) => void;
  canEditAudioTiming: boolean;
  onStorageCleared: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  onLanguageChange,
  tokenGapMs,
  onTokenGapChange,
  wordGapMs,
  onWordGapChange,
  phoneWordGapMs,
  onPhoneWordGapChange,
  dateWordGapMs,
  onDateWordGapChange,
  timeWordGapMs,
  onTimeWordGapChange,
  canEditAudioTiming,
  onStorageCleared,
}) => {
  const [isGapOpen, setIsGapOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const lang = getLanguage(settings.language);
  const defaultTokenGapMs = getDefaultTokenGapMs(settings.language);
  const tokenGapStepIndex = getTokenGapStepIndex(tokenGapMs);

  useEffect(() => {
    if (!canEditAudioTiming && isGapOpen) {
      setIsGapOpen(false);
    }
  }, [canEditAudioTiming, isGapOpen]);

  useEffect(() => {
    if (!isGapOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsGapOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsGapOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isGapOpen]);

  const handleTest4321 = () => {
    const sample =
      settings.language === 'ja'
        ? convertJapaneseClassicNumber(4321)
        : convertClassicNumber(4321);
    audioPlayer.playTokens(
      sample.audioTokens,
      1.0,
      settings.language,
      settings.voice,
      undefined,
      tokenGapMs,
      wordGapMs
    );
  };

  const handleTestPhone = () => {
    const tokens =
      settings.language === 'ja'
        ? ['4', '3', '2', '1']
        : ['4', '3', '2', 'yao'];
    audioPlayer.playTokens(
      tokens,
      1.0,
      settings.language,
      settings.voice,
      undefined,
      tokenGapMs,
      phoneWordGapMs
    );
  };

  const handleTestDate = () => {
    const tokens =
      settings.language === 'ja'
        ? ['1', 'gatsu', 'tooka']
        : ['1', 'yue', '10', 'hao'];
    audioPlayer.playTokens(
      tokens,
      1.0,
      settings.language,
      settings.voice,
      undefined,
      tokenGapMs,
      dateWordGapMs
    );
  };

  const handleTestTime = () => {
    const tokens =
      settings.language === 'ja'
        ? ['yoji', 'han']
        : ['2_liang', 'dian', 'ban'];
    audioPlayer.playTokens(
      tokens,
      1.0,
      settings.language,
      settings.voice,
      undefined,
      tokenGapMs,
      timeWordGapMs
    );
  };

  // Dynamic accent colors per language
  const accentFrom = settings.language === 'ja' ? 'from-rose-600' : 'from-red-600';
  const accentTo = settings.language === 'ja' ? 'to-pink-500' : 'to-amber-500';
  const badgeBg = settings.language === 'ja' ? 'bg-rose-950' : 'bg-red-950';
  const badgeText = settings.language === 'ja' ? 'text-rose-300' : 'text-red-300';
  const badgeBorder = settings.language === 'ja' ? 'border-rose-800/60' : 'border-red-800/60';

  return (
    <header className="border-b border-stone-800 bg-stone-900/80 backdrop-blur sticky top-0 z-50 py-3 px-4 sm:py-4 sm:px-6">
      <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3 min-w-0">
          <div className={`w-10 h-10 shrink-0 rounded-xl bg-gradient-to-tr ${accentFrom} ${accentTo} flex items-center justify-center shadow-lg shadow-red-950/40`}>
            <span className="chinese-font text-white font-black text-xl">数</span>
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-lg text-stone-100 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{lang.uiText.title}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${badgeBg} ${badgeText} border ${badgeBorder} font-normal`}>
                {lang.uiText.badge}
              </span>
            </h1>
            <p className="text-xs text-stone-400">{lang.uiText.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto">
          {/* Language Selector Dropdown */}
          <select
            value={settings.language}
            onChange={(e) => onLanguageChange(e.target.value as LanguageId)}
            aria-label="Select language"
            className="flex-1 sm:flex-initial min-w-0 bg-stone-800/80 border border-stone-700/60 text-stone-100 px-3 py-1.5 rounded-lg text-xs font-medium focus:outline-none focus:border-red-500 cursor-pointer"
          >
            {(Object.keys(LANGUAGES) as LanguageId[]).map((langId) => {
              const l = LANGUAGES[langId];
              return (
                <option key={langId} value={langId}>
                  {l.flag} {l.nativeName} ({l.name})
                </option>
              );
            })}
          </select>

          {settings.language === 'zh' && canEditAudioTiming && (
            <StorageMenu onCleared={onStorageCleared} />
          )}

          <div className="relative shrink-0" ref={popoverRef}>
            {canEditAudioTiming ? (
              <button
                type="button"
                onClick={() => setIsGapOpen((prev) => !prev)}
                aria-expanded={isGapOpen}
                aria-label="Audio timing settings"
                title="Audio timing settings"
                className="flex items-center justify-center bg-stone-800/80 hover:bg-stone-800 border border-stone-700/60 hover:border-stone-600 p-2 rounded-lg text-stone-300 hover:text-stone-100 transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4 text-amber-400" />
              </button>
            ) : (
              <div
                aria-label="Audio timing settings unavailable during practice"
                title="Audio timing can be changed on the setup screen"
                className="flex items-center justify-center bg-stone-800/50 border border-stone-700/40 p-2 rounded-lg text-stone-500 opacity-60 cursor-not-allowed"
              >
                <Settings className="w-4 h-4" />
              </div>
            )}

            {canEditAudioTiming && isGapOpen && (
              <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-700 bg-stone-900/95 p-4 shadow-2xl backdrop-blur z-50 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-200">
                    Audio Timing
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onTokenGapChange(defaultTokenGapMs);
                      onWordGapChange(DEFAULT_WORD_GAP_MS);
                      onPhoneWordGapChange(DEFAULT_PHONE_WORD_GAP_MS);
                      onDateWordGapChange(DEFAULT_DATE_WORD_GAP_MS);
                      onTimeWordGapChange(DEFAULT_TIME_WORD_GAP_MS);
                    }}
                    className="inline-flex items-center space-x-1 text-[11px] text-stone-400 hover:text-stone-200 transition-colors"
                    title={`Reset to defaults (${defaultTokenGapMs}ms / ${DEFAULT_WORD_GAP_MS}ms / ${DEFAULT_PHONE_WORD_GAP_MS}ms / ${DEFAULT_DATE_WORD_GAP_MS}ms / ${DEFAULT_TIME_WORD_GAP_MS}ms)`}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-400">Counter gap</span>
                    <span className="font-mono font-semibold text-amber-400">
                      {tokenGapMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={TOKEN_GAP_STEPS.length - 1}
                    step={1}
                    value={tokenGapStepIndex}
                    onChange={(e) => onTokenGapChange(TOKEN_GAP_STEPS[Number(e.target.value)])}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-stone-500 font-mono">
                    <span>0ms (Seamless)</span>
                    <span>250ms</span>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-stone-800 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-400">Word gap</span>
                    <span className="font-mono font-semibold text-amber-400">
                      {wordGapMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={MIN_WORD_GAP_MS}
                    max={MAX_WORD_GAP_MS}
                    step={10}
                    value={wordGapMs}
                    onChange={(e) => onWordGapChange(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-stone-500 font-mono">
                    <span>0ms</span>
                    <span>500ms</span>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-stone-800 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-400">Phone numbers word gap</span>
                    <span className="font-mono font-semibold text-amber-400">
                      {phoneWordGapMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={MIN_WORD_GAP_MS}
                    max={MAX_WORD_GAP_MS}
                    step={10}
                    value={phoneWordGapMs}
                    onChange={(e) => onPhoneWordGapChange(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-stone-500 font-mono">
                    <span>0ms</span>
                    <span>500ms</span>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-stone-800 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-400">Dates word gap</span>
                    <span className="font-mono font-semibold text-amber-400">
                      {dateWordGapMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={MIN_WORD_GAP_MS}
                    max={MAX_WORD_GAP_MS}
                    step={10}
                    value={dateWordGapMs}
                    onChange={(e) => onDateWordGapChange(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-stone-500 font-mono">
                    <span>0ms</span>
                    <span>500ms</span>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-stone-800 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-400">Time word gap</span>
                    <span className="font-mono font-semibold text-amber-400">
                      {timeWordGapMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={MIN_WORD_GAP_MS}
                    max={MAX_WORD_GAP_MS}
                    step={10}
                    value={timeWordGapMs}
                    onChange={(e) => onTimeWordGapChange(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-stone-500 font-mono">
                    <span>0ms</span>
                    <span>500ms</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleTest4321}
                    className="py-2 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-medium text-stone-100 flex items-center justify-start space-x-1.5 transition-colors cursor-pointer"
                    title="Test classic number (4321)"
                  >
                    <Play className="w-3 h-3 text-amber-400 fill-current shrink-0" />
                    <span>Classic (4321)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTestPhone}
                    className="py-2 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-medium text-stone-100 flex items-center justify-start space-x-1.5 transition-colors cursor-pointer"
                    title="Test phone number (4321)"
                  >
                    <Play className="w-3 h-3 text-amber-400 fill-current shrink-0" />
                    <span>Phone (4321)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTestDate}
                    className="py-2 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-medium text-stone-100 flex items-center justify-start space-x-1.5 transition-colors cursor-pointer"
                    title="Test date (01-10)"
                  >
                    <Play className="w-3 h-3 text-amber-400 fill-current shrink-0" />
                    <span>Date (01-10)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTestTime}
                    className="py-2 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-medium text-stone-100 flex items-center justify-start space-x-1.5 transition-colors cursor-pointer"
                    title={settings.language === 'ja' ? 'Test time (4:30)' : 'Test time (2:30)'}
                  >
                    <Play className="w-3 h-3 text-amber-400 fill-current shrink-0" />
                    <span>{settings.language === 'ja' ? 'Time (4:30)' : 'Time (2:30)'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
