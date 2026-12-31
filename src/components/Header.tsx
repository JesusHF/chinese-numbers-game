import React from 'react';
import { GameSettings } from '../types/game';
import { LanguageId } from '../types/language';
import { LANGUAGES, getLanguage } from '../languages';
import { StorageMenu } from './StorageMenu';

interface HeaderProps {
  settings: GameSettings;
  onLanguageChange: (langId: LanguageId) => void;
  canEditStorage: boolean;
  onStorageCleared: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  onLanguageChange,
  canEditStorage,
  onStorageCleared,
}) => {
  const lang = getLanguage(settings.language);

  // Dynamic accent colors per language
  const accentFrom = settings.language === 'ja' ? 'from-rose-600' : 'from-red-600';
  const accentTo = settings.language === 'ja' ? 'to-pink-500' : 'to-amber-500';
  const badgeBg = settings.language === 'ja' ? 'bg-rose-950' : 'bg-red-950';
  const badgeText = settings.language === 'ja' ? 'text-rose-300' : 'text-red-300';
  const badgeBorder = settings.language === 'ja' ? 'border-rose-800/60' : 'border-red-800/60';

  return (
    <header className="border-b border-stone-800 bg-stone-900/80 backdrop-blur sticky top-0 z-50 py-3 px-4 sm:py-4 sm:px-6">
      <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3 min-w-0">
          <div className={`w-10 h-10 shrink-0 rounded-xl bg-gradient-to-tr ${accentFrom} ${accentTo} flex items-center justify-center shadow-lg shadow-red-950/40`}>
            <span className="chinese-font text-white font-black text-xl">数</span>
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-lg text-stone-100 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{lang.uiText.title}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${badgeBg} ${badgeText} border ${badgeBorder} font-normal`}>
                {lang.uiText.badge}
              </span>
            </h1>
            <p className="text-xs text-stone-400">{lang.uiText.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto">
          {/* Language Selector Dropdown */}
          <select
            value={settings.language}
            onChange={(e) => onLanguageChange(e.target.value as LanguageId)}
            aria-label="Select language"
            className="flex-1 sm:flex-initial min-w-0 bg-stone-800/80 border border-stone-700/60 text-stone-100 px-3 py-1.5 rounded-lg text-xs font-medium focus:outline-none focus:border-red-500 cursor-pointer"
          >
            {(Object.keys(LANGUAGES) as LanguageId[]).map((langId) => {
              const l = LANGUAGES[langId];
              return (
                <option key={langId} value={langId}>
                  {l.flag} {l.nativeName} ({l.name})
                </option>
              );
            })}
          </select>

          {settings.language === 'zh' && canEditStorage && (
            <StorageMenu onCleared={onStorageCleared} />
          )}
        </div>
      </div>
    </header>
  );
};
