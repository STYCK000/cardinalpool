import React from 'react';
import { UserMode } from '../types';
import { BrandMark, CrimsonTrails } from './ui';

export type SignInTransitionStage = 'idle' | 'flooding' | 'loading' | 'revealing';

interface SignInTransitionOverlayProps {
  stage: SignInTransitionStage;
  firstName?: string | null;
  activeMode?: UserMode;
}

/**
 * Full-screen post-sign-in loading transition.
 * Phase 1 ('flooding'): Overflows smoothly out of AuthView's Cardinal-Ember gradient panel
 *   (from top banner downward on mobile; from left panel rightward on desktop) over the login form.
 * Phase 2 ('loading'): Swaps AuthView to the Main Menu underneath while showing a calm
 *   Apple-style welcome mark & gold progress bar on the full-screen gradient.
 * Phase 3 ('revealing'): Smoothly lifts away to reveal the loaded Main Menu.
 */
export const SignInTransitionOverlay: React.FC<SignInTransitionOverlayProps> = ({
  stage,
  firstName,
  activeMode,
}) => {
  if (stage === 'idle') return null;

  const isRevealing = stage === 'revealing';
  const showContent = stage === 'loading' || stage === 'revealing';
  const displayName = firstName?.trim();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Signing in to CardiRide"
      className={`cr-signin-overflow fixed inset-0 z-[95] flex items-center justify-center overflow-hidden bg-[#5B1427] text-[#FDFCF9] dark:bg-[#0A0909] dark:text-[#F5F5F7] ${
        isRevealing ? 'cr-signin-overflow--revealing pointer-events-none' : ''
      }`}
    >
      {/* Matching Cardinal-Ember atmospheric gradient + sweeping light trails */}
      <CrimsonTrails variant="auth" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 dark:opacity-100"
        style={{
          background:
            'radial-gradient(circle at 32% 44%, rgba(158, 27, 34, 0.56) 0%, rgba(88, 16, 22, 0.44) 44%, rgba(10, 9, 9, 0.92) 100%)',
        }}
      />

      {/* Centered Apple-style Welcome & Loading Mark */}
      <div
        className={`relative z-10 flex max-w-xs flex-col items-center px-6 text-center transition-all duration-500 ease-hig-spring ${
          showContent && !isRevealing
            ? 'translate-y-0 scale-100 opacity-100'
            : isRevealing
              ? '-translate-y-2 scale-[0.97] opacity-0'
              : 'translate-y-3 scale-95 opacity-0'
        }`}
      >
        <div className="relative">
          <div
            aria-hidden
            className="absolute -inset-3 rounded-[28px] bg-[#F5B841]/20 blur-xl"
          />
          <BrandMark size="lg" stage />
        </div>

        <h2 className="mt-5 font-display text-[26px] font-bold leading-tight tracking-[-0.03em] text-[#FDFCF9] sm:text-[30px]">
          {displayName ? `Welcome, ${displayName}` : 'CardiRide'}
        </h2>
        <p className="mt-1.5 text-[13.5px] font-medium text-[#FDFCF9]/80 dark:text-[#D1D1D6]">
          {activeMode === 'DRIVER'
            ? 'Preparing your Driver Dashboard…'
            : 'Preparing your Mapúa commute…'}
        </p>

        {/* Minimal Mapúa Gold progress sweep */}
        <div
          aria-hidden
          className="mt-6 h-[3px] w-44 overflow-hidden rounded-full bg-white/20"
        >
          <div className="cr-signin-progress-fill h-full rounded-full bg-gradient-to-r from-[#F5B841] via-[#FDE68A] to-white" />
        </div>
      </div>
    </div>
  );
};
