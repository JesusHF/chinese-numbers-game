import { describe, it, expect, spyOn, mock } from 'bun:test';
import { generateGameQuestions, generateQuestion, getLanguage, LANGUAGES } from './index';
import { GameSettings } from '../types/game';

const baseSettings: GameSettings = {
  language: 'zh',
  numberType: 'classic',
  difficulty: 'easy',
  voice: 'zh_CN-chaowen-medium',
  range: { min: 0, max: 99 },
  dateOptions: { includeYears: false },
  phoneOptions: { includeNo: true },
  classicOptions: { roundedNumbers: false },
  timeOptions: { includeFen: true, useColloquial: true },
  totalQuestions: 1,
};

describe('language registry', () => {
  it('registers Chinese and Japanese with their own voices and generators', () => {
    expect(Object.keys(LANGUAGES)).toEqual(['zh', 'ja']);
    expect(Object.keys(getLanguage('zh').voices)).toEqual(['zh_CN-chaowen-medium', 'zh_CN-huayan-medium', 'zh_CN-huayan-x_low', 'zh_CN-xiao_ya-medium']);
    expect(Object.keys(getLanguage('ja').voices)).toEqual(['st_f1', 'st_f2', 'st_f3', 'st_f4', 'st_f5', 'st_m1', 'st_m2', 'st_m3', 'st_m4', 'st_m5']);
  });

  it('delegates question generation to the active language', () => {
    spyOn(Math, 'random').mockReturnValue(0);

    const zhQuestion = generateQuestion(baseSettings);
    expect(zhQuestion.hanzi).toBe('零');

    const jaQuestion = generateQuestion({
      ...baseSettings,
      language: 'ja',
      voice: 'st_f1',
    });
    expect(jaQuestion.hanzi).toContain('ゼロ');
    expect(getLanguage('ja').generateQuestion(baseSettings).id).toContain('ja-');

    mock.restore();
  });
});

describe('generateGameQuestions', () => {
  it('never repeats an answer and spreads classic questions across digit lengths', () => {
    for (let run = 0; run < 50; run++) {
      const questions = generateGameQuestions({ ...baseSettings, range: { min: 0, max: 99999 }, totalQuestions: 10 });
      const answers = questions.map((q) => q.expectedAnswer);
      expect(new Set(answers).size).toBe(10);
      for (let digits = 1; digits <= 5; digits++) {
        expect(answers.filter((a) => a.length === digits).length).toBe(2);
      }
    }
  });

  it('stays unique when a digit band has fewer values than its share', () => {
    const questions = generateGameQuestions({ ...baseSettings, range: { min: 0, max: 99 }, totalQuestions: 30 });
    expect(new Set(questions.map((q) => q.expectedAnswer)).size).toBe(30);
  });
});
