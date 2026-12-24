// Opens the live stream for a match, asking for every ball after `since`.
// Same host as the page, so it works in dev (through the Vite proxy) and in production.
// wss:// on an https page (browsers block ws:// there), ws:// on http.
export function openMatchSocket(matchId, since) {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const url = `${protocol}://${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  return new WebSocket(url);
}
