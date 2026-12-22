import { useEffect } from 'react';
import { useDispatch, useStore } from 'react-redux';
import { openMatchSocket } from '../api/socket.js';
import { connectionChanged, messageReceived } from '../store/matchSlice.js';

const MAX_BACKOFF_MS = 10000;

// Keeps a live connection for a match. If it drops, it reconnects with
// exponential backoff and sends its last seq so the server replays what we missed.
export default function useLiveMatch(matchId, enabled) {
  const dispatch = useDispatch();
  const store = useStore();

  useEffect(() => {
    if (!enabled) return undefined;

    let socket = null;
    let retryTimer = null;
    let attempt = 0;
    let stopped = false;

    function connect() {
      dispatch(connectionChanged(attempt === 0 ? 'connecting' : 'reconnecting'));
      // Read lastSeq at connect time, so a reconnect asks for exactly what we missed.
      const since = store.getState().match.lastSeq;
      socket = openMatchSocket(matchId, since);

      socket.onopen = () => {
        attempt = 0;
        dispatch(connectionChanged('live'));
      };
      socket.onmessage = (event) => {
        dispatch(messageReceived(JSON.parse(event.data)));
      };
      socket.onclose = () => {
        if (stopped) return; // we closed it on purpose
        attempt += 1;
        dispatch(connectionChanged('reconnecting'));
        // 1s, 2s, 4s, 8s... capped, plus jitter so many fans don't retry at the same instant.
        const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** (attempt - 1)) + Math.random() * 300;
        retryTimer = setTimeout(connect, delay);
      };
    }

    // Network went away: drop the socket now instead of waiting for it to time out.
    function onOffline() {
      socket?.close();
    }
    // Network is back: reconnect right away instead of waiting for the backoff timer.
    function onOnline() {
      if (socket && (socket.readyState === 0 || socket.readyState === 1)) return; // already connecting/open
      clearTimeout(retryTimer);
      attempt = Math.max(attempt, 1);
      connect();
    }

    connect();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      socket?.close();
      dispatch(connectionChanged('idle'));
    };
  }, [dispatch, store, matchId, enabled]);
}
