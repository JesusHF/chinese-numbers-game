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
  ttsEngine: 'piper',
  defaultVoice: 'zh_CN-chaowen-medium',
  voices: {
    'zh_CN-chaowen-medium': { id: 'zh_CN-chaowen-medium', name: 'Chaowen', gender: 'Female', avatar: '👨', sizeLabel: '~63 MB', sampleRate: 22050 },
    'zh_CN-huayan-medium': { id: 'zh_CN-huayan-medium', name: 'Huayan', gender: 'Female', avatar: '👩', sizeLabel: '~63 MB', sampleRate: 22050 },
    'zh_CN-huayan-x_low': { id: 'zh_CN-huayan-x_low', name: 'Huayan (light)', gender: 'Female', avatar: '👩', sizeLabel: '~21 MB', sampleRate: 16000 },
    'zh_CN-xiao_ya-medium': { id: 'zh_CN-xiao_ya-medium', name: 'Xiao Ya', gender: 'Female', avatar: '👩', sizeLabel: '~63 MB', sampleRate: 22050 },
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
      return generateClassicQuestion(settings.range.min, settings.range.max, settings.classicOptions.roundedNumbers);
    case 'phone': {
      const category = settings.difficulty === 'easy' ? 'short' : settings.difficulty === 'medium' ? 'landline' : 'mobile';
      return generatePhoneQuestion(category);
    }
    case 'date':
      return generateDateQuestion(settings.dateOptions.includeYears);
    case 'time':
      return generateTimeQuestion(settings.timeOptions.includeFen, settings.timeOptions.useColloquial);
    default:
      return generateClassicQuestion(settings.range.min, settings.range.max, settings.classicOptions.roundedNumbers);
  }
}
