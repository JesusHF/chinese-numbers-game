import { LanguageId, LanguageDefinition } from '../types/language';
import { GameSettings, Question } from '../types/game';
import { getDigitBands } from '../utils/classicNumber';
import { chineseLanguage } from './zh';
import { japaneseLanguage } from './ja';

export const LANGUAGES: Record<LanguageId, LanguageDefinition> = {
  zh: chineseLanguage,
  ja: japaneseLanguage,
};

export function getLanguage(id: LanguageId): LanguageDefinition {
  return LANGUAGES[id];
}

export function generateQuestion(settings: GameSettings): Question {
  return getLanguage(settings.language).generateQuestion(settings);
}

const MAX_ATTEMPTS_PER_QUESTION = 50;

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Per-question settings; classic mode spreads questions evenly across digit lengths. */
function buildQuestionPlan(settings: GameSettings): GameSettings[] {
  const count = settings.totalQuestions;
  if (settings.numberType !== 'classic') return Array.from({ length: count }, () => settings);

  const bands = getDigitBands(settings.range.min, settings.range.max);
  if (bands.length === 0) return Array.from({ length: count }, () => settings);

  const plan: GameSettings[] = [];
  while (plan.length < count) {
    for (const [min, max] of shuffle(bands)) {
      if (plan.length === count) break;
      plan.push({ ...settings, range: { min, max } });
    }
  }
  return shuffle(plan);
}

/**
 * Generates a full game, avoiding repeated answers. If the available pool is too
 * small for the requested count, it falls back to the whole range and finally
 * allows repeats (never back-to-back when avoidable).
 */
export function generateGameQuestions(settings: GameSettings): Question[] {
  const seen = new Set<string>();
  const questions: Question[] = [];

  for (const questionSettings of buildQuestionPlan(settings)) {
    let question: Question | undefined;
    for (const candidateSettings of [questionSettings, settings]) {
      for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_QUESTION && !question; attempt++) {
        const candidate = generateQuestion(candidateSettings);
        if (!seen.has(candidate.expectedAnswer)) question = candidate;
      }
      if (question) break;
    }

    if (!question) {
      const previous = questions[questions.length - 1]?.expectedAnswer;
      question = generateQuestion(settings);
      for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_QUESTION && question.expectedAnswer === previous; attempt++) {
        question = generateQuestion(settings);
      }
    }

    seen.add(question.expectedAnswer);
    questions.push(question);
  }
  return questions;
}
