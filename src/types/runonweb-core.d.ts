// Minimal typings for the parts of `runonweb/core` used here (the SDK ships untyped-for-tsc TS sources).
export type ProgressInfo = {
  status: string;
  progress?: number;
  file?: string;
  loaded?: number;
  total?: number;
};

export type CachedFile = { url: string; path: string; bytes: number };
export type CachedModel = { id: string; files: CachedFile[]; bytes: number };

export function listCachedModels(): Promise<CachedModel[]>;
export function hasCachedModels(): Promise<boolean>;
export function clearModelCache(modelId: string): Promise<number>;
export function clearAllModelCache(): Promise<number>;
export function storageEstimate(): Promise<{ usage: number; quota: number } | null>;
export function formatBytes(bytes: number): string;
