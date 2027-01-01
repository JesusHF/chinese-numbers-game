import { LanguageDefinition } from '../../types/language';
import { GameSettings, Question } from '../../types/game';
import { generateJapaneseClassicQuestion } from './classicMode';
import { generateJapanesePhoneQuestion } from './phoneMode';
import { generateJapaneseDateQuestion } from './dateMode';
import { generateJapaneseTimeQuestion } from './timeMode';

const SUPERTONIC_SIZE = '~200 MB (shared)';

export const japaneseLanguage: LanguageDefinition = {
  id: 'ja',
  name: 'Japanese',
  nativeName: '日本語',
  flag: '🇯🇵',
  ttsEngine: 'supertonic',
  defaultVoice: 'st_f1',
  // Supertonic 3 presets share one model; each voice only adds a ~50 KB style file.
  voices: {
    st_f1: { id: 'st_f1', name: 'Female 1', gender: 'Female', avatar: '👩', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_f2: { id: 'st_f2', name: 'Female 2', gender: 'Female', avatar: '👩', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_f3: { id: 'st_f3', name: 'Female 3', gender: 'Female', avatar: '👩', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_f4: { id: 'st_f4', name: 'Female 4', gender: 'Female', avatar: '👩', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_f5: { id: 'st_f5', name: 'Female 5', gender: 'Female', avatar: '👩', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_m1: { id: 'st_m1', name: 'Male 1', gender: 'Male', avatar: '👨', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_m2: { id: 'st_m2', name: 'Male 2', gender: 'Male', avatar: '👨', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_m3: { id: 'st_m3', name: 'Male 3', gender: 'Male', avatar: '👨', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_m4: { id: 'st_m4', name: 'Male 4', gender: 'Male', avatar: '👨', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
    st_m5: { id: 'st_m5', name: 'Male 5', gender: 'Male', avatar: '👨', sizeLabel: SUPERTONIC_SIZE, sampleRate: 44100 },
  },
  uiText: {
    title: 'Japanese Numbers Game',
    badge: '日本語聴解',
    subtitle: 'Master Japanese numbers, phone codes & dates by ear',
    typeHint: 'Extensible Practice Modes',
    visualAidLabel: 'Easy mode visual aid:',
    audioOnlyLabel: 'Strict Audio-Only • Listen closely and type the number',
    inputPlaceholder: '例: 523',
    dateInputPlaceholder: '例: 02-15',
    timeInputPlaceholder: '例: 02:35',
    correctLabel: '正解！',
    incorrectLabel: '不正解',
  },
  generateQuestion: generateJapaneseQuestion,
};

export function generateJapaneseQuestion(settings: GameSettings): Question {
  switch (settings.numberType) {
    case 'classic':
      return generateJapaneseClassicQuestion(settings.range.min, settings.range.max, settings.classicOptions.roundedNumbers);
    case 'phone': {
      const category = settings.difficulty === 'easy' ? 'short' : settings.difficulty === 'medium' ? 'landline' : 'mobile';
      return generateJapanesePhoneQuestion(category, settings.phoneOptions.includeNo);
    }
    case 'date':
      return generateJapaneseDateQuestion(settings.dateOptions.includeYears);
    case 'time':
      return generateJapaneseTimeQuestion(settings.timeOptions.useColloquial);
    default:
      return generateJapaneseClassicQuestion(settings.range.min, settings.range.max, settings.classicOptions.roundedNumbers);
  }
}
