import { describe, it, expect } from 'vitest';
import { buildChunkAudioTokens, convertClassicNumber } from './classicMode';
import audioConfig from '../../../scripts/audio_config.json';

describe('convertClassicNumber', () => {
  it('converts 0 correctly', () => {
    const q = convertClassicNumber(0);
    expect(q.hanzi).toBe('零');
    expect(q.pinyin).toBe('líng');
    expect(q.audioTokens).toEqual(['0']);
  });

  it('converts single digits 1-9', () => {
    expect(convertClassicNumber(1).hanzi).toBe('一');
    expect(convertClassicNumber(8).hanzi).toBe('八');
    expect(convertClassicNumber(9).pinyin).toBe('jiǔ');
  });

  it('handles tens rule 10-19 starting with ten', () => {
    const q10 = convertClassicNumber(10);
    expect(q10.hanzi).toBe('十');
    expect(q10.audioTokens).toEqual(['10']);

    const q15 = convertClassicNumber(15);
    expect(q15.hanzi).toBe('十五');
    expect(q15.audioTokens).toEqual(['10', '5']);
    expect(q15.audioTokensByVoice?.chatterbox).toEqual(['15']);

    const q20 = convertClassicNumber(20);
    expect(q20.hanzi).toBe('二十');
    expect(q20.audioTokens).toEqual(['2', '10']);
    expect(q20.audioTokensByVoice?.chatterbox).toEqual(['20']);
  });

  it('handles regular tens 20-99', () => {
    const q24 = convertClassicNumber(24);
    expect(q24.hanzi).toBe('二十四');
    expect(q24.audioTokens).toEqual(['2', '10', '4']);

    const q60 = convertClassicNumber(60);
    expect(q60.hanzi).toBe('六十');
    expect(q60.audioTokens).toEqual(['6', '10']);
  });

  it('handles hundreds and internal zero (105, 230)', () => {
    const q105 = convertClassicNumber(105);
    expect(q105.hanzi).toBe('一百零五');
    expect(q105.audioTokens).toEqual(['1', '100', '0', '5']);

    const q230 = convertClassicNumber(230);
    expect(q230.hanzi).toBe('两百三十');
    expect(q230.audioTokens).toEqual(['2_liang', '100', '3', '10']);
  });

  it('handles 6-digit numbers with 万 (120000, 305400, 456789)', () => {
    const q120k = convertClassicNumber(120000);
    expect(q120k.hanzi).toBe('十二万');
    expect(q120k.audioTokens).toEqual(['10', '2', '10000']);

    const q456789 = convertClassicNumber(456789);
    expect(q456789.hanzi).toBe('四十五万六千七百八十九');
    expect(q456789.audioTokens).toEqual([
      '4', '10', '5', '10000',
      '6', '1000', '7', '100', '8', '10', '9'
    ]);
  });

  it('handles 9-digit numbers with 亿', () => {
    const q100m = convertClassicNumber(100000000);
    expect(q100m.hanzi).toBe('一亿');
    expect(q100m.audioTokens).toEqual(['1', '100000000']);
  });
});

describe('buildChunkAudioTokens (Chatterbox native chunks)', () => {
  it('uses whole-number chunks for 0-99', () => {
    expect(buildChunkAudioTokens(0)).toEqual(['0']);
    expect(buildChunkAudioTokens(15)).toEqual(['15']);
    expect(buildChunkAudioTokens(20)).toEqual(['20']);
    expect(buildChunkAudioTokens(99)).toEqual(['99']);
  });

  it('splits hundreds and tens into native chunks (980 -> 900 + 80)', () => {
    expect(buildChunkAudioTokens(980)).toEqual(['900', '80']);
    expect(buildChunkAudioTokens(105)).toEqual(['100', '0', '5']);
    expect(buildChunkAudioTokens(200)).toEqual(['200']);
  });

  it('combines 万/亿 sections with strict 零 (10230 -> 10000 + 零 + 200 + 30)', () => {
    expect(buildChunkAudioTokens(10230)).toEqual(['10000', '0', '200', '30']);
    expect(buildChunkAudioTokens(120000)).toEqual(['12', 'wan']);
    expect(buildChunkAudioTokens(20000)).toEqual(['2_liang', 'wan']);
    expect(buildChunkAudioTokens(456789)).toEqual(['45', 'wan', '6000', '700', '89']);
    expect(buildChunkAudioTokens(100000001)).toEqual(['100000000', '0', '1']);
    expect(buildChunkAudioTokens(200000000)).toEqual(['2_liang', 'yi']);
  });

  it('exposes chunk tokens on generated classic questions', () => {
    const q = convertClassicNumber(980);
    expect(q.audioTokens).toEqual(['9', '100', '8', '10']);
    expect(q.audioTokensByVoice?.chatterbox).toEqual(['900', '80']);
  });

  it('only emits tokens defined in audio_config for all numbers up to 9,999,999', () => {
    const chunkKeys = new Set(
      audioConfig.languages.zh.tokenSets.chunks.map((t) => t.key)
    );
    const legacyKeys = new Set(
      audioConfig.languages.zh.tokenSets.legacy.map((t) => t.key)
    );

    for (let n = 0; n <= 9999; n++) {
      for (const token of buildChunkAudioTokens(n)) {
        expect(chunkKeys.has(String(token))).toBe(true);
      }
      for (const token of convertClassicNumber(n).audioTokens) {
        expect(legacyKeys.has(String(token))).toBe(true);
      }
    }
    for (const n of [10000, 10230, 98000, 100000, 456789, 1000000, 100000001, 9999999]) {
      for (const token of buildChunkAudioTokens(n)) {
        expect(chunkKeys.has(String(token))).toBe(true);
      }
    }
  });
});
