import { describe, it, expect } from 'vitest';
import type { CachedModel } from 'runonweb/core';
import { groupByVoice } from './piperStorage';

describe('groupByVoice', () => {
  it('groups onnx and json files by voice id and ignores other repos', () => {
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
      { id: 'other/model', bytes: 5, files: [{ url: 'u4', path: 'a/b.onnx', bytes: 5 }] },
    ];
    const voices = groupByVoice(models);
    expect([...voices.keys()]).toEqual(['zh_CN-huayan-medium', 'zh_CN-huayan-x_low']);
    expect(voices.get('zh_CN-huayan-medium')).toEqual({ bytes: 61, urls: ['u1', 'u2'] });
  });
});
