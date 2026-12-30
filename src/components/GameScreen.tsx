import React, { useState, useEffect, useRef } from 'react';
import { GameSettings, Question, TtsMode, UserAnswerResult, DIFFICULTIES, NumberTypeId } from '../types/game';
import { audioPlayer } from '../utils/audioPlayer';
import {
  formatTtsTimingDebug,
  normalizeTextForTts,
  realtimeTts,
  RealtimeTtsTiming,
  TTS_MODE_META,
} from '../utils/realtimeTts';
import { getLanguage } from '../languages';
import { FeedbackCard } from './FeedbackCard';
import { Volume2, Send, AlertCircle } from 'lucide-react';

/** Normalizes numeric answers so 9-12 and 09-12 (or 9 and 09) compare equal. */
function normalizeAnswer(value: string, numberType: NumberTypeId): string {
  const cleaned = value.trim().replace(/\s+/g, '');

  // Phone numbers keep leading zeroes (090...) but may be typed with dashes.
  if (numberType === 'phone') {
    return cleaned.replace(/-/g, '').toLowerCase();
  }

  // Clock times normalize H:MM, HH:MM, H.MM, and 3-4 digit HHMM (e.g. 205 -> 2:05).
  if (numberType === 'time') {
    const colonStyle = cleaned.replace('.', ':');
    const matchColon = colonStyle.match(/^(\d{1,2}):(\d{1,2})$/);
    if (matchColon) {
      return `${Number(matchColon[1])}:${matchColon[2].padStart(2, '0')}`;
    }
    const matchDigits = cleaned.match(/^(\d{3,4})$/);
    if (matchDigits) {
      const d = matchDigits[1];
      const h = Number(d.slice(0, d.length - 2));
      const m = d.slice(-2);
      return `${h}:${m}`;
    }
    return colonStyle.toLowerCase();
  }

  return cleaned
    .replace(/[\/.]/g, '-')
    .split('-')
    .map((part) => (/^\d+$/.test(part) ? String(Number(part)) : part.toLowerCase()))
    .join('-');
}

interface GameScreenProps {
  settings: GameSettings;
  question: Question;
  questionIndex: number;
  totalQuestions: number;
  onAnswerSubmitted: (result: UserAnswerResult) => void;
  onNextQuestion: () => void;
  onQuit: () => void;
  onTtsModeChange: (mode: TtsMode) => void;
}

export const GameScreen: React.FC<GameScreenProps> = ({
  settings,
  question,
  questionIndex,
  totalQuestions,
  onAnswerSubmitted,
  onNextQuestion,
  onQuit,
  onTtsModeChange,
}) => {
  const [userInput, setUserInput] = useState('');
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [currentResult, setCurrentResult] = useState<UserAnswerResult | null>(null);
  const [replaysCount, setReplaysCount] = useState(0);
  const [ttsTiming, setTtsTiming] = useState<RealtimeTtsTiming | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const playSeqRef = useRef<number>(0);

  const diffConfig = DIFFICULTIES[settings.difficulty];
  const lang = getLanguage(settings.language);

  // Play audio for current question using selected TTS mode (precompiled / edge-tts / chatterbox)
  const playAudio = (speedMultiplier: number = 1.0) => {
    const seq = ++playSeqRef.current;
    const speed = diffConfig.speed * speedMultiplier;
    audioPlayer.stop();

    if (settings.ttsMode === 'precompiled') {
      const waitStart = performance.now();
      setIsPlayingAudio(true);
      void audioPlayer.playTokens(
        question.audioTokens,
        speed,
        settings.language,
        settings.voice,
        () => {
          if (playSeqRef.current === seq) setIsPlayingAudio(false);
        },
        undefined,
        audioPlayer.getWordGapForNumberType(settings.numberType)
      );
      setTtsTiming({
        engine: 'precompiled',
        genMs: 0,
        totalMs: 0,
        waitMs: performance.now() - waitStart,
        cached: true,
        status: 'ready',
        text: question.hanzi,
      });
      return;
    }

    const text = normalizeTextForTts(question.hanzi, settings.language, settings.numberType);
    const engine = settings.ttsMode;
    setIsPlayingAudio(true);
    setTtsTiming({
      engine,
      genMs: 0,
      totalMs: 0,
      waitMs: 0,
      cached: false,
      status: 'loading',
      text,
    });

    void (async () => {
      try {
        const { entry, cached, waitMs } = await realtimeTts.synthesize(
          text,
          engine,
          settings.language,
          settings.voice,
          speed
        );
        if (playSeqRef.current !== seq) return;

        setTtsTiming({
          engine,
          genMs: entry.genMs,
          totalMs: entry.totalMs,
          waitMs,
          modelLoadMs: entry.modelLoadMs,
          device: entry.device,
          voice: entry.voice,
          cached,
          status: 'ready',
          text,
        });

        const playbackSpeed = entry.rateApplied ? 1.0 : speed;
        await audioPlayer.playBuffer(entry.buffer, playbackSpeed, () => {
          if (playSeqRef.current === seq) setIsPlayingAudio(false);
        });
      } catch (err) {
        if (playSeqRef.current !== seq) return;
        setIsPlayingAudio(false);
        setTtsTiming({
          engine,
          genMs: 0,
          totalMs: 0,
          waitMs: 0,
          cached: false,
          status: 'error',
          text,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
  };

  useEffect(() => {
    setUserInput('');
    setCurrentResult(null);
    setReplaysCount(0);
    startTimeRef.current = Date.now();

    if (inputRef.current) {
      inputRef.current.focus();
    }

    playAudio(1.0);

    return () => {
      playSeqRef.current += 1;
      audioPlayer.stop();
    };
  }, [question.id, settings.language, settings.voice]);

  // Re-play immediately when switching TTS mode mid-question for easy A/B comparison.
  const prevTtsModeRef = useRef<TtsMode>(settings.ttsMode);
  useEffect(() => {
    if (prevTtsModeRef.current !== settings.ttsMode) {
      prevTtsModeRef.current = settings.ttsMode;
      playAudio(1.0);
    }
  }, [settings.ttsMode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement !== inputRef.current) {
        e.preventDefault();
        setReplaysCount((c) => c + 1);
        playAudio(1.0);
      }
      if (e.code === 'Enter' && currentResult !== null) {
        e.preventDefault();
        onNextQuestion();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentResult, question.id, diffConfig.speed, settings.voice, settings.ttsMode]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (currentResult !== null) return;

    const cleanInput = normalizeAnswer(userInput, settings.numberType);
    const cleanExpected = normalizeAnswer(question.expectedAnswer, settings.numberType);

    const isCorrect = cleanInput === cleanExpected;
    const timeSpentSec = (Date.now() - startTimeRef.current) / 1000;

    const result: UserAnswerResult = {
      question,
      userAnswer: userInput.trim(),
      isCorrect,
      timeSpentSec,
      replaysUsed: replaysCount,
    };

    setCurrentResult(result);
    onAnswerSubmitted(result);
  };

  const handleManualReplay = () => {
    setReplaysCount((c) => c + 1);
    playAudio(1.0);
    if (inputRef.current) inputRef.current.focus();
  };

  return (
    <div className="max-w-xl mx-auto py-8 px-4 space-y-6">
      <div className="flex items-center justify-between text-xs text-stone-400">
        <div className="flex items-center space-x-2">
          <span className="font-semibold text-stone-200">
            Question {questionIndex + 1} of {totalQuestions}
          </span>
          <span>•</span>
          <span className="px-2 py-0.5 rounded bg-stone-800 text-amber-400 font-medium">
            {diffConfig.name} ({diffConfig.speed}x)
          </span>
        </div>

        <button
          type="button"
          onClick={onQuit}
          className="text-stone-400 hover:text-stone-200 transition-colors"
        >
          Quit practice
        </button>
      </div>

      <div className="w-full h-1.5 bg-stone-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-red-500 to-amber-500 transition-all duration-300"
          style={{ width: `${((questionIndex + 1) / totalQuestions) * 100}%` }}
        />
      </div>

      <div className="bg-stone-800/60 border border-stone-700/60 rounded-3xl p-8 shadow-2xl space-y-6 text-center">
        <div className="flex flex-col items-center justify-center space-y-4 py-4">
          <button
            type="button"
            onClick={handleManualReplay}
            className={`w-24 h-24 rounded-full flex items-center justify-center transition-all ${
              isPlayingAudio
                ? 'bg-red-500 text-white shadow-xl shadow-red-500/50 scale-105 animate-pulse'
                : 'bg-stone-700/80 hover:bg-stone-700 text-stone-200 shadow-lg active:scale-95'
            }`}
            title="Click or press Space to replay"
          >
            <Volume2 className="w-10 h-10" />
          </button>

          <div className="flex items-center space-x-2 text-xs text-stone-400">
            <span>Replay audio:</span>
            <button
              type="button"
              onClick={handleManualReplay}
              className="px-2 py-1 rounded bg-stone-700/60 hover:bg-stone-700 text-stone-300 font-mono text-[11px]"
            >
              [Space]
            </button>
          </div>

          {/* Quick TTS Engine Switcher for live A/B comparison */}
          <div className="flex flex-wrap items-center justify-center gap-1 bg-stone-900/80 border border-stone-700/60 p-1 rounded-xl">
            {(['edge-tts', 'chatterbox', 'precompiled'] as TtsMode[]).map((mode) => {
              const isSelected = settings.ttsMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onTtsModeChange(mode)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                    isSelected
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                  }`}
                >
                  {TTS_MODE_META[mode].shortLabel}
                </button>
              );
            })}
          </div>

          {/* Debug timing readout */}
          {ttsTiming && (
            <div
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono max-w-full break-words ${
                ttsTiming.status === 'error'
                  ? 'bg-red-950/40 border-red-800/60 text-red-300'
                  : ttsTiming.status === 'loading'
                  ? 'bg-amber-950/30 border-amber-800/50 text-amber-300'
                  : 'bg-stone-900/70 border-stone-700/50 text-stone-300'
              }`}
            >
              {formatTtsTimingDebug(ttsTiming)}
            </div>
          )}

          {diffConfig.visualClues ? (
            <div className="pt-2 text-center space-y-1">
              <span className="text-xs text-emerald-400 font-medium">{lang.uiText.visualAidLabel}</span>
              <div className="text-amber-400 text-sm font-medium">{question.pinyin}</div>
              <div className="chinese-font text-stone-200 text-2xl font-bold">{question.hanzi}</div>
            </div>
          ) : (
            <div className="pt-2 text-center">
              <span className="text-xs text-stone-400/80 flex items-center justify-center space-x-1">
                <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                <span>{lang.uiText.audioOnlyLabel}</span>
              </span>
            </div>
          )}
        </div>

        {currentResult === null ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs text-stone-400 block">
                {settings.numberType === 'phone'
                  ? 'Type phone digits (e.g. 138...)'
                  : settings.numberType === 'date'
                  ? 'Type date (e.g. 05-18 or 2024-05-18)'
                  : settings.numberType === 'time'
                  ? 'Type time (12-hour, e.g. 02:35 or 2:05)'
                  : 'Type the number:'}
              </label>
              <input
                ref={inputRef}
                type="text"
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                placeholder={
                  settings.numberType === 'date'
                    ? lang.uiText.dateInputPlaceholder
                    : settings.numberType === 'time'
                    ? lang.uiText.timeInputPlaceholder
                    : lang.uiText.inputPlaceholder
                }
                autoFocus
                className="w-full text-center font-mono font-bold text-3xl py-4 bg-stone-900 border-2 border-stone-700 focus:border-red-500 rounded-2xl text-stone-100 placeholder:text-stone-600 focus:outline-none transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={userInput.trim().length === 0}
              className="w-full py-4 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-base flex items-center justify-center space-x-2 shadow-lg shadow-red-950/40 transition-all active:scale-[0.99]"
            >
              <span>Submit Answer [Enter]</span>
              <Send className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <FeedbackCard result={currentResult} uiText={lang.uiText} onNext={onNextQuestion} />
        )}
      </div>
    </div>
  );
};
