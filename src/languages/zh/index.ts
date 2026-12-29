import { LanguageDefinition } from '../../types/language';
import { GameSettings, Question } from '../../types/game';
import { generateClassicQuestion } from './classicMode';
import { generatePhoneQuestion } from './phoneMode';
import { generateDateQuestion } from './dateMode';
import { generateTimeQuestion } from './timeMode';

export const chineseLanguage: LanguageDefinition = {
  id: 'zh',
  name: 'Chinese',
  nativeName: '中文',
  flag: '🇨🇳',
  defaultVoice: 'chatterbox',
  voices: {
    serena: {
      id: 'serena',
      name: 'Serena',
      gender: 'Female',
      avatar: '👩',
    },
    dylan: {
      id: 'dylan',
      name: 'Dylan',
      gender: 'Male',
      avatar: '👨',
    },
    chatterbox: {
      id: 'chatterbox',
      name: 'Chatterbox',
      gender: 'Female',
      avatar: '🎙️',
    },
  },
  uiText: {
    title: 'Chinese Numbers Game',
    badge: '中文听力',
    subtitle: 'Master Mandarin numbers, phone codes & dates by ear',
    typeHint: 'Extensible Practice Modes',
    visualAidLabel: 'Easy mode visual aid:',
    audioOnlyLabel: 'Strict Audio-Only • Listen closely and type the number',
    inputPlaceholder: '例如 523',
    dateInputPlaceholder: '例如 02-15',
    timeInputPlaceholder: '例如 02:35',
    correctLabel: '很好！',
    incorrectLabel: '不对',
  },
  generateQuestion: generateChineseQuestion,
};

export function generateChineseQuestion(settings: GameSettings): Question {
  switch (settings.numberType) {
    case 'classic':
      return generateClassicQuestion(settings.range.min, settings.range.max);
    case 'phone': {
      const category = settings.difficulty === 'easy' ? 'short' : settings.difficulty === 'medium' ? 'landline' : 'mobile';
      return generatePhoneQuestion(category);
    }
    case 'date':
      return generateDateQuestion(settings.dateOptions.includeYears);
    case 'time':
      return generateTimeQuestion(settings.timeOptions.includeFen, settings.timeOptions.useColloquial);
    default:
      return generateClassicQuestion(settings.range.min, settings.range.max);
  }
}
