import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  ChevronDown,
  Compass,
  FlaskConical,
  HelpCircle,
  Home,
  Info,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Ticket,
  User,
  Wallet,
} from 'lucide-react';
import { isAdminAccount } from '../config/admin';
import { useAuth } from '../context/AuthContext';
import { useDemoMode } from '../context/DemoModeContext';
import { useTheme } from '../context/ThemeContext';
import { BrandMark } from './ui';

export type ActiveTab =
  | 'home'
  | 'explore'
  | 'activity'
  | 'messages'
  | 'wallet'
  | 'admin'
  | 'profile'
  | 'help'
  | 'about';

interface NavbarProps {
  activeTab: ActiveTab;
  liveRideCount?: number;
  upcomingCount?: number;
  unreadChatCount?: number;
  isRefreshing?: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  onCenterAction: () => void;
  onSwitchMode: (mode: UserMode) => Promise<void>;
  onOpenDemoControls?: () => void;
  onManualRefresh?: () => void;
}

type UserMode = 'RIDER' | 'DRIVER';

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  liveRideCount = 0,
  upcomingCount = 0,
  unreadChatCount = 0,
  isRefreshing = false,
  onSelectTab,
  onCenterAction,
  onSwitchMode,
  onOpenDemoControls,
  onManualRefresh,
}) => {
  const { user, canToggleDemo, toggleDemoMode, logout } = useAuth();
  const { demoEnabled } = useDemoMode();
  const { resolved, setPreference } = useTheme();
  const [pendingMode, setPendingMode] = useState<UserMode | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Slidable iOS 26 Liquid Glass Mobile Dock Scrubbing State
  const dockTrackRef = useRef<HTMLDivElement | null>(null);
  const [dockScrubRatio, setDockScrubRatio] = useState<number | null>(null);
  const dockPointerDownRef = useRef<{ pointerId: number; startX: number; dragging: boolean } | null>(null);
  const dockLastHoveredSlotRef = useRef<number>(-1);
  const dockSuppressClickUntilRef = useRef<number>(0);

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

  const isDriverMode = shownMode === 'DRIVER';
  const isAdmin = isAdminAccount(user);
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
    badge?: 'live' | 'count' | 'unread';
  }> = [
    { id: 'home', label: 'Home', Icon: Home },
    ...(!isDriverMode ? [{ id: 'explore' as const, label: 'Explore', Icon: Compass }] : []),
    {
      id: 'activity',
      label: 'Activity',
      Icon: Car,
      badge: liveRideCount > 0 ? 'live' : upcomingCount > 0 ? 'count' : undefined,
    },
    {
      id: 'messages',
      label: 'Messages',
      Icon: MessageSquare,
      badge: unreadChatCount > 0 ? 'unread' : undefined,
    },
    { id: 'wallet', label: 'Wallet', Icon: Wallet },
  ];

  const mobileLeftTabs: Array<{
    id: ActiveTab;
    label: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
    hasLiveDot?: boolean;
  }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'activity', label: 'Activity', Icon: Car, hasLiveDot: liveRideCount > 0 },
  ];

  // Active slot index on the 5-slot mobile dock (0: Home, 1: Activity, 2: Explore/Post, 3: Messages, 4: Wallet)
  const activeDockSlot =
    activeTab === 'home'
      ? 0
      : activeTab === 'activity'
        ? 1
        : !isDriverMode && activeTab === 'explore'
          ? 2
          : activeTab === 'messages'
            ? 3
            : activeTab === 'wallet'
              ? 4
              : null;

  const computeDockRatioFromClientX = (clientX: number): { ratio: number; slot: number } => {
    const el = dockTrackRef.current;
    if (!el) return { ratio: activeDockSlot ?? 0, slot: activeDockSlot ?? 0 };
    const rect = el.getBoundingClientRect();
    const pad = 6;
    const innerWidth = Math.max(1, rect.width - pad * 2);
    const slotW = innerWidth / 5;
    const relX = clientX - rect.left - pad - slotW / 2;
    const ratio = Math.max(0, Math.min(4, relX / slotW));
    return { ratio, slot: Math.round(ratio) };
  };

  const handleDockPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dockPointerDownRef.current = { pointerId: e.pointerId, startX: e.clientX, dragging: false };
    dockLastHoveredSlotRef.current = activeDockSlot ?? -1;
  };

  const handleDockPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dockPointerDownRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    if (!state.dragging && Math.abs(e.clientX - state.startX) > 7) {
      state.dragging = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    if (!state.dragging) return;
    const { ratio, slot } = computeDockRatioFromClientX(e.clientX);
    setDockScrubRatio(ratio);
    if (slot !== dockLastHoveredSlotRef.current) {
      dockLastHoveredSlotRef.current = slot;
      try {
        navigator.vibrate?.(8);
      } catch {
        // ignore
      }
    }
  };

  const handleDockPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dockPointerDownRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const wasDragging = state.dragging;
    dockPointerDownRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDockScrubRatio(null);
    if (!wasDragging) return;

    dockSuppressClickUntilRef.current = Date.now() + 260;
    const { slot } = computeDockRatioFromClientX(e.clientX);
    if (slot === 0) onSelectTab('home');
    else if (slot === 1) onSelectTab('activity');
    else if (slot === 2) {
      if (isDriverMode) onCenterAction();
      else onSelectTab('explore');
    } else if (slot === 3) onSelectTab('messages');
    else if (slot === 4) onSelectTab('wallet');
  };

  const handleDockTabClick = (action: () => void) => {
    if (Date.now() < dockSuppressClickUntilRef.current) return;
    action();
  };

  const isDockScrubbing = dockScrubRatio !== null;
  const dockHoveredSlot = isDockScrubbing ? Math.round(dockScrubRatio) : activeDockSlot;
  const showDockGlassBubble =
    isDockScrubbing || (activeDockSlot !== null && activeDockSlot !== 2);
  const dockBubbleIndex = isDockScrubbing
    ? dockScrubRatio
    : activeDockSlot !== null && activeDockSlot !== 2
      ? activeDockSlot
      : 0;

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
                  {badge === 'unread' && (
                    <span className="rounded-full bg-hig-accent-fill px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utility Controls (44px Apple HIG tap targets) */}
          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            {onManualRefresh && (
              <button
                type="button"
                onClick={onManualRefresh}
                disabled={isRefreshing}
                title="Refresh tab"
                aria-label="Refresh current tab"
                className={`${
                  demoEnabled ? 'hidden sm:inline-flex' : 'inline-flex'
                } h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--hig-separator)] bg-surface-2 text-slate-600 transition duration-150 hover:bg-surface-3 hover:text-hig-label active:scale-[0.95] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] disabled:cursor-wait dark:text-[#AEAEB2] sm:h-[40px] sm:w-[40px]`}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-hig-accent' : ''}`}
                  strokeWidth={2}
                />
              </button>
            )}

            {demoEnabled && onOpenDemoControls && (
              <button
                type="button"
                onClick={onOpenDemoControls}
                title="Interactive Demo Controls (Driver & Rider)"
                className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/35 bg-amber-500/12 px-3 py-1.5 text-[12.5px] font-semibold text-amber-800 transition duration-150 hover:bg-amber-500/20 active:scale-[0.97] dark:text-[#FFD60A] sm:min-h-[40px]"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span>Demo</span>
              </button>
            )}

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
                  activeTab === 'profile' ||
                  activeTab === 'admin' ||
                  activeTab === 'help' ||
                  activeTab === 'about'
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

                    {canToggleDemo && (
                      <div className="my-1 rounded-[12px] border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-hig-label">
                            <FlaskConical className="h-4 w-4 text-hig-gold" />
                            Demo Version
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={demoEnabled}
                            aria-label="Toggle Demo Version"
                            onClick={() => {
                              setMenuOpen(false);
                              toggleDemoMode(!demoEnabled);
                            }}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ${
                              demoEnabled ? 'bg-amber-500 dark:bg-[#FFD60A]' : 'bg-surface-3'
                            }`}
                          >
                            <span
                              className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-hig-spring ${
                                demoEnabled ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                        {demoEnabled && onOpenDemoControls && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpen(false);
                              onOpenDemoControls();
                            }}
                            className="mt-1.5 w-full cursor-pointer rounded-lg bg-hig-elevated px-2.5 py-1.5 text-left text-[12px] font-semibold text-amber-800 transition hover:bg-surface-2 dark:text-[#FFD60A]"
                          >
                            Open Demo Controls →
                          </button>
                        )}
                      </div>
                    )}

                    {onManualRefresh && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onManualRefresh();
                        }}
                        className="flex min-h-[42px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
                      >
                        <RefreshCw
                          className={`h-4 w-4 text-hig-accent ${isRefreshing ? 'animate-spin' : ''}`}
                        />
                        Refresh Tab Data
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPreference(resolved === 'dark' ? 'light' : 'dark');
                        setMenuOpen(false);
                      }}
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
                        onSelectTab('help');
                      }}
                      className="flex min-h-[42px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
                    >
                      <HelpCircle className="h-4 w-4 text-slate-400" />
                      Help &amp; Safety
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
        {/* Subtle non-blocking iOS-style refresh sweep line */}
        <div
          aria-hidden={!isRefreshing}
          role="progressbar"
          aria-label="Syncing tab data"
          className={`pointer-events-none h-[2.5px] w-full overflow-hidden transition-opacity duration-200 ${
            isRefreshing ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="hig-refresh-bar h-full rounded-full" />
        </div>
      </header>

      {/* Slidable Floating Liquid Glass Mobile Capsule Dock (iOS 26 Refractive Glass) */}
      <nav
        aria-label="Primary"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))] md:hidden"
      >
        <div
          ref={dockTrackRef}
          onPointerDown={handleDockPointerDown}
          onPointerMove={handleDockPointerMove}
          onPointerUp={handleDockPointerEnd}
          onPointerCancel={handleDockPointerEnd}
          style={{ touchAction: 'pan-y' }}
          className="hig-glass pointer-events-auto relative mx-auto grid max-w-md select-none grid-cols-5 items-center rounded-full p-1.5"
        >
          {/* Continuous Slidable Liquid Glass Optical Lens */}
          <div
            aria-hidden
            style={{
              transform: `translate3d(${dockBubbleIndex * 100}%, 0, 0) scale(${isDockScrubbing ? 1.06 : 1})`,
              opacity: showDockGlassBubble ? (isDockScrubbing && dockHoveredSlot === 2 ? 0.55 : 1) : 0,
              transition: isDockScrubbing
                ? 'transform 55ms linear, opacity 140ms ease, box-shadow 160ms ease'
                : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease, box-shadow 200ms ease',
            }}
            className={`pointer-events-none absolute inset-y-1.5 left-1.5 z-0 w-[calc((100%-12px)/5)] rounded-full bg-white/85 dark:bg-white/[0.15] ${
              isDockScrubbing
                ? 'shadow-[inset_0_1.5px_0_rgba(255,255,255,0.98),0_6px_18px_rgba(0,0,0,0.14)] dark:shadow-[inset_0_1.5px_0_rgba(255,255,255,0.3),0_8px_22px_rgba(0,0,0,0.48)]'
                : 'shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_2px_10px_rgba(0,0,0,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_10px_rgba(0,0,0,0.35)]'
            }`}
          />

          {/* Left 2 Tabs: Home & Activity */}
          {mobileLeftTabs.map(({ id, label, Icon, hasLiveDot }, idx) => {
            const active = activeTab === id;
            const highlighted = dockHoveredSlot === idx;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleDockTabClick(() => onSelectTab(id))}
                aria-current={active ? 'page' : undefined}
                className={`relative z-10 flex h-[52px] cursor-pointer flex-col items-center justify-center gap-[3px] rounded-full px-1 text-[10.5px] font-semibold leading-[12px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent ${
                  highlighted
                    ? 'text-hig-accent'
                    : 'text-slate-600 hover:text-hig-label dark:text-[#AEAEB2]'
                }`}
              >
                <span className="relative flex h-[20px] w-[20px] items-center justify-center">
                  <Icon className="h-[20px] w-[20px]" strokeWidth={highlighted ? 2.2 : 1.75} />
                  {hasLiveDot && (
                    <span className="live-dot absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </span>
                <span>{label}</span>
              </button>
            );
          })}

          {/* Center Elevated Cardinal Action Button: Explore (Rider) | Post (Driver) */}
          {(() => {
            const centerActive = !isDriverMode && activeTab === 'explore';
            const centerHighlighted = centerActive || (isDockScrubbing && dockHoveredSlot === 2);
            const CenterIcon = isDriverMode ? Plus : Compass;
            const centerLabel = isDriverMode ? 'Post' : 'Explore';
            return (
              <button
                type="button"
                onClick={() =>
                  handleDockTabClick(() => (isDriverMode ? onCenterAction() : onSelectTab('explore')))
                }
                aria-label={isDriverMode ? 'Post a Trip' : 'Explore Rides'}
                aria-current={centerActive ? 'page' : undefined}
                className="group relative z-10 flex h-[52px] cursor-pointer flex-col items-center justify-end rounded-full pb-[8.5px] text-[10.5px] font-semibold leading-[12px] text-hig-accent transition focus:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent"
              >
                <span
                  className={`absolute -top-[16px] left-1/2 flex h-[44px] w-[44px] -translate-x-1/2 items-center justify-center rounded-full bg-gradient-to-b from-[#9E1B22] via-[#84151B] to-[#5C0D12] text-white shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.34),0_8px_18px_rgba(110,17,23,0.46)] transition duration-150 group-hover:from-[#8F161D] group-hover:to-[#4B0A0E] ${
                    centerHighlighted
                      ? 'scale-105 ring-[2.5px] ring-[#FFD60A] dark:ring-[#FFD60A]'
                      : 'ring-2 ring-white/85 dark:ring-white/20'
                  }`}
                >
                  <CenterIcon className="h-[21px] w-[21px]" strokeWidth={2.35} />
                </span>
                <span>{centerLabel}</span>
              </button>
            );
          })()}

          {/* Right 2 Tabs: Messages & Wallet */}
          {(() => {
            const active = activeTab === 'messages';
            const highlighted = dockHoveredSlot === 3;
            return (
              <button
                type="button"
                onClick={() => handleDockTabClick(() => onSelectTab('messages'))}
                aria-current={active ? 'page' : undefined}
                aria-label={`Messages${unreadChatCount > 0 ? ` (${unreadChatCount} unread)` : ''}`}
                className={`relative z-10 flex h-[52px] cursor-pointer flex-col items-center justify-center gap-[3px] rounded-full px-1 text-[10.5px] font-semibold leading-[12px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent ${
                  highlighted
                    ? 'text-hig-accent'
                    : 'text-slate-600 hover:text-hig-label dark:text-[#AEAEB2]'
                }`}
              >
                <span className="relative flex h-[20px] w-[20px] items-center justify-center">
                  <MessageSquare className="h-[20px] w-[20px]" strokeWidth={highlighted ? 2.2 : 1.75} />
                  {unreadChatCount > 0 && (
                    <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-hig-accent-fill px-1 text-[9.5px] font-bold leading-none text-white ring-2 ring-hig-elevated tabular-nums">
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </span>
                  )}
                </span>
                <span>Messages</span>
              </button>
            );
          })()}

          {(() => {
            const active = activeTab === 'wallet';
            const highlighted = dockHoveredSlot === 4;
            return (
              <button
                type="button"
                onClick={() => handleDockTabClick(() => onSelectTab('wallet'))}
                aria-current={active ? 'page' : undefined}
                className={`relative z-10 flex h-[52px] cursor-pointer flex-col items-center justify-center gap-[3px] rounded-full px-1 text-[10.5px] font-semibold leading-[12px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent ${
                  highlighted
                    ? 'text-hig-accent'
                    : 'text-slate-600 hover:text-hig-label dark:text-[#AEAEB2]'
                }`}
              >
                <span className="relative flex h-[20px] w-[20px] items-center justify-center">
                  <Wallet className="h-[20px] w-[20px]" strokeWidth={highlighted ? 2.2 : 1.75} />
                </span>
                <span>Wallet</span>
              </button>
            );
          })()}
        </div>
      </nav>
    </>
  );
};
