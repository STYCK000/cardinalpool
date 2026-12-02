import React, { useEffect, useRef, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { useDemoMode } from '../context/DemoModeContext';
import { SocketConnectionState, subscribeSocketConnection } from '../services/socket';

export const NetworkStatusPill: React.FC = () => {
  const { demoEnabled } = useDemoMode();
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [socketState, setSocketState] = useState<SocketConnectionState>('connected');
  const [recoveredBanner, setRecoveredBanner] = useState(false);
  const wasOfflineRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onOffline = () => {
      wasOfflineRef.current = true;
      setOnline(false);
      setRecoveredBanner(false);
    };
    const onOnline = () => {
      setOnline(true);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setRecoveredBanner(true);
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setRecoveredBanner(false), 2600);
      }
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (demoEnabled) {
      setSocketState('connected');
      return;
    }
    return subscribeSocketConnection((next) => {
      setSocketState(next);
      if (next !== 'connected') {
        wasOfflineRef.current = true;
      } else if (wasOfflineRef.current && online) {
        wasOfflineRef.current = false;
        setRecoveredBanner(true);
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setRecoveredBanner(false), 2600);
      }
    });
  }, [demoEnabled, online]);

  const showOffline = !online;
  const showReconnecting = online && !demoEnabled && socketState !== 'connected';
  const showRecovered = online && !showReconnecting && recoveredBanner;

  if (!showOffline && !showReconnecting && !showRecovered) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[64px] z-[45] flex justify-center px-4"
    >
      <div className="hig-glass pointer-events-auto inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold shadow-hig-glass">
        {showOffline ? (
          <>
            <WifiOff className="h-3.5 w-3.5 text-rose-500" />
            <span className="text-hig-label">Offline — waiting for signal…</span>
          </>
        ) : showReconnecting ? (
          <>
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
            <span className="text-hig-label">Reconnecting to live GPS…</span>
          </>
        ) : (
          <>
            <Wifi className="h-3.5 w-3.5 text-emerald-500 dark:text-[#30D158]" />
            <span className="text-emerald-700 dark:text-[#30D158]">Back online</span>
          </>
        )}
      </div>
    </div>
  );
};
