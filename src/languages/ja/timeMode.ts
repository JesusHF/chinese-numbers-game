import { Question } from '../../types/game';

interface HourInfo {
  kanji: string;
  kana: string;
  romaji: string;
  tokens: string[];
  note?: string;
}

const JA_HOURS: Record<number, HourInfo> = {
  1:  { kanji: '一時',   kana: 'いちじ',       romaji: 'ichiji',   tokens: ['1', 'ji'] },
  2:  { kanji: '二時',   kana: 'にじ',         romaji: 'niji',     tokens: ['2', 'ji'] },
  3:  { kanji: '三時',   kana: 'さんじ',       romaji: 'sanji',    tokens: ['3', 'ji'] },
  4:  { kanji: '四時',   kana: 'よじ',         romaji: 'yoji',     tokens: ['yoji'], note: '4 o’clock is irregular: よじ (yoji)' },
  5:  { kanji: '五時',   kana: 'ごじ',         romaji: 'goji',     tokens: ['5', 'ji'] },
  6:  { kanji: '六時',   kana: 'ろくじ',       romaji: 'rokuji',   tokens: ['6', 'ji'] },
  7:  { kanji: '七時',   kana: 'しちじ',       romaji: 'shichiji', tokens: ['shichiji'], note: '7 o’clock uses しちじ (shichiji)' },
  8:  { kanji: '八時',   kana: 'はちじ',       romaji: 'hachiji',  tokens: ['8', 'ji'] },
  9:  { kanji: '九時',   kana: 'くじ',         romaji: 'kuji',     tokens: ['kuji'], note: '9 o’clock uses くじ (kuji)' },
  10: { kanji: '十時',   kana: 'じゅうじ',     romaji: 'jūji',     tokens: ['10', 'ji'] },
  11: { kanji: '十一時', kana: 'じゅういちじ', romaji: 'jūichiji', tokens: ['10', '1', 'ji'] },
  12: { kanji: '十二時', kana: 'じゅうにじ',   romaji: 'jūniji',   tokens: ['10', '2', 'ji'] },
};

const JA_DIGIT_KANJI: Record<number, string> = {
  1: '一', 2: '二', 3: '三', 4: '四', 5: '五',
};

const JA_DIGIT_KANA: Record<number, string> = {
  1: 'いち', 2: 'に', 3: 'さん', 4: 'よん', 5: 'ご',
};

const JA_DIGIT_ROMAJI: Record<number, string> = {
  1: 'ichi', 2: 'ni', 3: 'san', 4: 'yon', 5: 'go',
};

const JA_UNIT_MINUTES: Record<number, { kanji: string; kana: string; romaji: string; token: string }> = {
  1: { kanji: '一分', kana: 'いっぷん',   romaji: 'ippun',   token: 'ippun' },
  2: { kanji: '二分', kana: 'にふん',     romaji: 'nifun',   token: 'nifun' },
  3: { kanji: '三分', kana: 'さんぷん',   romaji: 'sanpun',  token: 'sanpun' },
  4: { kanji: '四分', kana: 'よんぷん',   romaji: 'yonpun',  token: 'yonpun' },
  5: { kanji: '五分', kana: 'ごふん',     romaji: 'gofun',   token: 'gofun' },
  6: { kanji: '六分', kana: 'ろっぷん',   romaji: 'roppun',  token: 'roppun' },
  7: { kanji: '七分', kana: 'ななふん',   romaji: 'nanafun', token: 'nanafun' },
  8: { kanji: '八分', kana: 'はっぷん',   romaji: 'happun',  token: 'happun' },
  9: { kanji: '九分', kana: 'きゅうふん', romaji: 'kyūfun',  token: 'kyuufun' },
};

function convertJapaneseMinute(minute: number): {
  kanji: string;
  kana: string;
  romaji: string;
  tokens: string[];
} {
  if (minute < 10) {
    const u = JA_UNIT_MINUTES[minute];
    return { kanji: u.kanji, kana: u.kana, romaji: u.romaji, tokens: [u.token] };
  }

  const tens = Math.floor(minute / 10);
  const ones = minute % 10;

  if (ones === 0) {
    if (tens === 1) {
      return { kanji: '十分', kana: 'じゅっぷん', romaji: 'juppun', tokens: ['juppun'] };
    }
    return {
      kanji: `${JA_DIGIT_KANJI[tens]}十分`,
      kana: `${JA_DIGIT_KANA[tens]}じゅっぷん`,
      romaji: `${JA_DIGIT_ROMAJI[tens]}juppun`,
      tokens: [String(tens), 'juppun'],
    };
  }

  const u = JA_UNIT_MINUTES[ones];
  if (tens === 1) {
    return {
      kanji: `十${u.kanji}`,
      kana: `じゅう${u.kana}`,
      romaji: `jū${u.romaji}`,
      tokens: ['10', u.token],
    };
  }

  return {
    kanji: `${JA_DIGIT_KANJI[tens]}十${u.kanji}`,
    kana: `${JA_DIGIT_KANA[tens]}じゅう${u.kana}`,
    romaji: `${JA_DIGIT_ROMAJI[tens]}jū${u.romaji}`,
    tokens: [String(tens), '10', u.token],
  };
}

export function buildJapaneseTimeQuestion(
  hour: number,
  minute: number,
  useColloquial: boolean = true
): Question {
  const hourPadded = String(hour).padStart(2, '0');
  const minPadded = String(minute).padStart(2, '0');
  const expectedAnswer = `${hourPadded}:${minPadded}`;

  const h = JA_HOURS[hour];
  let audioTokens: (string | { pause: number })[];
  let kanji: string;
  let kana: string;
  let romaji: string;
  const notes: string[] = [];
  if (h.note) notes.push(h.note);

  if (minute === 0) {
    audioTokens = [...h.tokens];
    kanji = h.kanji;
    kana = h.kana;
    romaji = h.romaji;
  } else if (useColloquial && minute === 30) {
    audioTokens = [...h.tokens, 'han'];
    kanji = `${h.kanji}半`;
    kana = `${h.kana}はん`;
    romaji = `${h.romaji} han`;
    notes.push('Half past uses 半 (はん / han)');
  } else {
    const m = convertJapaneseMinute(minute);
    audioTokens = [...h.tokens, ...m.tokens];
    kanji = `${h.kanji}${m.kanji}`;
    kana = `${h.kana} ${m.kana}`;
    romaji = `${h.romaji} ${m.romaji}`;
  }

  return {
    id: `ja-time-${expectedAnswer}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    expectedAnswer,
    displayLabel: expectedAnswer,
    audioTokens,
    hanzi: kanji,
    pinyin: `${kana} (${romaji})`,
    breakdown: notes.length > 0 ? `${notes.join(' • ')} • ${expectedAnswer}` : `Hour + Minute: ${expectedAnswer}`,
  };
}

export function generateJapaneseTimeQuestion(useColloquial: boolean = true): Question {
  const hour = Math.floor(Math.random() * 12) + 1; // 1–12
  const minute = Math.floor(Math.random() * 60);   // 0–59
  return buildJapaneseTimeQuestion(hour, minute, useColloquial);
}
