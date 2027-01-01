import React, { useEffect, useRef, useState } from 'react';
import {
  GameSettings,
  NumberTypeId,
  DifficultyId,
  DIFFICULTIES,
  RANGE_MIN_OPTIONS,
  QUESTION_COUNT_OPTIONS,
  RANGE_MAX_OPTIONS,
  DEFAULT_RANGES_BY_DIFFICULTY
} from '../types/game';
import { LanguageId, TTSEngine, VoiceConfig } from '../types/language';
import { getLanguage } from '../languages';
import { audioPlayer } from '../utils/audioPlayer';
import { SPEED_RANGES, SPEED_STEP, getDifficultySpeed, setDifficultySpeed } from '../utils/difficultySpeed';
import { useModelProgress } from '../hooks/useModelProgress';
import { ModelLoadingBar } from './ModelLoadingBar';
import { Hash, Phone, Calendar, Clock, Play, Eye, EyeOff, Volume2, Square } from 'lucide-react';

const ENGINE_INFO: Record<TTSEngine, { name: string; runtime: string; bar: string }> = {
  piper: { name: 'Piper', runtime: 'WASM', bar: 'WASM · Piper' },
  supertonic: { name: 'Supertonic 3', runtime: 'WebGPU (WASM fallback)', bar: 'Supertonic 3' },
};

const TEST_TEXTS: Record<LanguageId, string> = {
  zh: '你好，欢迎使用浏览器语音合成。这段声音完全在你的设备上生成，不会上传任何数据。',
  ja: 'こんにちは、ブラウザ音声合成へようこそ。この音声はお使いの端末だけで生成され、データは送信されません。',
};

interface SetupScreenProps {
  settings: GameSettings;
  onUpdateSettings: (newSettings: GameSettings) => void;
  onStartGame: () => void;
  /** Changes when cached voices were cleared, forcing the selected voice to be loaded again. */
  voiceEpoch?: number;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({
  settings,
  onUpdateSettings,
  onStartGame,
  voiceEpoch = 0,
}) => {
  const lang = getLanguage(settings.language);
  const voices = lang.voices;
  const engineInfo = ENGINE_INFO[lang.ttsEngine];
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [loadDurationMs, setLoadDurationMs] = useState<number | null>(null);
  const [speeds, setSpeeds] = useState<Record<DifficultyId, number>>(() => ({
    easy: getDifficultySpeed('easy'),
    medium: getDifficultySpeed('medium'),
    hard: getDifficultySpeed('hard'),
  }));
  const [testTexts, setTestTexts] = useState<Record<LanguageId, string>>(TEST_TEXTS);
  const testText = testTexts[settings.language];
  const [speakSource, setSpeakSource] = useState<'voice' | 'difficulty'>('voice');
  const [speakState, setSpeakState] = useState<'idle' | 'synthesizing' | 'playing'>('idle');
  const [testError, setTestError] = useState<string | null>(null);
  const { progress, speed, status, onProgress, reset } = useModelProgress();
  const lastReadyVoice = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onUpdateRef = useRef(onUpdateSettings);
  onUpdateRef.current = onUpdateSettings;

  // Downloads (or reads from cache) the selected voice's TTS model and prepares it.
  useEffect(() => {
    let cancelled = false;
    const voiceId = settings.voice;
    const startedAt = performance.now();
    reset();
    setLoadError(null);
    setLoading(true);
    setElapsedMs(0);
    setLoadDurationMs(null);
    const timer = window.setInterval(() => setElapsedMs(performance.now() - startedAt), 100);

    audioPlayer
      .preloadVoice(settings.language, voiceId, onProgress)
      .then(() => {
        if (cancelled) return;
        lastReadyVoice.current = voiceId;
        setLoadDurationMs(performance.now() - startedAt);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        const fallback = lastReadyVoice.current;
        if (fallback && fallback !== voiceId) {
          onUpdateRef.current({ ...settingsRef.current, voice: fallback });
        }
      })
      .finally(() => {
        window.clearInterval(timer);
        if (cancelled) return;
        reset();
        setLoading(false);
      });

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.language, settings.voice, voiceEpoch]);

  const activeVoice: VoiceConfig | undefined = voices[settings.voice];
  const preparing = status.startsWith('preparing');
  const statusLabel = loadError
    ? 'Error'
    : loading
      ? preparing ? 'Preparing voice…' : progress != null ? `Downloading… ${Math.round(progress)}%` : 'Loading…'
      : loadDurationMs != null ? 'Done' : 'Idle';
  const statusColor = loadError ? 'text-red-400' : loading ? 'text-amber-400' : 'text-emerald-400';
  const loadTimeLabel = loadDurationMs == null
    ? loading ? `${(elapsedMs / 1000).toFixed(1)} s…` : '—'
    : loadDurationMs < 1000 ? `${Math.round(loadDurationMs)} ms` : `${(loadDurationMs / 1000).toFixed(2)} s`;

  const handleSpeak = async (source: 'voice' | 'difficulty') => {
    if (speakState === 'playing' && speakSource === source) {
      audioPlayer.stop();
      setSpeakState('idle');
      return;
    }
    setSpeakSource(source);
    setTestError(null);
    setSpeakState('synthesizing');
    const speed = source === 'difficulty' ? speeds[settings.difficulty] : 1;
    try {
      await audioPlayer.speakText(settings.language, settings.voice, testText, speed, () => setSpeakState('idle'));
      setSpeakState((prev) => (prev === 'synthesizing' ? 'playing' : prev));
    } catch (err) {
      setTestError(err instanceof Error ? err.message : String(err));
      setSpeakState('idle');
    }
  };

  const renderSpeakButton = (source: 'voice' | 'difficulty') => {
    const active = speakSource === source ? speakState : 'idle';
    const busyElsewhere = speakState !== 'idle' && speakSource !== source;
    const label =
      source === 'difficulty'
        ? `Speak at ${DIFFICULTIES[settings.difficulty].name} speed (${speeds[settings.difficulty].toFixed(2)}x)`
        : 'Speak';
    return (
      <button
        type="button"
        onClick={() => void handleSpeak(source)}
        disabled={loading || active === 'synthesizing' || busyElsewhere || (active === 'idle' && !testText.trim())}
        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900/90 border border-stone-700/70 text-stone-200 hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-1.5"
      >
        {active === 'playing' ? (
          <Square className="w-3.5 h-3.5 text-amber-400" />
        ) : (
          <Volume2 className="w-3.5 h-3.5 text-amber-400" />
        )}
        <span>{active === 'synthesizing' ? 'Synthesizing…' : active === 'playing' ? 'Stop' : label}</span>
      </button>
    );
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
      {/* 1. Voice selection, model status and test */}
      <div className="bg-stone-800/60 border border-stone-700/60 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
        <h2 className="text-base font-semibold text-stone-200 flex items-center space-x-2">
          <span className="w-6 h-6 rounded-full bg-red-600/20 text-red-400 flex items-center justify-center text-xs font-bold">1</span>
          <span>Voice</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-stone-400 font-medium flex items-center space-x-1">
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
                    : 'bg-stone-900/90 border border-stone-700/70 text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                }`}
                title={`Switch to ${voice.name} (${voice.gender}) natural voice${voice.sizeLabel ? ` · ${voice.sizeLabel} download on first use` : ''}`}
              >
                <span>{voice.avatar}</span>
                <span>{voice.name}</span>
              </button>
            );
          })}
        </div>

        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs bg-stone-900/70 border border-stone-700/60 rounded-xl p-3">
            <div className="flex justify-between gap-2"><span className="text-stone-400">Status</span><span className={`font-semibold ${statusColor}`}>{statusLabel}</span></div>
            <div className="flex justify-between gap-2"><span className="text-stone-400">Load time</span><span className="text-stone-200">{loadTimeLabel}</span></div>
            <div className="flex justify-between gap-2"><span className="text-stone-400">Model</span><span className="text-stone-200">{engineInfo.name} · {settings.voice}</span></div>
            <div className="flex justify-between gap-2"><span className="text-stone-400">Size</span><span className="text-stone-200">{activeVoice?.sizeLabel ?? '—'}</span></div>
            <div className="flex justify-between gap-2"><span className="text-stone-400">Sample rate</span><span className="text-stone-200">{activeVoice?.sampleRate ? `${activeVoice.sampleRate / 1000} kHz` : '—'}</span></div>
            <div className="flex justify-between gap-2"><span className="text-stone-400">Voices available</span><span className="text-stone-200">{Object.keys(voices).length}</span></div>
            <div className="flex justify-between gap-2 sm:col-span-2"><span className="text-stone-400">Runtime</span><span className="text-stone-200">{engineInfo.runtime} · runs on your device · cached in browser storage</span></div>
          </div>

          <ModelLoadingBar progress={loading ? progress : null} speed={speed} status={status} elapsedMs={elapsedMs} engineLabel={engineInfo.bar} />

          <textarea
            value={testText}
            onChange={(e) => setTestTexts((prev) => ({ ...prev, [settings.language]: e.target.value }))}
            rows={3}
            aria-label="Text to synthesize"
            lang={settings.language}
            className="w-full bg-stone-900/90 border border-stone-700/70 rounded-xl p-3 text-sm text-stone-100 chinese-font focus:outline-none focus:border-red-500 resize-y"
          />
          {renderSpeakButton('voice')}
          {testError && <p role="alert" className="text-xs text-red-400">{testError}</p>}
        </>
      </div>

      {/* 2. Difficulty Section (Speed & Visual Aid) */}
      <div className="bg-stone-800/60 border border-stone-700/60 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-stone-200 flex items-center space-x-2">
            <span className="w-6 h-6 rounded-full bg-red-600/20 text-red-400 flex items-center justify-center text-xs font-bold">2</span>
            <span>Difficulty (Speed & Visual Aid)</span>
          </h2>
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
                    {speeds[diffId]}x speed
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

        <div className="space-y-3 border-t border-stone-700/60 pt-4">
          <p className="text-xs text-stone-400">Voice speed per difficulty (pitch is preserved).</p>
          {(Object.keys(DIFFICULTIES) as DifficultyId[]).map((diffId) => {
            const range = SPEED_RANGES[diffId];
            return (
              <div key={diffId} className="flex items-center gap-3 text-xs">
                <span className="w-16 text-stone-300 font-medium">{DIFFICULTIES[diffId].name}</span>
                <input
                  type="range"
                  min={range.min}
                  max={range.max}
                  step={SPEED_STEP}
                  value={speeds[diffId]}
                  aria-label={`${DIFFICULTIES[diffId].name} voice speed`}
                  onChange={(e) =>
                    setSpeeds((prev) => ({ ...prev, [diffId]: setDifficultySpeed(diffId, Number(e.target.value)) }))
                  }
                  className="flex-1 accent-amber-500 cursor-pointer"
                />
                <span className="w-14 text-right font-mono font-semibold text-amber-400">{speeds[diffId].toFixed(2)}x</span>
                <span className="hidden sm:inline w-24 text-right text-[10px] text-stone-500 font-mono">
                  {range.min}–{range.max}x
                </span>
              </div>
            );
          })}
          <div className="pt-1 flex items-center gap-3">
            {renderSpeakButton('difficulty')}
            <span className="text-[11px] text-stone-500">Uses the text from the Voice section.</span>
          </div>
        </div>
      </div>

      {/* 2. Number Type Section */}
      <div className="bg-stone-800/60 border border-stone-700/60 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-stone-200 flex items-center space-x-2">
            <span className="w-6 h-6 rounded-full bg-red-600/20 text-red-400 flex items-center justify-center text-xs font-bold">3</span>
            <span>Select Number Type</span>
          </h2>
          <span className="text-xs text-stone-400">{lang.uiText.typeHint}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-stone-300">Questions per game</span>
          <div role="radiogroup" aria-label="Questions per game" className="flex gap-1.5">
            {QUESTION_COUNT_OPTIONS.map((count) => (
              <button
                key={count}
                type="button"
                role="radio"
                aria-checked={settings.totalQuestions === count}
                onClick={() => onUpdateSettings({ ...settings, totalQuestions: count })}
                className={`min-w-10 px-3 py-1.5 rounded-lg border text-sm font-mono font-semibold transition-colors ${
                  settings.totalQuestions === count
                    ? 'bg-red-950/40 border-red-500 text-red-300'
                    : 'bg-stone-900/60 border-stone-700/50 text-stone-400 hover:border-stone-600'
                }`}
              >
                {count}
              </button>
            ))}
          </div>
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
              <span className="w-6 h-6 rounded-full bg-red-600/20 text-red-400 flex items-center justify-center text-xs font-bold">4</span>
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

          <div className="p-3 bg-stone-900/80 rounded-xl border border-stone-700/50 flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="block text-xs text-stone-300">Rounded numbers</span>
              <span className="block text-[11px] text-stone-500">
                Practice common amounts, e.g. 12,182 → 12,000 · 12,700 → 12,500 · 12,900 → 13,000
              </span>
            </div>
            <label className="flex items-center cursor-pointer space-x-2 shrink-0">
              <input
                type="checkbox"
                checked={settings.classicOptions.roundedNumbers}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    classicOptions: { ...settings.classicOptions, roundedNumbers: e.target.checked },
                  })
                }
                className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-stone-600 bg-stone-800"
              />
              <span className="text-xs font-medium text-stone-300">Rounded</span>
            </label>
          </div>
        </div>
      )}

      {/* Start Button */}
      <div className="pt-2 space-y-3">
        {loadError && (
          <p role="alert" className="text-xs text-red-400 text-center">
            Could not load the voice: {loadError}
          </p>
        )}
        <button
          type="button"
          onClick={onStartGame}
          disabled={loading}
          className="disabled:opacity-50 disabled:cursor-not-allowed w-full py-4 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-bold text-base flex items-center justify-center space-x-2 shadow-xl shadow-red-950/50 transition-all active:scale-[0.99]"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>Start Practice</span>
        </button>
      </div>
    </div>
  );
};
