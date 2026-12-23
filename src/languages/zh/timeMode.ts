import { Question } from '../../types/game';

const DIGIT_HANZI: Record<number, string> = {
  0: '零', 1: '一', 2: '二', 3: '三', 4: '四',
  5: '五', 6: '六', 7: '七', 8: '八', 9: '九',
};

const DIGIT_PINYIN: Record<number, string> = {
  0: 'líng', 1: 'yī', 2: 'èr', 3: 'sān', 4: 'sì',
  5: 'wǔ', 6: 'liù', 7: 'qī', 8: 'bā', 9: 'jiǔ',
};

interface SpokenParts {
  tokens: string[];
  hanzi: string;
  pinyin: string;
}

/** Converts 1–59 positional Chinese number (uses 二, not 两). */
function convertPositional(n: number): SpokenParts {
  if (n < 10) {
    return {
      tokens: [String(n)],
      hanzi: DIGIT_HANZI[n],
      pinyin: DIGIT_PINYIN[n],
    };
  }
  if (n === 10) {
    return { tokens: ['10'], hanzi: '十', pinyin: 'shí' };
  }
  if (n < 20) {
    const unit = n % 10;
    return {
      tokens: ['10', String(unit)],
      hanzi: `十${DIGIT_HANZI[unit]}`,
      pinyin: `shí ${DIGIT_PINYIN[unit]}`,
    };
  }
  const tens = Math.floor(n / 10);
  const unit = n % 10;
  if (unit === 0) {
    return {
      tokens: [String(tens), '10'],
      hanzi: `${DIGIT_HANZI[tens]}十`,
      pinyin: `${DIGIT_PINYIN[tens]} shí`,
    };
  }
  return {
    tokens: [String(tens), '10', String(unit)],
    hanzi: `${DIGIT_HANZI[tens]}十${DIGIT_HANZI[unit]}`,
    pinyin: `${DIGIT_PINYIN[tens]} shí ${DIGIT_PINYIN[unit]}`,
  };
}

/** Formats 1–12 hour. 2 o'clock is always 两点 (liǎng diǎn). */
function convertHour(hour: number): SpokenParts {
  if (hour === 2) {
    return {
      tokens: ['2_liang'],
      hanzi: '两',
      pinyin: 'liǎng',
    };
  }
  return convertPositional(hour);
}

const SPECIAL_MINUTES = [0, 10, 15, 30, 45, 50, 55] as const;

export function buildChineseTimeQuestion(
  hour: number,
  minute: number,
  includeFen: boolean = true,
  useColloquial: boolean = true
): Question {
  const hourPadded = String(hour).padStart(2, '0');
  const minPadded = String(minute).padStart(2, '0');
  const expectedAnswer = `${hourPadded}:${minPadded}`;

  const h = convertHour(hour);
  let audioTokens: (string | { pause: number })[];
  let hanzi: string;
  let pinyin: string;
  let breakdown: string;

  if (minute === 0) {
    audioTokens = [...h.tokens, 'dian'];
    hanzi = `${h.hanzi}点`;
    pinyin = `${h.pinyin} diǎn`;
    breakdown = hour === 2
      ? `2 o'clock always uses 两 (liǎng): ${expectedAnswer}`
      : `Hour o'clock: ${expectedAnswer}`;
  } else if (useColloquial && minute === 15) {
    audioTokens = [...h.tokens, 'dian', 'yike'];
    hanzi = `${h.hanzi}点一刻`;
    pinyin = `${h.pinyin} diǎn yī kè`;
    breakdown = `Quarter past (一刻 yī kè): ${expectedAnswer}`;
  } else if (useColloquial && minute === 30) {
    audioTokens = [...h.tokens, 'dian', 'ban'];
    hanzi = `${h.hanzi}点半`;
    pinyin = `${h.pinyin} diǎn bàn`;
    breakdown = `Half past (半 bàn): ${expectedAnswer}`;
  } else if (useColloquial && minute === 45) {
    audioTokens = [...h.tokens, 'dian', 'sanke'];
    hanzi = `${h.hanzi}点三刻`;
    pinyin = `${h.pinyin} diǎn sān kè`;
    breakdown = `Three quarters past (三刻 sān kè): ${expectedAnswer}`;
  } else if (useColloquial && (minute === 50 || minute === 55)) {
    const diff = 60 - minute; // 10 or 5
    const nextHourNum = hour === 12 ? 1 : hour + 1;
    const nextH = convertHour(nextHourNum);
    const diffParts = convertPositional(diff);

    audioTokens = ['cha', ...diffParts.tokens, 'fen', ...nextH.tokens, 'dian'];
    hanzi = `差${diffParts.hanzi}分${nextH.hanzi}点`;
    pinyin = `chà ${diffParts.pinyin} fēn ${nextH.pinyin} diǎn`;
    breakdown = `${diff} minutes to ${nextHourNum} (差 chà): ${expectedAnswer}`;
  } else if (minute < 10) {
    // 01–09 always include 零 (líng). 02 uses 二 (èr), not 两.
    // 分 may be omitted when includeFen is false.
    const dHanzi = DIGIT_HANZI[minute];
    const dPinyin = DIGIT_PINYIN[minute];
    audioTokens = [...h.tokens, 'dian', '0', String(minute), ...(includeFen ? ['fen'] : [])];
    hanzi = `${h.hanzi}点零${dHanzi}${includeFen ? '分' : ''}`;
    pinyin = `${h.pinyin} diǎn líng ${dPinyin}${includeFen ? ' fēn' : ''}`;
    breakdown = minute === 2
      ? `Single-digit minute uses 零 (líng) and 二 (èr), not 两: ${expectedAnswer}`
      : `Single-digit minute includes 零 (líng)${includeFen ? '' : ' • 分 omitted'}: ${expectedAnswer}`;
  } else if (minute === 10) {
    // CRITICAL RULE: For exactly :10, 分 (fēn) can NEVER be omitted.
    audioTokens = [...h.tokens, 'dian', '10', 'fen'];
    hanzi = `${h.hanzi}点十分`;
    pinyin = `${h.pinyin} diǎn shí fēn`;
    breakdown = `Exactly 10 minutes — 分 (fēn) is never omitted: ${expectedAnswer}`;
  } else {
    // 11–59 (excluding 10 and any colloquial form handled above)
    const m = convertPositional(minute);
    audioTokens = [...h.tokens, 'dian', ...m.tokens, ...(includeFen ? ['fen'] : [])];
    hanzi = `${h.hanzi}点${m.hanzi}${includeFen ? '分' : ''}`;
    pinyin = `${h.pinyin} diǎn ${m.pinyin}${includeFen ? ' fēn' : ''}`;
    breakdown = `Hour + Minute${includeFen ? '' : ' (分 omitted)'}: ${expectedAnswer}`;
  }

  return {
    id: `time-${expectedAnswer}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    expectedAnswer,
    displayLabel: expectedAnswer,
    audioTokens,
    hanzi,
    pinyin,
    breakdown,
  };
}

export function generateTimeQuestion(
  includeFen: boolean = true,
  useColloquial: boolean = true
): Question {
  const hour = Math.floor(Math.random() * 12) + 1; // 1–12
  // Give special minutes (:00, :10, :15, :30, :45, :50, :55) ~40% chance so learners drill them regularly.
  const minute = Math.random() < 0.4
    ? SPECIAL_MINUTES[Math.floor(Math.random() * SPECIAL_MINUTES.length)]
    : Math.floor(Math.random() * 60);

  return buildChineseTimeQuestion(hour, minute, includeFen, useColloquial);
}
