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
      <header className="hig-glass-bar sticky top-0 z-40">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:px-5 lg:px-8">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 rounded-xl pr-1 transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)]"
            aria-label="CardiRide Home"
          >
            <BrandMark size="sm" />
            <span className="font-display text-[17px] font-bold tracking-[-0.02em] text-hig-label">
              CardiRide
            </span>
          </button>

          {/* Desktop Segmented Navigation */}
          <nav className="ml-2 hidden items-center gap-1 md:flex lg:ml-4" aria-label="Primary">
            {primaryTabs.map(({ id, label, Icon, badge }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[14px] font-medium tracking-[-0.01em] transition duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] ${
                    active
                      ? 'bg-hig-elevated font-semibold text-hig-label shadow-thumb ring-1 ring-inset ring-[var(--hig-separator)]'
                      : 'text-slate-500 hover:bg-surface-2/70 hover:text-hig-label'
                  }`}
                >
                  <Icon
                    className={`h-[15px] w-[15px] shrink-0 ${active ? 'text-hig-accent' : ''}`}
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

          {/* Right Utility Controls (44px Apple HIG tap targets) */}
          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onOpenChat}
              aria-label={`Messages${unreadChatCount > 0 ? ` (${unreadChatCount} unread)` : ''}`}
              title="Messages"
              className="relative inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--hig-separator)] bg-surface-2 text-hig-label transition duration-150 hover:bg-surface-3 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] sm:h-10 sm:w-10"
            >
              <MessageSquare className="h-[18px] w-[18px]" strokeWidth={1.9} />
              {unreadChatCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-hig-accent-fill px-1 text-[10px] font-bold leading-none text-white ring-2 ring-paper tabular-nums">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('wallet')}
              title="Ticket Balance"
              className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--hig-separator)] bg-surface-2 px-3 py-1.5 text-[13px] font-semibold tabular-nums text-hig-label transition duration-150 hover:bg-surface-3 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] sm:min-h-[40px] sm:px-3.5"
            >
              <Ticket className="h-3.5 w-3.5 text-hig-gold" strokeWidth={2.1} />
              {user.ticket_balance}
              <span className="hidden text-xs font-normal text-slate-500 sm:inline">tickets</span>
            </button>

            <div
              role="group"
              aria-label="Switch between Rider and Driver mode"
              className="relative hidden shrink-0 grid-cols-2 rounded-full border border-[var(--hig-separator)] bg-surface-2 p-0.5 text-[13px] font-semibold sm:grid"
            >
              <span
                aria-hidden
                className={`absolute inset-y-0.5 left-0.5 w-[calc(50%-0.125rem)] rounded-full bg-hig-elevated shadow-thumb transition-transform duration-300 ease-hig-spring ${
                  shownMode === 'DRIVER' ? 'translate-x-full' : 'translate-x-0'
                }`}
              />
              {(['RIDER', 'DRIVER'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={shownMode === m}
                  onClick={() => handleSelectMode(m)}
                  className={`relative z-10 min-h-[34px] cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent ${
                    shownMode === m ? 'text-hig-label' : 'text-slate-500 hover:text-hig-label'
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
                aria-label="Account menu"
                onClick={() => setMenuOpen((v) => !v)}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border p-1 pr-2.5 transition duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] sm:min-h-[40px] ${
                  activeTab === 'profile' || activeTab === 'admin' || activeTab === 'about'
                    ? 'border-hig-accent bg-hig-accent-tint'
                    : 'border-[var(--hig-separator)] bg-surface-2 hover:bg-surface-3'
                }`}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1E] font-display text-[11px] font-bold text-[#FFD60A] sm:h-7 sm:w-7">
                  {initials || 'M'}
                </span>
                {isAdmin && (
                  <ShieldCheck className="hidden h-3.5 w-3.5 text-hig-accent sm:block" />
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
                  className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-[20px] border border-[var(--hig-separator)] bg-hig-elevated p-1.5 shadow-hig-sheet animate-fade-in"
                >
                  <div className="border-b border-[var(--hig-separator)] px-3 py-2.5">
                    <div className="truncate text-[15px] font-semibold text-hig-label">{user.full_name}</div>
                    <div className="truncate text-[12px] text-slate-500">{user.email}</div>
                    {isAdmin && (
                      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-hig-accent-tint px-2 py-0.5 text-[11px] font-semibold text-hig-accent">
                        <ShieldCheck className="h-3 w-3" />
                        Admin
                      </span>
                    )}
                  </div>

                  {/* Mobile mode switch inside menu */}
                  <div className="border-b border-[var(--hig-separator)] px-2 py-2.5 sm:hidden">
                    <div className="mb-1.5 px-1 text-[11px] font-semibold text-slate-500">
                      Role
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1 text-[13px] font-semibold">
                      {(['RIDER', 'DRIVER'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleSelectMode(m)}
                          className={`min-h-[38px] cursor-pointer rounded-full py-1.5 transition ${
                            shownMode === m ? 'bg-hig-elevated text-hig-label shadow-thumb' : 'text-slate-500'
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
                      className="flex min-h-[42px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
                    >
                      <User className="h-4 w-4 text-slate-400" />
                      Profile &amp; Vehicle
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onSelectTab('admin');
                        }}
                        className="flex min-h-[42px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
                      >
                        <ShieldCheck className="h-4 w-4 text-hig-accent" />
                        Admin Console
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}
                      className="flex min-h-[42px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
                    >
                      {resolved === 'dark' ? (
                        <Sun className="h-4 w-4 text-hig-gold" />
                      ) : (
                        <Moon className="h-4 w-4 text-slate-500" />
                      )}
                      {resolved === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                    </button>
                  </div>

                  <div className="border-t border-[var(--hig-separator)] py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onSelectTab('about');
                      }}
                      className="flex min-h-[42px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
                    >
                      <HelpCircle className="h-4 w-4 text-slate-400" />
                      Help &amp; Support
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onSelectTab('about');
                      }}
                      className="flex min-h-[42px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
                    >
                      <Info className="h-4 w-4 text-slate-400" />
                      About CardiRide
                    </button>
                  </div>

                  <div className="border-t border-[var(--hig-separator)] pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        logout();
                      }}
                      className="flex min-h-[42px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[14px] font-medium text-rose-700 transition hover:bg-rose-500/10"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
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
          <div className="h-full w-full animate-pulse bg-hig-accent-fill" />
        </div>
      </header>

      {/* Floating Liquid Glass Mobile Capsule Dock (iOS 26 Refractive Glass) */}
      <nav
        aria-label="Primary"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="hig-glass pointer-events-auto relative mx-auto grid max-w-md grid-cols-5 items-end rounded-full px-1.5 py-1.5">
          {mobileTabs.slice(0, 2).map(({ id, label, Icon, hasLiveDot }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[10.5px] font-semibold transition duration-200 active:scale-[0.95] focus:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent ${
                  active
                    ? 'bg-white/70 text-hig-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.92),0_2px_10px_rgba(0,0,0,0.08)] dark:bg-white/[0.14] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_10px_rgba(0,0,0,0.35)]'
                    : 'text-slate-600 hover:text-hig-label dark:text-[#AEAEB2]'
                }`}
              >
                <span className="relative">
                  <Icon className="h-[20px] w-[20px]" strokeWidth={active ? 2.2 : 1.75} />
                  {hasLiveDot && (
                    <span className="live-dot absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </span>
                <span>{label}</span>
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
                aria-label={canPost ? 'Post a Trip' : showLiveAction ? 'Track Live Ride' : 'Set Up Driver Profile'}
                className="group relative flex min-h-[48px] cursor-pointer flex-col items-center justify-end gap-0.5 rounded-full pb-1 pt-0.5 text-[10.5px] font-semibold text-hig-accent transition active:scale-[0.95] focus:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent"
              >
                <span className="relative -mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#D42F2F] via-[#B91C1C] to-[#7F1D1D] text-white shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.38),0_8px_20px_rgba(185,28,28,0.44)] ring-2 ring-white/80 transition duration-150 group-hover:from-[#DC2626] group-hover:to-[#6B1111] group-active:scale-95 dark:ring-white/20">
                  <CenterIcon className="h-5 w-5" strokeWidth={2.4} />
                  {showLiveAction && (
                    <span className="live-dot absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#B91C1C]" />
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
                className={`relative flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[10.5px] font-semibold transition duration-200 active:scale-[0.95] focus:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent ${
                  active
                    ? 'bg-white/70 text-hig-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.92),0_2px_10px_rgba(0,0,0,0.08)] dark:bg-white/[0.14] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_10px_rgba(0,0,0,0.35)]'
                    : 'text-slate-600 hover:text-hig-label dark:text-[#AEAEB2]'
                }`}
              >
                <span className="relative">
                  <Icon className="h-[20px] w-[20px]" strokeWidth={active ? 2.2 : 1.75} />
                  {hasLiveDot && (
                    <span className="live-dot absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
