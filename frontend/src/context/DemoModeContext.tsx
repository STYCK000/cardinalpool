import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { DemoSimEvent } from '../services/demoEngine';
import { isDemoMode, setDemoFlag, subscribeDemoFlag } from '../config/demoFlag';

interface DemoModeContextValue {
  demoEnabled: boolean;
  setDemoEnabled: (enabled: boolean) => void;
  simState: { running: boolean; tripId: string | null; speed: 1 | 2; progress: number };
  startDriveSim: (tripId: string) => Promise<void>;
  stopDriveSim: () => void;
  setSimSpeed: (speed: 1 | 2) => void;
  runSimEvent: (event: DemoSimEvent) => string;
  resetDemo: () => void;
}

const DEFAULT_SIM_STATE: { running: boolean; tripId: string | null; speed: 1 | 2; progress: number } = {
  running: false,
  tripId: null,
  speed: 1,
  progress: 0,
};

const DemoModeContext = createContext<DemoModeContextValue | null>(null);

export const DemoModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [demoEnabled, setDemoEnabledState] = useState<boolean>(() => isDemoMode());
  const [simState, setSimState] = useState(DEFAULT_SIM_STATE);
  const engineRef = useRef<typeof import('../services/demoEngine') | null>(null);

  useEffect(() => {
    return subscribeDemoFlag(() => {
      setDemoEnabledState(isDemoMode());
    });
  }, []);

  // Dynamically load the Demo Engine ONLY when Demo Mode is actually enabled
  useEffect(() => {
    if (!demoEnabled) {
      setSimState(DEFAULT_SIM_STATE);
      return;
    }
    let cancelled = false;
    let unsub: (() => void) | null = null;
    void import('../services/demoEngine').then((mod) => {
      if (cancelled) return;
      engineRef.current = mod;
      setSimState(mod.getDemoDriveSimState());
      unsub = mod.subscribeDemoState(() => {
        setDemoEnabledState(mod.isDemoMode());
        setSimState(mod.getDemoDriveSimState());
      });
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [demoEnabled]);

  const setDemoEnabled = useCallback((enabled: boolean) => {
    setDemoFlag(enabled);
    setDemoEnabledState(enabled);
    if (engineRef.current) {
      engineRef.current.setDemoModeEnabled(enabled);
    }
  }, []);

  const startDriveSim = useCallback(async (tripId: string) => {
    const mod = engineRef.current ?? (await import('../services/demoEngine'));
    engineRef.current = mod;
    await mod.startDemoDriveSimulation(tripId);
  }, []);

  const stopDriveSim = useCallback(() => {
    engineRef.current?.stopDemoDriveSimulation();
  }, []);

  const setSimSpeed = useCallback((speed: 1 | 2) => {
    engineRef.current?.setDemoDriveSimSpeed(speed);
  }, []);

  const runSimEvent = useCallback((event: DemoSimEvent) => {
    if (engineRef.current) {
      return engineRef.current.triggerDemoEvent(event);
    }
    return 'Demo simulator is still initializing…';
  }, []);

  const resetDemo = useCallback(() => {
    engineRef.current?.resetDemoWorld();
  }, []);

  return (
    <DemoModeContext.Provider
      value={{
        demoEnabled,
        setDemoEnabled,
        simState,
        startDriveSim,
        stopDriveSim,
        setSimSpeed,
        runSimEvent,
        resetDemo,
      }}
    >
      {children}
    </DemoModeContext.Provider>
  );
};

export function useDemoMode(): DemoModeContextValue {
  const ctx = useContext(DemoModeContext);
  if (!ctx) throw new Error('useDemoMode must be used inside DemoModeProvider');
  return ctx;
}
