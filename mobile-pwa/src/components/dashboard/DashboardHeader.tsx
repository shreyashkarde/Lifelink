import React, { useState, useEffect } from 'react';
import {
  Search,
  MapPin,
  Bell,
  Calendar,
  LogOut,
  User,
  Check,
  ChevronDown,
  Building2,
  Stethoscope,
  HeartPulse,
  Sparkles,
} from 'lucide-react';
import { ThemeToggle } from '../ui/ThemeToggle';
import { NetworkStatusIndicator } from '../ui/NetworkStatusIndicator';
import { type SupportedLanguage } from '../../utils/localization';
import { getSettingsCopy } from '../../utils/settingsI18n';

interface DashboardHeaderProps {
  userName: string;
  userRole?: string;
  lang: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  onSearchSelect?: (type: 'hospital' | 'doctor' | 'specialty', query: string) => void;
  onNavigateTab: (tab: any) => void;
  unreadNotificationsCount?: number;
  onLogout: () => void;
  apiFetch?: (url: string, options?: any) => Promise<any>;
}

interface SearchSuggestionItem {
  id?: string;
  type: 'hospital' | 'doctor' | 'specialty';
  title: string;
  subtitle: string;
  badge?: string;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  userName,
  userRole = 'PATIENT',
  lang,
  onLanguageChange,
  onSearchSelect,
  onNavigateTab,
  unreadNotificationsCount = 0,
  onLogout,
  apiFetch,
}) => {
  const navCopy = getSettingsCopy(lang).nav;
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [currentDateStr, setCurrentDateStr] = useState('');
  const [liveResults, setLiveResults] = useState<SearchSuggestionItem[]>([]);
  const [searchingDirectory, setSearchingDirectory] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    const options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
    setCurrentDateStr(now.toLocaleDateString('en-US', options));
  }, []);

  const quickShortcuts: SearchSuggestionItem[] = [
    { type: 'specialty', title: 'Emergency ER / Trauma Care', subtitle: 'Search registered hospitals & emergency care' },
    { type: 'specialty', title: 'Cardiology & Critical Care', subtitle: 'Filter specialists with live OPD slots' },
    { type: 'hospital', title: 'Nagpur Hospitals Directory', subtitle: 'Browse verified facilities & bed status' },
    { type: 'doctor', title: 'Available Specialists', subtitle: 'Find doctors accepting online appointments' },
  ];

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setLiveResults([]);
      setSearchingDirectory(false);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingDirectory(true);
      setSearchError(null);
      try {
        let res: any;
        const encoded = encodeURIComponent(trimmed);
        if (apiFetch) {
          res = await apiFetch(`/directory/search?q=${encoded}&limit=8`);
        } else {
          const baseUrl = import.meta.env.VITE_API_URL || '/api';
          const token = localStorage.getItem('token');
          const r = await fetch(`${baseUrl}/directory/search?q=${encoded}&limit=8`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          res = await r.json();
        }

        if (cancelled) return;
        const hospitals = Array.isArray(res?.hospitals) ? res.hospitals : [];
        const doctors = Array.isArray(res?.doctors) ? res.doctors : [];

        const mapped: SearchSuggestionItem[] = [
          ...hospitals.map((h: any) => ({
            id: h.id,
            type: 'hospital' as const,
            title: h.name,
            subtitle: [h.locality, h.tehsil || h.city, h.address].filter(Boolean).slice(0, 2).join(' · ') || 'Nagpur District Medical Center',
            badge: h.isPartner ? 'Partner' : h.categoryLabel || 'Directory',
          })),
          ...doctors.map((d: any) => ({
            id: d.id,
            type: 'doctor' as const,
            title: d.name,
            subtitle: [d.specialization, d.hospitalName].filter(Boolean).join(' · ') || 'Registered Specialist',
            badge: 'Doctor',
          })),
        ];

        setLiveResults(mapped);
      } catch (err: any) {
        if (!cancelled) {
          setLiveResults([]);
          setSearchError(err?.message || 'Unable to reach healthcare directory.');
        }
      } finally {
        if (!cancelled) {
          setSearchingDirectory(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, apiFetch]);

  const trimmedQuery = searchQuery.trim();
  const displayItems = trimmedQuery.length >= 2
    ? liveResults
    : quickShortcuts.filter(
        (s) =>
          !trimmedQuery ||
          s.title.toLowerCase().includes(trimmedQuery.toLowerCase()) ||
          s.subtitle.toLowerCase().includes(trimmedQuery.toLowerCase())
      );

  const handleSelectSuggestion = (item: SearchSuggestionItem) => {
    const queryToApply = trimmedQuery.length >= 2 ? item.title : '';
    if (onSearchSelect) {
      onSearchSelect(item.type, queryToApply);
    }
    if (item.type === 'doctor') {
      onNavigateTab('APPOINTMENTS');
    } else {
      onNavigateTab('DIRECTORY');
    }
    setShowSearchDropdown(false);
    setSearchQuery('');
  };

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedQuery) return;
    if (onSearchSelect) {
      onSearchSelect('hospital', trimmedQuery);
    } else {
      onNavigateTab('DIRECTORY');
    }
    setShowSearchDropdown(false);
  };

  return (
    <header className="px-3 py-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex flex-col gap-2 sticky top-0 z-30 transition-colors">
      {/* Row 1: Compact Brand + Reflowed Mobile Controls */}
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-teal-600 to-teal-500 flex items-center justify-center text-white shadow-sm shrink-0">
            <span className="font-mono font-black text-sm">✚</span>
          </div>
          <div className="min-w-0">
            <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100 block leading-tight truncate">
              LifeLink
            </span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block leading-tight truncate">
              Nagpur
            </span>
          </div>
        </div>

        {/* Right Controls — all accessible at 320px without clipping */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* NANI AI Assistant Quick Launch */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('lifelink:open-nani', { detail: { prompt: '' } }))}
            title="NANI Health Assistant"
            aria-label="Open NANI Health Assistant"
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 shadow-xs transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
          </button>

          {/* Notifications Button */}
          <button
            type="button"
            onClick={() => onNavigateTab('NOTIFICATIONS')}
            title={navCopy.notifications}
            aria-label={navCopy.notifications}
            className="relative w-8 h-8 rounded-lg flex items-center justify-center border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 shadow-xs transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
            )}
          </button>

          {/* Language Selector */}
          <select
            value={lang}
            onChange={(e) => onLanguageChange(e.target.value as SupportedLanguage)}
            aria-label="Language selection"
            className="h-8 px-1.5 rounded-lg bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/60 text-[11px] font-bold text-slate-700 dark:text-slate-300 outline-none cursor-pointer"
          >
            <option value="en">EN</option>
            <option value="hi">HI</option>
            <option value="mr">MR</option>
          </select>

          {/* Compact Theme Toggle */}
          <ThemeToggle variant="icon-toggle" />

          {/* Logout Quick Action */}
          <button
            type="button"
            onClick={onLogout}
            title={navCopy.signOut}
            aria-label={navCopy.signOut}
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 hover:text-rose-600 hover:border-rose-200 dark:hover:border-rose-900 shadow-xs transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Row 2: Full-Width Mobile Search Bar */}
      <form onSubmit={handleGlobalSearchSubmit} className="relative w-full min-w-0">
        <div className="relative w-full min-w-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowSearchDropdown(true);
            }}
            onFocus={() => setShowSearchDropdown(true)}
            onBlur={() => setTimeout(() => setShowSearchDropdown(false), 200)}
            placeholder="Search hospitals, doctors..."
            aria-label="Global hospital and doctor search"
            className="w-full min-w-0 h-9 pl-9 pr-8 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 rounded-xl text-xs outline-none focus:border-teal-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-teal-500/15 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-all"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          {searchQuery && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setSearchQuery('');
                setLiveResults([]);
                setSearchError(null);
              }}
              className="absolute right-2.5 top-2 px-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-bold cursor-pointer"
              aria-label="Clear global search"
            >
              ×
            </button>
          )}
        </div>

        {/* Live Search Suggestions Dropdown */}
        {showSearchDropdown && (
          <div className="absolute left-0 right-0 top-10 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-2 z-50 text-xs max-h-80 overflow-y-auto">
            <div className="px-2.5 py-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>{trimmedQuery.length >= 2 ? `Matches for "${trimmedQuery}"` : 'Suggestions'}</span>
              {trimmedQuery.length >= 2 && !searchingDirectory && !searchError && (
                <span>{displayItems.length}</span>
              )}
            </div>
            {searchingDirectory ? (
              <div className="p-3 text-center text-slate-400 text-xs">Searching Nagpur directory...</div>
            ) : searchError ? (
              <div className="p-3 text-center text-rose-500 text-xs">Unable to load directory ({searchError})</div>
            ) : displayItems.length > 0 ? (
              <>
                {displayItems.map((item, idx) => (
                  <button
                    key={item.id || idx}
                    type="button"
                    onMouseDown={() => handleSelectSuggestion(item)}
                    className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <div className="p-1.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 shrink-0">
                      {item.type === 'hospital' ? (
                        <Building2 className="w-3.5 h-3.5" />
                      ) : item.type === 'doctor' ? (
                        <Stethoscope className="w-3.5 h-3.5" />
                      ) : (
                        <HeartPulse className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">{item.title}</p>
                        {item.badge && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                    </div>
                  </button>
                ))}
              </>
            ) : (
              <div className="p-3 text-center space-y-1.5">
                <p className="text-slate-500 dark:text-slate-400 text-xs font-medium">
                  No matching records found for "{trimmedQuery}".
                </p>
              </div>
            )}
          </div>
        )}
      </form>
    </header>
  );
};

