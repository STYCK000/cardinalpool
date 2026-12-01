import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  ChevronDown,
  Compass,
  HelpCircle,
  Home,
  Info,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Radio,
  ShieldCheck,
  Sun,
  Ticket,
  User,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { BrandMark } from './ui';

export type ActiveTab = 'home' | 'explore' | 'activity' | 'wallet' | 'admin' | 'profile' | 'about';

interface NavbarProps {
  activeTab: ActiveTab;
  liveRideCount?: number;
  upcomingCount?: number;
  unreadChatCount?: number;
  isRefreshing?: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenChat: () => void;
  onCenterAction: () => void;
  onSwitchMode: (mode: UserMode) => Promise<void>;
}

type UserMode = 'RIDER' | 'DRIVER';

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  liveRideCount = 0,
  upcomingCount = 0,
  unreadChatCount = 0,
  isRefreshing = false,
  onSelectTab,
  onOpenChat,
  onCenterAction,
  onSwitchMode,
}) => {
  const { user, logout } = useAuth();
  const { resolved, setPreference } = useTheme();
  const [pendingMode, setPendingMode] = useState<UserMode | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  if (!user) return null;

  const shownMode: UserMode = pendingMode ?? user.active_mode;

  const handleSelectMode = async (next: UserMode) => {
    if (next === shownMode || pendingMode) return;
    setMenuOpen(false);
    setPendingMode(next);
    try {
      await onSwitchMode(next);
    } finally {
      setPendingMode(null);
    }
  };

  const isAdmin = Boolean(user.is_admin || user.university_role === 'FACULTY');
  const initials = user.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const primaryTabs: Array<{
    id: ActiveTab;
    label: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
    badge?: 'live' | 'count';
  }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'explore', label: 'Explore', Icon: Compass },
    {
      id: 'activity',
      label: 'Activity',
      Icon: Car,
      badge: liveRideCount > 0 ? 'live' : upcomingCount > 0 ? 'count' : undefined,
    },
    { id: 'wallet', label: 'Wallet', Icon: Wallet },
  ];

  const mobileTabs: Array<{
    id: ActiveTab;
    label: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
    hasLiveDot?: boolean;
  }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'explore', label: 'Explore', Icon: Compass },
    { id: 'activity', label: 'Activity', Icon: Car, hasLiveDot: liveRideCount > 0 },
    { id: 'wallet', label: 'Wallet', Icon: Wallet },
  ];

  return (
    <>
      <header className="glass sticky top-0 z-40 border-b border-slate-200/80">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:px-5 lg:px-8">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex shrink-0 items-center gap-2 rounded-xl transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22]"
            aria-label="CardiRide home"
          >
            <BrandMark size="sm" />
            <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-slate-900">
              CardiRide
            </span>
          </button>

          {/* 3 Clean Primary Tabs on Desktop */}
          <nav className="ml-2 hidden items-center gap-1 md:flex lg:ml-4" aria-label="Primary">
            {primaryTabs.map(({ id, label, Icon, badge }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium tracking-[-0.01em] transition duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22] ${
                    active
                      ? 'bg-surface-2 text-slate-900 ring-1 ring-inset ring-slate-200'
                      : 'text-slate-500 hover:bg-surface-2/60 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`h-[15px] w-[15px] shrink-0 ${active ? 'text-[#9E1B22]' : ''}`}
                    strokeWidth={active ? 2.1 : 1.8}
                  />
                  {label}
                  {badge === 'live' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      Live
                    </span>
                  )}
                  {badge === 'count' && (
                    <span className="rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
                      {upcomingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utility Controls */}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenChat}
              aria-label={`Trip messages${unreadChatCount > 0 ? ` (${unreadChatCount} unread)` : ''}`}
              title="Trip messages"
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-surface-2 text-slate-700 transition duration-200 hover:bg-surface-3 hover:text-slate-900 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22]"
            >
              <MessageSquare className="h-4 w-4" strokeWidth={2} />
              {unreadChatCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#9E1B22] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-paper">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('wallet')}
              title="Cardinal ticket balance"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-surface-2 px-2.5 py-1.5 text-[12.5px] font-semibold tabular-nums text-slate-900 transition duration-200 hover:bg-surface-3 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22] sm:px-3 sm:text-[13px]"
            >
              <Ticket className="h-3.5 w-3.5 text-gold-400" strokeWidth={2.1} />
              {user.ticket_balance}
              <span className="hidden text-xs font-normal text-slate-500 sm:inline">tickets</span>
            </button>

            <div
              role="group"
              aria-label="Switch between rider and driver mode"
              className="relative hidden shrink-0 grid-cols-2 rounded-full border border-slate-200 bg-surface-2 p-0.5 text-[12px] font-semibold sm:grid"
            >
              <span
                aria-hidden
                className={`absolute inset-y-0.5 left-0.5 w-[calc(50%-0.125rem)] rounded-full bg-thumb shadow-thumb transition-transform duration-300 ease-apple ${
                  shownMode === 'DRIVER' ? 'translate-x-full' : 'translate-x-0'
                }`}
              />
              {(['RIDER', 'DRIVER'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={shownMode === m}
                  onClick={() => handleSelectMode(m)}
                  className={`relative z-10 whitespace-nowrap rounded-full px-3 py-1 text-center transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22] ${
                    shownMode === m ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {m === 'RIDER' ? 'Rider' : 'Driver'}
                </button>
              ))}
            </div>

            {/* Account Avatar Menu */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border p-1 pr-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22] ${
                  activeTab === 'profile' || activeTab === 'admin' || activeTab === 'about'
                    ? 'border-[#9E1B22] bg-cardinal-50'
                    : 'border-slate-200 bg-surface-2 hover:bg-surface-3'
                }`}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0A0909] font-display text-[11px] font-bold text-[#F5B841]">
                  {initials || 'M'}
                </span>
                {isAdmin && (
                  <ShieldCheck className="hidden h-3.5 w-3.5 text-[#9E1B22] sm:block" />
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-500 transition-transform ${
                    menuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-surface p-1.5 shadow-lift animate-fade-in"
                >
                  <div className="border-b border-slate-200 px-3 py-2.5">
                    <div className="truncate text-sm font-bold text-slate-900">{user.full_name}</div>
                    <div className="truncate text-[11px] text-slate-500">{user.email}</div>
                    {isAdmin && (
                      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#9E1B22]/15 px-2 py-0.5 text-[10px] font-semibold text-accent">
                        <ShieldCheck className="h-3 w-3" />
                        Admin enabled
                      </span>
                    )}
                  </div>

                  {/* Mobile mode switch inside menu */}
                  <div className="border-b border-slate-200 px-2 py-2.5 sm:hidden">
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Active mode
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-full border border-slate-200 bg-surface-2 p-1 text-xs font-semibold">
                      {(['RIDER', 'DRIVER'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleSelectMode(m)}
                          className={`rounded-full py-2 transition ${
                            shownMode === m ? 'bg-thumb text-slate-900 shadow-thumb' : 'text-slate-500'
                          }`}
                        >
                          {m === 'RIDER' ? 'Rider' : 'Driver'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onSelectTab('profile');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-slate-700 transition hover:bg-surface-2 hover:text-slate-900"
                    >
                      <User className="h-4 w-4 text-slate-400" />
                      Profile, Vehicle &amp; Ratings
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onSelectTab('admin');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-slate-700 transition hover:bg-surface-2 hover:text-slate-900"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#9E1B22]" />
                        Admin Console &amp; Dispense
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-slate-700 transition hover:bg-surface-2 hover:text-slate-900"
                    >
                      {resolved === 'dark' ? (
                        <Sun className="h-4 w-4 text-gold-400" />
                      ) : (
                        <Moon className="h-4 w-4 text-slate-500" />
                      )}
                      {resolved === 'dark' ? 'Switch to Daylight' : 'Switch to Obsidian'}
                    </button>
                  </div>

                  <div className="border-t border-slate-200 py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {}}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-slate-700 transition hover:bg-surface-2 hover:text-slate-900"
                    >
                      <HelpCircle className="h-4 w-4 text-slate-400" />
                      Help Center &amp; Support
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onSelectTab('about');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-slate-700 transition hover:bg-surface-2 hover:text-slate-900"
                    >
                      <Info className="h-4 w-4 text-slate-400" />
                      About Us
                    </button>
                  </div>

                  <div className="border-t border-slate-200 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        logout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-700 transition hover:bg-rose-500/10"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        {/* Subtle non-blocking background refresh progress line */}
        <div
          aria-hidden={!isRefreshing}
          className={`pointer-events-none h-[2px] w-full overflow-hidden transition-opacity duration-200 ${
            isRefreshing ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="h-full w-full animate-pulse bg-[#9E1B22]" />
        </div>
      </header>

      {/* Balanced 5-item Mobile Bottom Navigation */}
      <nav
        aria-label="Primary"
        className="glass fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-1">
          {mobileTabs.slice(0, 2).map(({ id, label, Icon, hasLiveDot }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center gap-0.5 rounded-xl pb-1.5 pt-2 text-[10px] font-medium transition-colors duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22]/60 ${
                  active ? 'text-[#9E1B22] dark:text-[#F26C5C]' : 'text-slate-400'
                }`}
              >
                {active && (
                  <span
                    aria-hidden
                    className="absolute top-0.5 h-0.5 w-6 rounded-full bg-gradient-to-r from-[#C82E36] to-[#8C151C]"
                  />
                )}
                <span className="relative">
                  <Icon
                    className={`h-[21px] w-[21px] transition-transform duration-200 ${active ? 'scale-105' : ''}`}
                    strokeWidth={active ? 2.1 : 1.7}
                  />
                  {hasLiveDot && (
                    <span className="live-dot absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </span>
                {label}
              </button>
            );
          })}

          {/* Center 5th Action Button with Cardinal Maroon Gradient */}
          {(() => {
            const canPost = Boolean(user.can_drive || user.active_mode === 'DRIVER');
            const showLiveAction = !canPost && liveRideCount > 0;
            const CenterIcon = showLiveAction ? Radio : Plus;
            const centerLabel = canPost ? 'Post' : showLiveAction ? 'Live' : 'Drive';
            return (
              <button
                type="button"
                onClick={onCenterAction}
                aria-label={canPost ? 'Post a trip' : showLiveAction ? 'Track live ride' : 'Set up driver profile'}
                className="group relative flex flex-col items-center gap-0.5 rounded-xl pb-1.5 pt-1 text-[10px] font-semibold text-[#9E1B22] transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22]/60 dark:text-[#F26C5C]"
              >
                <span className="relative -mt-4 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#C82E36] via-[#9E1B22] to-[#650E14] text-[#EDE8E0] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_18px_rgba(158,27,34,0.45)] ring-4 ring-paper transition duration-200 group-hover:from-[#D4363E] group-hover:to-[#781219] group-active:scale-95">
                  <CenterIcon className="h-5 w-5" strokeWidth={2.3} />
                  {showLiveAction && (
                    <span className="live-dot absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#9E1B22]" />
                  )}
                </span>
                <span>{centerLabel}</span>
              </button>
            );
          })()}

          {mobileTabs.slice(2).map(({ id, label, Icon, hasLiveDot }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center gap-0.5 rounded-xl pb-1.5 pt-2 text-[10px] font-medium transition-colors duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22]/60 ${
                  active ? 'text-[#9E1B22] dark:text-[#F26C5C]' : 'text-slate-400'
                }`}
              >
                {active && (
                  <span
                    aria-hidden
                    className="absolute top-0.5 h-0.5 w-6 rounded-full bg-gradient-to-r from-[#C82E36] to-[#8C151C]"
                  />
                )}
                <span className="relative">
                  <Icon
                    className={`h-[21px] w-[21px] transition-transform duration-200 ${active ? 'scale-105' : ''}`}
                    strokeWidth={active ? 2.1 : 1.7}
                  />
                  {hasLiveDot && (
                    <span className="live-dot absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </span>
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
