import React, { useEffect, useState } from 'react';
import {
  GameSettings,
  NumberTypeId,
  DifficultyId,
  TtsMode,
  DIFFICULTIES,
  RANGE_MIN_OPTIONS,
  RANGE_MAX_OPTIONS,
  DEFAULT_RANGES_BY_DIFFICULTY
} from '../types/game';
import { VoiceConfig } from '../types/language';
import { getLanguage } from '../languages';
import { audioPlayer } from '../utils/audioPlayer';
import {
  formatTtsTimingDebug,
  realtimeTts,
  RealtimeTtsHealth,
  RealtimeTtsTiming,
  TTS_MODE_META,
} from '../utils/realtimeTts';
import { Hash, Phone, Calendar, Clock, Play, Eye, EyeOff, Volume2, Cpu, RefreshCw } from 'lucide-react';

interface SetupScreenProps {
  settings: GameSettings;
  onUpdateSettings: (newSettings: GameSettings) => void;
  onStartGame: () => void;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({
  settings,
  onUpdateSettings,
  onStartGame,
}) => {
  const lang = getLanguage(settings.language);
  const voices = lang.voices;
  const [ttsHealth, setTtsHealth] = useState<RealtimeTtsHealth | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [previewTiming, setPreviewTiming] = useState<RealtimeTtsTiming | null>(null);

  const refreshHealth = async () => {
    setIsCheckingHealth(true);
    const health = await realtimeTts.checkHealth();
    setTtsHealth(health);
    setIsCheckingHealth(false);
  };

  useEffect(() => {
    void refreshHealth();
  }, []);

  const handleTtsModeSelect = (mode: TtsMode) => {
    onUpdateSettings({ ...settings, ttsMode: mode });
    setPreviewTiming(null);
  };

  const handlePreviewTts = async () => {
    const sampleText = '四千三百二十一';
    if (settings.ttsMode === 'precompiled') {
      const start = performance.now();
      await audioPlayer.playTokens(
        settings.language === 'ja'
          ? ['4', '1000', '300', '2', '10', '1']
          : ['4', '1000', '3', '100', '2', '10', '1'],
        1.0,
        settings.language,
        settings.voice
      );
      setPreviewTiming({
        engine: 'precompiled',
        genMs: 0,
        totalMs: 0,
        waitMs: performance.now() - start,
        cached: true,
        status: 'ready',
        text: sampleText,
      });
      return;
    }

    setPreviewTiming({
      engine: settings.ttsMode,
      genMs: 0,
      totalMs: 0,
      waitMs: 0,
      cached: false,
      status: 'loading',
      text: sampleText,
    });

    try {
      const { entry, cached, waitMs } = await realtimeTts.synthesize(
        sampleText,
        settings.ttsMode,
        settings.language,
        settings.voice,
        1.0
      );
      setPreviewTiming({
        engine: settings.ttsMode,
        genMs: entry.genMs,
        totalMs: entry.totalMs,
        waitMs,
        modelLoadMs: entry.modelLoadMs,
        device: entry.device,
        voice: entry.voice,
        cached,
        status: 'ready',
        text: sampleText,
      });
      await audioPlayer.playBuffer(entry.buffer, 1.0);
    } catch (err) {
      setPreviewTiming({
        engine: settings.ttsMode,
        genMs: 0,
        totalMs: 0,
        waitMs: 0,
        cached: false,
        status: 'error',
        text: sampleText,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleTypeSelect = (type: NumberTypeId) => {
    onUpdateSettings({ ...settings, numberType: type });
  };

  const handleDifficultySelect = (diff: DifficultyId) => {
    const defaultRange = DEFAULT_RANGES_BY_DIFFICULTY[diff];
    onUpdateSettings({
      ...settings,
      difficulty: diff,
      range: defaultRange,
    });
  };

  const handleVoiceToggle = (voiceId: string) => {
    onUpdateSettings({ ...settings, voice: voiceId });
    // Play a preview sound (e.g. '8')
    audioPlayer.playTokens(['8'], 1.0, settings.language, voiceId);
  };

  const handleMinChange = (minVal: number) => {
    let newMax = settings.range.max;
    if (minVal > newMax) {
      const validMax = RANGE_MAX_OPTIONS.find((v) => v >= minVal) || RANGE_MAX_OPTIONS[RANGE_MAX_OPTIONS.length - 1];
      newMax = validMax;
    }
    onUpdateSettings({
      ...settings,
      range: { min: minVal, max: newMax },
    });
  };

  const handleMaxChange = (maxVal: number) => {
    let newMin = settings.range.min;
    if (maxVal < newMin) {
      const validMins = [...RANGE_MIN_OPTIONS].reverse();
      newMin = validMins.find((v) => v <= maxVal) || 0;
    }
    onUpdateSettings({
      ...settings,
      range: { min: newMin, max: maxVal },
    });
  };

  // Language-specific mode descriptions
  const modeDescriptions = {
    classic: settings.language === 'ja'
      ? 'Standard positional values (百, 千, 万, 億) across any chosen range.'
      : 'Standard positional values (百, 千, 万, 亿) across any chosen range.',
    phone: settings.language === 'ja'
      ? 'Digit-by-digit cadence for Japanese phone numbers (090, 080, 070).'
      : <>Digit-by-digit cadence where 1 is spoken as <strong className="text-amber-300">yāo (幺)</strong>.</>,
    date: settings.language === 'ja'
      ? 'Japanese dates with native day readings (ついたち, ふつか, みっか...).'
      : 'Months (月) & days (号), with optional year (年) prefix.',
    time: settings.language === 'ja'
      ? '12-hour clock times with irregular hours (よじ, しちじ, くじ) & minute readings.'
      : '12-hour clock times with 两点, 半, 一刻, 三刻, and 差五分/差十分.',
  };

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 space-y-8">
      {/* Real-time TTS Engine Selector */}
      <div className="bg-stone-800/60 border border-stone-700/60 rounded-2xl p-4 sm:p-5 shadow-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Cpu className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-stone-200">TTS Engine (Real-time Test)</h2>
          </div>

          <div className="flex items-center space-x-2 text-[11px]">
            {ttsHealth?.status === 'ok' ? (
              <span className="text-emerald-400 font-mono">
                server ok • edge:{ttsHealth.edgeTtsAvailable ? '✓' : '✗'} • cb:{ttsHealth.chatterboxAvailable ? `${ttsHealth.device ?? 'ok'}${ttsHealth.chatterboxLoaded ? ' loaded' : ''}` : '✗'}
              </span>
            ) : (
              <span className="text-amber-400/90 font-mono">
                {ttsHealth ? 'server offline' : 'checking server...'}
              </span>
            )}
            <button
              type="button"
              onClick={() => void refreshHealth()}
              disabled={isCheckingHealth}
              className="p-1 rounded bg-stone-900 border border-stone-700 text-stone-400 hover:text-stone-200 disabled:opacity-50"
              title="Recheck local TTS server status"
            >
              <RefreshCw className={`w-3 h-3 ${isCheckingHealth ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(['edge-tts', 'chatterbox', 'precompiled'] as TtsMode[]).map((mode) => {
            const meta = TTS_MODE_META[mode];
            const isSelected = settings.ttsMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => handleTtsModeSelect(mode)}
                className={`p-3 rounded-xl border text-left transition-all ${
                  isSelected
                    ? 'bg-red-950/40 border-red-500 shadow-md shadow-red-950/20'
                    : 'bg-stone-900/60 border-stone-700/50 hover:border-stone-600'
                }`}
              >
                <div className="text-xs font-bold text-stone-100">{meta.label}</div>
                <div className="text-[11px] text-stone-400 mt-0.5">{meta.hint}</div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handlePreviewTts()}
            className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-700/80 border border-stone-700 text-xs font-medium text-stone-200 inline-flex items-center space-x-1.5 transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5 text-amber-400" />
            <span>Test sample (4,321)</span>
          </button>

          {previewTiming && (
            <span
              className={`text-[11px] font-mono ${
                previewTiming.status === 'error'
                  ? 'text-red-400'
                  : previewTiming.status === 'loading'
                  ? 'text-amber-300'
                  : 'text-emerald-300'
              }`}
            >
              {formatTtsTimingDebug(previewTiming)}
            </span>
          )}
        </div>
      </div>

      {/* 1. Difficulty Section (Speed & Visual Aid) + Compact Voice Switch Toggle */}
      <div className="bg-stone-800/60 border border-stone-700/60 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-stone-200 flex items-center space-x-2">
            <span className="w-6 h-6 rounded-full bg-red-600/20 text-red-400 flex items-center justify-center text-xs font-bold">1</span>
            <span>Difficulty (Speed & Visual Aid)</span>
          </h2>

          {/* Compact Voice Switch Toggle */}
          <div className="flex items-center space-x-2 bg-stone-900/90 border border-stone-700/70 p-1 rounded-xl">
            <span className="text-[11px] text-stone-400 pl-1.5 pr-0.5 font-medium flex items-center space-x-1">
              <Volume2 className="w-3 h-3 text-amber-400" />
              <span>Voice:</span>
            </span>
            {Object.keys(voices).map((vId) => {
              const voice: VoiceConfig = voices[vId];
              const isSelected = settings.voice === vId;
              return (
                <button
                  key={vId}
                  type="button"
                  onClick={() => handleVoiceToggle(vId)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 ${
                    isSelected
                      ? 'bg-red-600 text-white shadow-sm font-semibold'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                  }`}
                  title={`Switch to ${voice.name} (${voice.gender}) natural voice`}
                >
                  <span>{voice.avatar}</span>
                  <span>{voice.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(Object.keys(DIFFICULTIES) as DifficultyId[]).map((diffId) => {
            const conf = DIFFICULTIES[diffId];
            const isSelected = settings.difficulty === diffId;
            return (
              <button
                key={diffId}
                type="button"
                onClick={() => handleDifficultySelect(diffId)}
                className={`p-4 rounded-xl border text-left transition-all ${
                  isSelected
                    ? 'bg-amber-950/30 border-amber-500 shadow-md shadow-amber-950/20'
                    : 'bg-stone-900/60 border-stone-700/50 hover:border-stone-600'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-stone-100">{conf.name}</span>
                  <span className="text-xs px-2 py-0.5 rounded font-mono font-semibold bg-stone-800 text-amber-300 border border-stone-700">
                    {conf.speed}x speed
                  </span>
                </div>

                <div className="flex items-center space-x-2 text-xs text-stone-400">
                  {conf.visualClues ? (
                    <span className="flex items-center space-x-1 text-emerald-400">
                      <Eye className="w-3.5 h-3.5" />
                      <span>Visual {settings.language === 'ja' ? 'Kanji & Kana' : 'Hanzi & Pinyin'}</span>
                    </span>
                  ) : (
                    <span className="flex items-center space-x-1 text-amber-400 font-medium">
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Strict Audio-Only</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Number Type Section */}
      <div className="bg-stone-800/60 border border-stone-700/60 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-stone-200 flex items-center space-x-2">
            <span className="w-6 h-6 rounded-full bg-red-600/20 text-red-400 flex items-center justify-center text-xs font-bold">2</span>
            <span>Select Number Type</span>
          </h2>
          <span className="text-xs text-stone-400">{lang.uiText.typeHint}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Classic */}
          <button
            type="button"
            onClick={() => handleTypeSelect('classic')}
            className={`p-4 rounded-xl border text-left transition-all relative overflow-hidden ${
              settings.numberType === 'classic'
                ? 'bg-red-950/40 border-red-500 shadow-md shadow-red-950/30'
                : 'bg-stone-900/60 border-stone-700/50 hover:border-stone-600'
            }`}
          >
            <div className="flex items-center space-x-3 mb-2">
              <div className={`p-2 rounded-lg ${settings.numberType === 'classic' ? 'bg-red-500 text-white' : 'bg-stone-800 text-stone-400'}`}>
                <Hash className="w-5 h-5" />
              </div>
              <span className="font-semibold text-stone-100">Classic Numbers</span>
            </div>
            <p className="text-xs text-stone-400 leading-relaxed">
              {modeDescriptions.classic}
            </p>
          </button>

          {/* Phone */}
          <button
            type="button"
            onClick={() => handleTypeSelect('phone')}
            className={`p-4 rounded-xl border text-left transition-all relative overflow-hidden ${
              settings.numberType === 'phone'
                ? 'bg-red-950/40 border-red-500 shadow-md shadow-red-950/30'
                : 'bg-stone-900/60 border-stone-700/50 hover:border-stone-600'
            }`}
          >
            <div className="flex items-center space-x-3 mb-2">
              <div className={`p-2 rounded-lg ${settings.numberType === 'phone' ? 'bg-red-500 text-white' : 'bg-stone-800 text-stone-400'}`}>
                <Phone className="w-5 h-5" />
              </div>
              <span className="font-semibold text-stone-100">Phone Numbers</span>
            </div>
            <p className="text-xs text-stone-400 leading-relaxed">
              {modeDescriptions.phone}
            </p>
          </button>

          {/* Dates */}
          <button
            type="button"
            onClick={() => handleTypeSelect('date')}
            className={`p-4 rounded-xl border text-left transition-all relative overflow-hidden ${
              settings.numberType === 'date'
                ? 'bg-red-950/40 border-red-500 shadow-md shadow-red-950/30'
                : 'bg-stone-900/60 border-stone-700/50 hover:border-stone-600'
            }`}
          >
            <div className="flex items-center space-x-3 mb-2">
              <div className={`p-2 rounded-lg ${settings.numberType === 'date' ? 'bg-red-500 text-white' : 'bg-stone-800 text-stone-400'}`}>
                <Calendar className="w-5 h-5" />
              </div>
              <span className="font-semibold text-stone-100">Dates</span>
            </div>
            <p className="text-xs text-stone-400 leading-relaxed">
              {modeDescriptions.date}
            </p>
          </button>

          {/* Time */}
          <button
            type="button"
            onClick={() => handleTypeSelect('time')}
            className={`p-4 rounded-xl border text-left transition-all relative overflow-hidden ${
              settings.numberType === 'time'
                ? 'bg-red-950/40 border-red-500 shadow-md shadow-red-950/30'
                : 'bg-stone-900/60 border-stone-700/50 hover:border-stone-600'
            }`}
          >
            <div className="flex items-center space-x-3 mb-2">
              <div className={`p-2 rounded-lg ${settings.numberType === 'time' ? 'bg-red-500 text-white' : 'bg-stone-800 text-stone-400'}`}>
                <Clock className="w-5 h-5" />
              </div>
              <span className="font-semibold text-stone-100">Time</span>
            </div>
            <p className="text-xs text-stone-400 leading-relaxed">
              {modeDescriptions.time}
            </p>
          </button>
        </div>

        {/* Date options conditional toggle */}
        {settings.numberType === 'date' && (
          <div className="mt-3 p-3 bg-stone-900/80 rounded-xl border border-stone-700/50 flex items-center justify-between">
            <span className="text-xs text-stone-300">
              Include Years in dates (e.g. 2024年)?
            </span>
            <label className="flex items-center cursor-pointer space-x-2">
              <input
                type="checkbox"
                checked={settings.dateOptions.includeYears}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    dateOptions: { includeYears: e.target.checked },
                  })
                }
                className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-stone-600 bg-stone-800"
              />
              <span className="text-xs font-medium text-stone-300">Include Years</span>
            </label>
          </div>
        )}

        {/* Time options conditional toggles */}
        {settings.numberType === 'time' && (
          <div className="mt-3 p-3 bg-stone-900/80 rounded-xl border border-stone-700/50 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-stone-300">
                {settings.language === 'ja'
                  ? 'Use colloquial half-past (半 / はん) for :30?'
                  : 'Use colloquial forms (一刻, 半, 三刻, 差五分/差十分)?'}
              </span>
              <label className="flex items-center cursor-pointer space-x-2 shrink-0">
                <input
                  type="checkbox"
                  checked={settings.timeOptions.useColloquial}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      timeOptions: { ...settings.timeOptions, useColloquial: e.target.checked },
                    })
                  }
                  className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-stone-600 bg-stone-800"
                />
                <span className="text-xs font-medium text-stone-300">Colloquial</span>
              </label>
            </div>

            {settings.language === 'zh' && (
              <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-stone-800">
                <div>
                  <span className="text-xs text-stone-300 block">
                    Include 「分」 (fēn) after numeric minutes?
                  </span>
                  <span className="text-[11px] text-stone-500">
                    Always kept when minutes are exactly :10 (e.g. 三点十分)
                  </span>
                </div>
                <label className="flex items-center cursor-pointer space-x-2 shrink-0">
                  <input
                    type="checkbox"
                    checked={settings.timeOptions.includeFen}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        timeOptions: { ...settings.timeOptions, includeFen: e.target.checked },
                      })
                    }
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-stone-600 bg-stone-800"
                  />
                  <span className="text-xs font-medium text-stone-300">Include 「分」</span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Japanese-only phone separator toggle */}
        {settings.language === 'ja' && settings.numberType === 'phone' && (
          <div className="mt-3 p-3 bg-stone-900/80 rounded-xl border border-stone-700/50 flex items-center justify-between">
            <span className="text-xs text-stone-300">
              Say 「の」 between number groups?
            </span>
            <label className="flex items-center cursor-pointer space-x-2">
              <input
                type="checkbox"
                checked={settings.phoneOptions.includeNo}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    phoneOptions: { includeNo: e.target.checked },
                  })
                }
                className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-stone-600 bg-stone-800"
              />
              <span className="text-xs font-medium text-stone-300">Include 「の」</span>
            </label>
          </div>
        )}
      </div>

      {/* 3. Number Range Section */}
      {settings.numberType === 'classic' && (
        <div className="bg-stone-800/60 border border-stone-700/60 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-stone-200 flex items-center space-x-2">
              <span className="w-6 h-6 rounded-full bg-red-600/20 text-red-400 flex items-center justify-center text-xs font-bold">3</span>
              <span>Number Range</span>
            </h2>
            <span className="text-xs text-amber-400/90 font-mono">
              Current: {settings.range.min.toLocaleString()} → {settings.range.max.toLocaleString()}
            </span>
          </div>

          <p className="text-xs text-stone-400">
            Study any number bracket. Defaults are tailored per difficulty level, but can be fully customized:
          </p>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-stone-300">From (Minimum)</label>
              <select
                value={settings.range.min}
                onChange={(e) => handleMinChange(Number(e.target.value))}
                className="w-full bg-stone-900 border border-stone-700 text-stone-100 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-red-500"
              >
                {RANGE_MIN_OPTIONS.map((val) => (
                  <option key={val} value={val}>
                    {val.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-stone-300">To (Maximum)</label>
              <select
                value={settings.range.max}
                onChange={(e) => handleMaxChange(Number(e.target.value))}
                className="w-full bg-stone-900 border border-stone-700 text-stone-100 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-red-500"
              >
                {RANGE_MAX_OPTIONS.map((val) => (
                  <option key={val} value={val} disabled={val < settings.range.min}>
                    {val.toLocaleString()} {val < settings.range.min ? '(Below Min)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Start Button */}
      <div className="pt-2">
        <button
          type="button"
          onClick={onStartGame}
          className="w-full py-4 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-bold text-base flex items-center justify-center space-x-2 shadow-xl shadow-red-950/50 transition-all active:scale-[0.99]"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>Start Practice</span>
        </button>
      </div>
    </div>
  );
};
