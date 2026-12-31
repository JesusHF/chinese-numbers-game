import type { GameSettings, Question } from './game';

export type LanguageId = 'zh' | 'ja';

export interface VoiceConfig {
  id: string;
  name: string;
  gender: 'Female' | 'Male';
  avatar: string;
  /** Download size hint for voices that are fetched on first use. */
  sizeLabel?: string;
  /** Output sample rate of the voice model in Hz. */
  sampleRate?: number;
}

export interface LanguageUIText {
  title: string;
  badge: string;
  subtitle: string;
  typeHint: string;
  visualAidLabel: string;
  audioOnlyLabel: string;
  inputPlaceholder: string;
  dateInputPlaceholder: string;
  timeInputPlaceholder: string;
  correctLabel: string;
  incorrectLabel: string;
}

export interface LanguageDefinition {
  id: LanguageId;
  name: string;
  nativeName: string;
  flag: string;
  defaultVoice: string;
  voices: Record<string, VoiceConfig>;
  uiText: LanguageUIText;
  generateQuestion: (settings: GameSettings) => Question;
}
