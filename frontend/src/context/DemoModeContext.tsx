import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DemoSimEvent,
  getDemoDriveSimState,
  isDemoMode,
  resetDemoWorld,
  setDemoDriveSimSpeed,
  setDemoModeEnabled,
  startDemoDriveSimulation,
  stopDemoDriveSimulation,
  subscribeDemoState,
  triggerDemoEvent,
} from '../services/demoEngine';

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

const DemoModeContext = createContext<DemoModeContextValue | null>(null);

export const DemoModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [demoEnabled, setDemoEnabledState] = useState<boolean>(() => isDemoMode());
  const [simState, setSimState] = useState(() => getDemoDriveSimState());

  useEffect(() => {
    return subscribeDemoState(() => {
      setDemoEnabledState(isDemoMode());
      setSimState(getDemoDriveSimState());
    });
  }, []);

  const setDemoEnabled = useCallback((enabled: boolean) => {
    setDemoModeEnabled(enabled);
    setDemoEnabledState(enabled);
  }, []);

  const startDriveSim = useCallback(async (tripId: string) => {
    await startDemoDriveSimulation(tripId);
  }, []);

  const stopDriveSim = useCallback(() => {
    stopDemoDriveSimulation();
  }, []);

  const setSimSpeed = useCallback((speed: 1 | 2) => {
    setDemoDriveSimSpeed(speed);
  }, []);

  const runSimEvent = useCallback((event: DemoSimEvent) => {
    return triggerDemoEvent(event);
  }, []);

  const resetDemo = useCallback(() => {
    resetDemoWorld();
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
