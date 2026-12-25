import React from 'react';
import { RefreshCw } from 'lucide-react';

interface HeaderProps {
  onSyncGAS: () => void;
  isSyncing?: boolean;
  activeSessionName?: string;
}

export const Header: React.FC<HeaderProps> = ({ onSyncGAS, isSyncing = false, activeSessionName }) => {
  return (
    <header className="app-header sticky top-0 z-40 bg-dark-900 border-b border-dark-800 px-4 flex items-center justify-between">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="min-w-0">
          <h1 className="text-[15px] font-semibold tracking-tight text-white leading-tight">
            Workout Logger
          </h1>
          {activeSessionName && (
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-medium leading-none mt-0.5 truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-neon shrink-0" />
              <span className="truncate">記録中: {activeSessionName}</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center">
        <button
          type="button"
          onClick={onSyncGAS}
          disabled={isSyncing}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-dark-850 hover:bg-dark-800 active:scale-95 transition-colors text-slate-300 hover:text-white border border-dark-700 text-xs font-medium cursor-pointer touch-manipulation"
          title="Googleスプレッドシートと同期"
          aria-label="同期"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-white' : 'text-slate-400'}`} />
          <span>同期</span>
        </button>
      </div>
    </header>
  );
};
