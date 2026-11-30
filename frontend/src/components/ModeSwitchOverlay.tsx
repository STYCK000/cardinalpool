import React from 'react';
import { Car, Compass } from 'lucide-react';
import { UserMode } from '../types';
import { BrandMark, Spinner } from './ui';

interface ModeSwitchOverlayProps {
  targetMode: UserMode | null;
}

export const ModeSwitchOverlay: React.FC<ModeSwitchOverlayProps> = ({ targetMode }) => {
  if (!targetMode) return null;

  const toDriver = targetMode === 'DRIVER';
  const Icon = toDriver ? Car : Compass;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 px-4 backdrop-blur-md animate-overlay-in"
    >
      <div className="flex w-full max-w-xs flex-col items-center rounded-[24px] border border-[#EDE8E0]/15 bg-[#0A0909]/95 px-7 py-8 text-center text-[#EDE8E0] shadow-lift animate-sheet-in">
        <div className="relative">
          <BrandMark size="md" stage />
          <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-[#0A0909] bg-[#9E1B22] text-[#EDE8E0]">
            <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
          </span>
        </div>

        <h2 className="mt-5 font-display text-lg font-bold tracking-[-0.025em] text-[#EDE8E0]">
          {toDriver ? 'Switching to Driver mode' : 'Switching to Rider mode'}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#A8A097]">
          {toDriver
            ? 'Loading trip posting, pick-up manifest, and cash-out controls.'
            : 'Loading open Manila corridors and seat reservations.'}
        </p>

        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-[11px] font-semibold text-[#F5B841]">
          <Spinner className="h-3.5 w-3.5 text-[#F5B841]" />
          Updating workspace
        </div>
      </div>
    </div>
  );
};
