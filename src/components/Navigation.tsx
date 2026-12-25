import React from 'react';
import { Scale, Utensils, Dumbbell, Activity, CalendarDays, Settings } from 'lucide-react';

export type TabType = 'body' | 'nutrition' | 'workout' | 'cardio' | 'history' | 'settings';

interface NavigationProps {
  currentTab: TabType;
  onChangeTab: (tab: TabType) => void;
  hasActiveWorkout: boolean;
  hapticsEnabled?: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  currentTab,
  onChangeTab,
  hasActiveWorkout,
  hapticsEnabled = true,
}) => {
  const tabs = [
    { id: 'body' as TabType, label: '体組成', icon: Scale },
    { id: 'nutrition' as TabType, label: '食事', icon: Utensils },
    {
      id: 'workout' as TabType,
      label: '筋トレ',
      icon: Dumbbell,
      badge: hasActiveWorkout
    },
    { id: 'cardio' as TabType, label: '有酸素', icon: Activity },
    { id: 'history' as TabType, label: '履歴', icon: CalendarDays },
    { id: 'settings' as TabType, label: '設定', icon: Settings },
  ];

  const handleTabClick = (tabId: TabType) => {
    // 触感フィードバック (Web Vibration API)
    if (hapticsEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(10); } catch (_) {}
    }
    onChangeTab(tabId);
  };

  return (
    <nav className="app-nav fixed bottom-0 left-0 right-0 z-40 bg-dark-900/95 backdrop-blur-md border-t border-dark-800">
      <div className="flex items-center justify-around h-14 max-w-lg mx-auto px-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;

          return (
            <button
              key={tab.id}
              onClick={() => handleTabClick(tab.id)}
              className={`relative flex flex-col items-center justify-center flex-1 h-full transition-colors duration-150 active:opacity-75 ${
                isActive ? 'text-white' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full bg-white" />
              )}
              <div className="relative">
                <Icon className={`w-[19px] h-[19px] ${isActive ? 'stroke-[2.2px]' : 'stroke-[1.6px]'}`} />
                {tab.badge && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 bg-brand-neon rounded-full" />
                )}
              </div>
              <span className={`text-[10px] mt-1 tracking-tight whitespace-nowrap ${isActive ? 'font-semibold' : 'font-normal'}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
