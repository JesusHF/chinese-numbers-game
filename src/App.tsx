import React, { useState } from 'react';
import { DIFFICULTIES, GameSettings, Question, TtsMode, UserAnswerResult, DEFAULT_RANGES_BY_DIFFICULTY } from './types/game';
import { LanguageId } from './types/language';
import { getLanguage } from './languages';
import { Header } from './components/Header';
import { SetupScreen } from './components/SetupScreen';
import { GameScreen } from './components/GameScreen';
import { ResultsScreen } from './components/ResultsScreen';
import { audioPlayer } from './utils/audioPlayer';
import { loadStoredTtsMode, persistTtsMode, realtimeTts } from './utils/realtimeTts';

type ScreenState = 'setup' | 'playing' | 'results';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<ScreenState>('setup');
  const [settings, setSettings] = useState<GameSettings>({
    language: 'zh',
    numberType: 'classic',
    difficulty: 'easy',
    voice: getLanguage('zh').defaultVoice,
    ttsMode: loadStoredTtsMode(),
    range: DEFAULT_RANGES_BY_DIFFICULTY.easy,
    dateOptions: {
      includeYears: false,
    },
    phoneOptions: {
      includeNo: true,
    },
    timeOptions: {
      includeFen: true,
      useColloquial: true,
    },
    totalQuestions: 10,
  });

  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [results, setResults] = useState<UserAnswerResult[]>([]);
  const [tokenGapMs, setTokenGapMs] = useState<number>(() => audioPlayer.getTokenGapMs(settings.language));
  const [wordGapMs, setWordGapMs] = useState<number>(() => audioPlayer.getWordGapMs());
  const [phoneWordGapMs, setPhoneWordGapMs] = useState<number>(() => audioPlayer.getPhoneWordGapMs());
  const [dateWordGapMs, setDateWordGapMs] = useState<number>(() => audioPlayer.getDateWordGapMs());
  const [timeWordGapMs, setTimeWordGapMs] = useState<number>(() => audioPlayer.getTimeWordGapMs());

  const handleTokenGapChange = (nextGapMs: number) => {
    const persisted = audioPlayer.setTokenGapMs(nextGapMs, settings.language);
    setTokenGapMs(persisted);
  };

  const handleWordGapChange = (nextGapMs: number) => {
    const persisted = audioPlayer.setWordGapMs(nextGapMs);
    setWordGapMs(persisted);
  };

  const handlePhoneWordGapChange = (nextGapMs: number) => {
    const persisted = audioPlayer.setPhoneWordGapMs(nextGapMs);
    setPhoneWordGapMs(persisted);
  };

  const handleDateWordGapChange = (nextGapMs: number) => {
    const persisted = audioPlayer.setDateWordGapMs(nextGapMs);
    setDateWordGapMs(persisted);
  };

  const handleTimeWordGapChange = (nextGapMs: number) => {
    const persisted = audioPlayer.setTimeWordGapMs(nextGapMs);
    setTimeWordGapMs(persisted);
  };

  const handleLanguageChange = (langId: LanguageId) => {
    const lang = getLanguage(langId);
    setSettings((prev) => ({
      ...prev,
      language: langId,
      voice: lang.defaultVoice,
    }));
    setTokenGapMs(audioPlayer.getTokenGapMs(langId));

    // Switching language ends the current practice session and returns to the main menu.
    audioPlayer.stop();
    realtimeTts.cancelPrefetch();
    setQuestions([]);
    setCurrentQuestionIndex(0);
    setResults([]);
    setScreen('setup');
  };

  const handleUpdateSettings = (nextSettings: GameSettings) => {
    if (nextSettings.ttsMode !== settings.ttsMode) {
      persistTtsMode(nextSettings.ttsMode);
    }
    setSettings(nextSettings);
  };

  const handleTtsModeChange = (nextMode: TtsMode) => {
    persistTtsMode(nextMode);
    setSettings((prev) => ({ ...prev, ttsMode: nextMode }));
    if (screen === 'playing' && questions.length > 0) {
      realtimeTts.prefetchQuestions(
        questions.slice(currentQuestionIndex),
        nextMode,
        settings.language,
        settings.voice,
        settings.numberType,
        DIFFICULTIES[settings.difficulty].speed
      );
    }
  };

  const handleStartGame = () => {
    const newQuestions: Question[] = [];
    for (let i = 0; i < settings.totalQuestions; i++) {
      newQuestions.push(getLanguage(settings.language).generateQuestion(settings));
    }

    setQuestions(newQuestions);
    setCurrentQuestionIndex(0);
    setResults([]);
    setScreen('playing');

    realtimeTts.prefetchQuestions(
      newQuestions,
      settings.ttsMode,
      settings.language,
      settings.voice,
      settings.numberType,
      DIFFICULTIES[settings.difficulty].speed
    );
  };

  const handleAnswerSubmitted = (result: UserAnswerResult) => {
    setResults((prev) => [...prev, result]);
  };

  const handleNextQuestion = () => {
    if (currentQuestionIndex + 1 < questions.length) {
      setCurrentQuestionIndex((prev) => prev + 1);
    } else {
      setScreen('results');
    }
  };

  const handleQuit = () => {
    audioPlayer.stop();
    realtimeTts.cancelPrefetch();
    setScreen('setup');
  };

  return (
    <div className="min-h-screen bg-stone-900 text-stone-100 flex flex-col font-sans">
      <Header
        settings={settings}
        onLanguageChange={handleLanguageChange}
        tokenGapMs={tokenGapMs}
        onTokenGapChange={handleTokenGapChange}
        wordGapMs={wordGapMs}
        onWordGapChange={handleWordGapChange}
        phoneWordGapMs={phoneWordGapMs}
        onPhoneWordGapChange={handlePhoneWordGapChange}
        dateWordGapMs={dateWordGapMs}
        onDateWordGapChange={handleDateWordGapChange}
        timeWordGapMs={timeWordGapMs}
        onTimeWordGapChange={handleTimeWordGapChange}
        canEditAudioTiming={screen === 'setup'}
      />

      <main className="flex-1 flex flex-col justify-center">
        {screen === 'setup' && (
          <SetupScreen
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onStartGame={handleStartGame}
          />
        )}

        {screen === 'playing' && questions.length > 0 && (
          <GameScreen
            settings={settings}
            question={questions[currentQuestionIndex]}
            questionIndex={currentQuestionIndex}
            totalQuestions={questions.length}
            onAnswerSubmitted={handleAnswerSubmitted}
            onNextQuestion={handleNextQuestion}
            onQuit={handleQuit}
            onTtsModeChange={handleTtsModeChange}
          />
        )}

        {screen === 'results' && (
          <ResultsScreen
            settings={settings}
            results={results}
            onPlayAgain={handleStartGame}
            onChangeSettings={() => setScreen('setup')}
          />
        )}
      </main>
    </div>
  );
};

export default App;
