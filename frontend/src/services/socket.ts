import { io, Socket } from 'socket.io-client';
import { isDemoMode } from '../config/demoFlag';
import { getAuthToken, triggerUnauthorized } from './api';

// Same-origin by default in production (when Express serves frontend/dist or behind reverse proxy),
// and proxied cleanly by Vite `/socket.io` in local dev — zero hardcoded localhost:4000.
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

export type SocketConnectionState = 'connected' | 'reconnecting' | 'disconnected';

let socketInstance: Socket | null = null;
let socketToken: string | null = null;
let connectionState: SocketConnectionState = 'connected';
const connectionListeners = new Set<(state: SocketConnectionState) => void>();

function setConnectionState(next: SocketConnectionState): void {
  if (connectionState === next) return;
  connectionState = next;
  for (const fn of Array.from(connectionListeners)) {
    fn(next);
  }
}

export function subscribeSocketConnection(
  listener: (state: SocketConnectionState) => void
): () => void {
  connectionListeners.add(listener);
  listener(connectionState);
  return () => {
    connectionListeners.delete(listener);
  };
}

// Reference-counted trip rooms so unmounting one view (e.g. LiveTripMap)
// never drops live location updates needed by another (e.g. LiveRidePopup / ActiveDriveView).
const joinedTripCounts = new Map<string, number>();

// Lightweight lazy proxy to demoSocketBus so demoEngine.ts (~2,250 lines) is NEVER bundled into live initial JS
type DemoHandler = (...args: unknown[]) => void;
let loadedDemoBus: {
  on: (event: string, fn: DemoHandler) => unknown;
  off: (event: string, fn?: DemoHandler) => unknown;
  emit: (event: string, ...args: unknown[]) => unknown;
} | null = null;
const pendingDemoListeners: Array<{ event: string; fn: DemoHandler }> = [];
const pendingDemoEmits: Array<{ event: string; args: unknown[] }> = [];
let demoBusLoading = false;

function ensureDemoBusLoaded(): void {
  if (loadedDemoBus || demoBusLoading) return;
  demoBusLoading = true;
  void import('./demoEngine')
    .then(({ demoSocketBus }) => {
      loadedDemoBus = demoSocketBus;
      for (const item of pendingDemoListeners.splice(0)) {
        demoSocketBus.on(item.event, item.fn);
      }
      for (const item of pendingDemoEmits.splice(0)) {
        demoSocketBus.emit(item.event, ...item.args);
      }
    })
    .finally(() => {
      demoBusLoading = false;
    });
}

const lazyDemoSocketProxy = {
  on(event: string, fn: DemoHandler) {
    if (loadedDemoBus) {
      loadedDemoBus.on(event, fn);
    } else {
      pendingDemoListeners.push({ event, fn });
      ensureDemoBusLoaded();
    }
    return this;
  },
  off(event: string, fn?: DemoHandler) {
    if (loadedDemoBus) {
      loadedDemoBus.off(event, fn);
    } else {
      for (let i = pendingDemoListeners.length - 1; i >= 0; i--) {
        if (pendingDemoListeners[i].event === event && (!fn || pendingDemoListeners[i].fn === fn)) {
          pendingDemoListeners.splice(i, 1);
        }
      }
    }
    return this;
  },
  emit(event: string, ...args: unknown[]) {
    if (loadedDemoBus) {
      loadedDemoBus.emit(event, ...args);
    } else {
      pendingDemoEmits.push({ event, args });
      ensureDemoBusLoaded();
    }
    return this;
  },
  disconnect() {
    // no-op in demo mode
  },
};

export function getTrackingSocket(): Socket {
  if (isDemoMode()) {
    setConnectionState('connected');
    ensureDemoBusLoaded();
    return lazyDemoSocketProxy as unknown as Socket;
  }

  const currentToken = getAuthToken();
  if (socketInstance && socketToken !== currentToken) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  if (!socketInstance) {
    socketToken = currentToken;
    socketInstance = io(SOCKET_URL, {
      auth: { token: currentToken },
      transports: ['websocket', 'polling'],
      autoConnect: Boolean(currentToken),
      reconnection: Boolean(currentToken),
      reconnectionDelay: 1000,
      reconnectionDelayMax: 6000,
    });

    // Automatically re-join active trip rooms after reconnects so Driver & Rider never drift out of sync
    socketInstance.on('connect', () => {
      setConnectionState('connected');
      for (const [tripId, count] of joinedTripCounts.entries()) {
        if (count > 0) {
          socketInstance?.emit('trip:join', tripId);
        }
      }
    });

    socketInstance.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') {
        setConnectionState('disconnected');
      } else {
        setConnectionState('reconnecting');
      }
    });

    socketInstance.on('connect_error', (err) => {
      const msg = String(err?.message || '');
      if (msg === 'UNAUTHORIZED' || msg === 'INVALID_TOKEN') {
        // Stop infinite unauthenticated reconnect loop on expired/revoked JWT
        socketInstance?.disconnect();
        setConnectionState('disconnected');
        if (getAuthToken()) {
          triggerUnauthorized('Your live session expired. Please sign in again.');
        }
        return;
      }
      setConnectionState('reconnecting');
    });
  }

  return socketInstance;
}

/**
 * Joins a trip tracking room with ref-counting and requests a fresh location + ETA snapshot.
 */
export function joinTripRoom(tripId: string): void {
  if (!tripId) return;
  if (!isDemoMode() && !getAuthToken()) return;
  const next = (joinedTripCounts.get(tripId) || 0) + 1;
  joinedTripCounts.set(tripId, next);
  const socket = getTrackingSocket();
  socket.emit('trip:join', tripId);
}

/**
 * Leaves a trip tracking room only when the last subscriber on this client unmounts.
 * Never instantiates a new socket if already disconnected (prevents post-logout reconnect loop).
 */
export function leaveTripRoom(tripId: string): void {
  if (!tripId) return;
  const cur = joinedTripCounts.get(tripId) || 0;
  if (cur <= 1) {
    joinedTripCounts.delete(tripId);
    if (isDemoMode()) {
      loadedDemoBus?.emit('trip:leave', tripId);
    } else if (socketInstance?.connected) {
      socketInstance.emit('trip:leave', tripId);
    }
  } else {
    joinedTripCounts.set(tripId, cur - 1);
  }
}

export function disconnectTrackingSocket(): void {
  joinedTripCounts.clear();
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
    socketToken = null;
  }
  setConnectionState('connected');
}
