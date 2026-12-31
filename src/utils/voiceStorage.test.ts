import { describe, it, expect } from 'bun:test';
import type { CachedModel } from 'runonweb/core';
import { groupByVoice } from './voiceStorage';

describe('groupByVoice', () => {
  it('groups Piper files by voice id, Supertonic files into one entry, and ignores other repos', () => {
    const models: CachedModel[] = [
      {
        id: 'rhasspy/piper-voices',
        bytes: 0,
        files: [
          { url: 'u1', path: 'zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx', bytes: 60 },
          { url: 'u2', path: 'zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx.json', bytes: 1 },
          { url: 'u3', path: 'zh/zh_CN/huayan/x_low/zh_CN-huayan-x_low.onnx', bytes: 20 },
        ],
      },
      {
        id: 'open-world-group/Supertonic-3-ONNX',
        bytes: 0,
        files: [
          { url: 'u5', path: 'onnx/text_encoder_fp16.onnx', bytes: 100 },
          { url: 'u6', path: 'voices/F1.bin', bytes: 2 },
        ],
      },
      { id: 'other/model', bytes: 5, files: [{ url: 'u4', path: 'a/b.onnx', bytes: 5 }] },
    ];
    const voices = groupByVoice(models);
    expect([...voices.keys()]).toEqual(['zh_CN-huayan-medium', 'zh_CN-huayan-x_low', 'supertonic-3']);
    expect(voices.get('zh_CN-huayan-medium')).toEqual({ bytes: 61, urls: ['u1', 'u2'] });
    expect(voices.get('supertonic-3')).toEqual({
      bytes: 102,
      urls: ['u5', 'u6'],
      modelId: 'open-world-group/Supertonic-3-ONNX',
    });
  });
});
