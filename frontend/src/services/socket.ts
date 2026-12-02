import { io, Socket } from 'socket.io-client';
import { getAuthToken } from './api';
import { demoSocketBus, isDemoMode } from './demoEngine';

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

export function getTrackingSocket(): Socket {
  if (isDemoMode()) {
    setConnectionState('connected');
    return demoSocketBus as unknown as Socket;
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
      autoConnect: true,
      reconnection: true,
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

    socketInstance.on('disconnect', () => {
      setConnectionState('reconnecting');
    });

    socketInstance.on('connect_error', () => {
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
  const next = (joinedTripCounts.get(tripId) || 0) + 1;
  joinedTripCounts.set(tripId, next);
  const socket = getTrackingSocket();
  // Always emit trip:join so the newly mounted subscriber gets an immediate snapshot + ETA
  socket.emit('trip:join', tripId);
}

/**
 * Leaves a trip tracking room only when the last subscriber on this client unmounts.
 */
export function leaveTripRoom(tripId: string): void {
  if (!tripId) return;
  const cur = joinedTripCounts.get(tripId) || 0;
  if (cur <= 1) {
    joinedTripCounts.delete(tripId);
    const socket = getTrackingSocket();
    socket.emit('trip:leave', tripId);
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
