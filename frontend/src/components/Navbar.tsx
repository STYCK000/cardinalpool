import React, { useState } from 'react';
import {
  Car,
  Compass,
  LogOut,
  MapPin,
  Moon,
  ShieldCheck,
  Sun,
  Ticket,
  User,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { BrandMark } from './ui';

export type ActiveTab = 'browse' | 'my-trips' | 'map' | 'wallet' | 'admin' | 'profile';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onModeError: (msg: string) => void;
}

type UserMode = 'RIDER' | 'DRIVER';

export const Navbar: React.FC<NavbarProps> = ({ activeTab, onSelectTab, onModeError }) => {
  const { user, logout, switchMode } = useAuth();
  const { resolved, setPreference } = useTheme();
  const [pendingMode, setPendingMode] = useState<UserMode | null>(null);
  if (!user) return null;

  const shownMode: UserMode = pendingMode ?? user.active_mode;

  const handleSelectMode = async (next: UserMode) => {
    if (next === shownMode || pendingMode) return;
    setPendingMode(next);
    try {
      await switchMode(next);
    } catch (err) {
      onModeError((err as Error).message);
      onSelectTab('profile');
    } finally {
      setPendingMode(null);
    }
  };

  const isDriver = user.active_mode === 'DRIVER';
  const isAdmin = Boolean(user.is_admin || user.university_role === 'FACULTY');

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    short: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
  }> = [
    { id: 'browse', label: 'Find rides', short: 'Rides', Icon: Compass },
    {
      id: 'my-trips',
      label: isDriver ? 'My trips' : 'My bookings',
      short: isDriver ? 'Trips' : 'Bookings',
      Icon: Car,
    },
    { id: 'map', label: 'Live map', short: 'Map', Icon: MapPin },
    { id: 'wallet', label: 'Wallet', short: 'Wallet', Icon: Wallet },
    ...(isAdmin ? [{ id: 'admin' as const, label: 'Dispense', short: 'Admin', Icon: ShieldCheck }] : []),
    { id: 'profile', label: 'Profile', short: 'Profile', Icon: User },
  ];

  return (
    <>
      <header className="glass sticky top-0 z-40 border-b border-slate-200/80">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:px-5 lg:px-8">
          <button
            type="button"
            onClick={() => onSelectTab('browse')}
            className="flex shrink-0 items-center gap-2 rounded-xl transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818]"
            aria-label="CardiRide home"
          >
            <BrandMark size="sm" />
            <span className="hidden font-display text-[17px] font-bold tracking-[-0.03em] text-slate-900 lg:block">
              CardiRide
            </span>
          </button>

          <nav className="ml-1 hidden items-center gap-0.5 md:flex lg:ml-2 lg:gap-1" aria-label="Primary">
            {navItems.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12.5px] font-medium tracking-[-0.01em] transition duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818] xl:px-3 xl:text-[13px] ${
                    active
                      ? 'bg-surface-2 text-slate-900 ring-1 ring-inset ring-slate-200'
                      : 'text-slate-500 hover:bg-surface-2/60 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`h-[15px] w-[15px] shrink-0 ${active ? 'text-[#D62818]' : ''}`}
                    strokeWidth={active ? 2.1 : 1.8}
                  />
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 lg:gap-2">
            <button
              type="button"
              onClick={() => onSelectTab('wallet')}
              title="Cardinal ticket balance"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-surface-2 px-2.5 py-1.5 text-[12.5px] font-semibold tabular-nums text-slate-900 transition duration-200 hover:bg-surface-3 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818] xl:px-3 xl:text-[13px]"
            >
              <Ticket className="h-3.5 w-3.5 text-gold-400" strokeWidth={2.1} />
              {user.ticket_balance}
              <span className="hidden text-xs font-normal text-slate-500 xl:inline">tickets</span>
            </button>

            <div
              role="group"
              aria-label="Switch between rider and driver mode"
              className="relative grid shrink-0 grid-cols-2 rounded-full border border-slate-200 bg-surface-2 p-0.5 text-[12px] font-semibold"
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
                  className={`relative z-10 whitespace-nowrap rounded-full px-2.5 py-1 text-center transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818] xl:px-3.5 ${
                    shownMode === m ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {m === 'RIDER' ? 'Rider' : 'Driver'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}
              title={resolved === 'dark' ? 'Switch to daylight mode' : 'Switch to obsidian dark mode'}
              aria-label={resolved === 'dark' ? 'Switch to daylight mode' : 'Switch to obsidian dark mode'}
              className="hidden rounded-full p-2 text-slate-500 transition duration-200 hover:bg-surface-2 hover:text-slate-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818] sm:inline-flex"
            >
              {resolved === 'dark' ? (
                <Sun className="h-[17px] w-[17px]" strokeWidth={1.8} />
              ) : (
                <Moon className="h-[17px] w-[17px]" strokeWidth={1.8} />
              )}
            </button>

            <button
              type="button"
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-full p-2 text-slate-500 transition duration-200 hover:bg-surface-2 hover:text-slate-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818]"
            >
              <LogOut className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>
          </div>
        </div>
      </header>

      <nav
        aria-label="Primary"
        className="glass fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className={`mx-auto grid max-w-md ${isAdmin ? 'grid-cols-6' : 'grid-cols-5'}`}>
          {navItems.map(({ id, short, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 pb-1.5 pt-2 text-[10px] font-medium transition-colors duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D62818] ${
                  active ? 'text-[#D62818] dark:text-[#F26C5C]' : 'text-slate-400'
                }`}
              >
                <Icon
                  className={`h-[21px] w-[21px] transition-transform duration-200 ${active ? 'scale-105' : ''}`}
                  strokeWidth={active ? 2.1 : 1.7}
                />
                {short}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
