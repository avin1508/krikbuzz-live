// Load test, the same idea as the assessors' test: N WebSocket clients on the live link,
// and every ball must reach every client within 1 second.
//
// Usage (from backend/):
//   npm run loadtest                                      → ws://localhost:4000, 50 clients, 30 s
//   node scripts/loadtest.js wss://your-domain 50 60
//   node scripts/loadtest.js ws://localhost:4000,ws://localhost:4001 50 30   → clients split across 2 instances
//
// Two phases:
//   1. connect all clients at once and time how long each takes to be ready
//      (connected + replay done), like a crowd of fans opening the app together
//   2. once all are ready, measure every new ball: did every client get it, in order, and how fast?
// "Spread" = first client receiving a ball → last client receiving it (no clock sync needed).
import { WebSocket } from 'ws';

const [base = 'ws://localhost:4000', clientsArg = '50', secondsArg = '30'] = process.argv.slice(2);
const CLIENTS = Number(clientsArg);
const SECONDS = Number(secondsArg);

const bases = base.split(','); // several instances: clients are shared out between them
const httpBase = bases[0].replace(/^ws/, 'http');
const detail = await (await fetch(`${httpBase}/api/matches/demo`)).json();
const startSeq = detail.balls.at(-1)?.seq ?? 0;

const firstSeen = new Map(); // seq → time the first client got it
const receivedBy = new Map(); // seq → how many clients got it
const spread = new Map(); // seq → last arrival - first arrival (ms)
let maxAge = 0; // ball saved on the server → received here (exact only if both clocks agree)
let outOfOrder = 0;

function openClient(i) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const ws = new WebSocket(`${bases[i % bases.length]}/ws?matchId=demo&since=${startSeq}`);
    let lastSeq = startSeq;

    ws.on('error', (err) => reject(new Error(`client ${i}: ${err.message}`)));
    ws.on('message', (data) => {
      const msg = JSON.parse(data);
      // "scoreboard" is sent when the replay is done: the client is ready.
      if (msg.type === 'scoreboard') resolve({ ws, joinMs: Date.now() - startedAt });
      if (msg.type !== 'ball') return;

      const now = Date.now();
      if (msg.seq <= lastSeq) outOfOrder += 1;
      lastSeq = msg.seq;
      if (!firstSeen.has(msg.seq)) firstSeen.set(msg.seq, now);
      receivedBy.set(msg.seq, (receivedBy.get(msg.seq) ?? 0) + 1);
      spread.set(msg.seq, now - firstSeen.get(msg.seq));
      maxAge = Math.max(maxAge, now - new Date(msg.createdAt).getTime());
    });
  });
}

console.log(`Connecting ${CLIENTS} clients to ${base} at once (from seq ${startSeq})...`);
const clients = await Promise.all(Array.from({ length: CLIENTS }, (_, i) => openClient(i)));
const joinTimes = clients.map((c) => c.joinMs);
const readySeq = Math.max(startSeq, ...firstSeen.keys()); // balls up to here arrived while clients were joining
maxAge = 0;

console.log(`All ready. Measuring live balls for ${SECONDS}s...`);
await new Promise((r) => setTimeout(r, SECONDS * 1000));
clients.forEach((c) => c.ws.close());

const seqs = [...receivedBy.keys()].filter((s) => s > readySeq).sort((a, b) => a - b);
const measured = seqs.slice(0, -1); // the very last ball may still be arriving when we stop
const missing = measured.filter((s) => receivedBy.get(s) < CLIENTS);
const gaps = measured.filter((s, i) => i > 0 && s !== measured[i - 1] + 1);
const worst = Math.max(0, ...measured.map((s) => spread.get(s)));
const late = measured.filter((s) => spread.get(s) > 1000);

console.log(`connected + ready:  ${clients.length}/${CLIENTS}, join time max ${Math.max(...joinTimes)} ms`);
console.log(`balls measured:     ${measured.length} (seq ${measured[0]}..${measured.at(-1)})`);
console.log(`missed by a client: ${missing.length}`);
console.log(`seq gaps:           ${gaps.length}`);
console.log(`out of order/dupes: ${outOfOrder}`);
console.log(`worst spread:       ${worst} ms (first → last client)`);
console.log(`balls over 1 s:     ${late.length}`);
console.log(`max server→client:  ${maxAge} ms (exact on localhost; needs synced clocks for a remote server)`);

const pass =
  clients.length === CLIENTS && measured.length > 0 && !missing.length && !gaps.length && !outOfOrder && !late.length;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
