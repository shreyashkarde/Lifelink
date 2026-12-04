import React, { useState } from 'react';
import {
  Activity,
  Bed,
  Bell,
  Building2,
  CalendarCheck,
  Home,
  LayoutGrid,
  Settings,
  ShieldAlert,
  Sparkles,
  Truck,
  User,
  X,
} from 'lucide-react';
import { type DashboardTab } from './DashboardSidebar';
import { type SupportedLanguage } from '../../utils/localization';
import { getSettingsCopy } from '../../utils/settingsI18n';

interface MobileBottomNavProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  lang?: SupportedLanguage;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  lang = 'en',
}) => {
  const nav = getSettingsCopy(lang).nav;
  const [moreOpen, setMoreOpen] = useState(false);

  const moreItems: { id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }>; accent: string }[] = [
    { id: 'APPOINTMENTS', label: nav.appointments, icon: CalendarCheck, accent: 'text-blue-500' },
    { id: 'HOSPITAL_BEDS', label: nav.beds, icon: Bed, accent: 'text-indigo-500' },
    { id: 'HISTORY', label: nav.history, icon: Truck, accent: 'text-amber-500' },
    { id: 'HEALTH_METRICS', label: nav.healthRecords, icon: Activity, accent: 'text-rose-500' },
    { id: 'NANI', label: nav.nani, icon: Sparkles, accent: 'text-teal-500' },
    { id: 'NOTIFICATIONS', label: nav.notifications, icon: Bell, accent: 'text-slate-500' },
    { id: 'SETTINGS', label: nav.settings, icon: Settings, accent: 'text-slate-500' },
  ];

  const isMoreActive = moreItems.some((item) => item.id === activeTab);

  const selectAndClose = (tab: DashboardTab) => {
    onSelectTab(tab);
    setMoreOpen(false);
  };

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 flex flex-col justify-end bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl">
            <div className="flex items-center justify-between mb-3 px-1">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                All Patient Portal Sections
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {moreItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectAndClose(item.id)}
                    className={`flex items-center gap-2.5 px-3 py-3 rounded-2xl text-left text-xs font-semibold border transition ${
                      active
                        ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-500/40 text-teal-700 dark:text-teal-300'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${item.accent}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] min-h-16 pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-around px-2 pt-1 z-40 transition-colors shadow-lg shadow-black/10"
      >
        <button
          type="button"
          onClick={() => selectAndClose('HOME')}
          className={`flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'HOME'
              ? 'text-teal-600 dark:text-teal-400 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-full">{nav.home}</span>
        </button>

        <button
          type="button"
          onClick={() => selectAndClose('DIRECTORY')}
          className={`flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'DIRECTORY'
              ? 'text-teal-600 dark:text-teal-400 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-full">{nav.hospitalsShort}</span>
        </button>

        <div className="relative -top-3">
          <button
            type="button"
            onClick={() => selectAndClose('SOS')}
            aria-label="Trigger Emergency SOS"
            className="w-13 h-13 rounded-full bg-rose-600 text-white shadow-lg shadow-rose-600/40 border-3 border-white dark:border-slate-900 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <ShieldAlert className="w-6 h-6 animate-pulse" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => selectAndClose('PROFILE')}
          className={`flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'PROFILE'
              ? 'text-teal-600 dark:text-teal-400 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <User className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-full">{nav.profileShort}</span>
        </button>

        <button
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          className={`flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl transition-colors cursor-pointer ${
            isMoreActive || moreOpen
              ? 'text-teal-600 dark:text-teal-400 font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-full">More</span>
        </button>
      </nav>
    </>
  );
};
