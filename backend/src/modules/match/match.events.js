// In-process event bus. The simulator emits 'ball' here after saving a ball;
// the WebSocket hub (next chunk) listens and sends it to fans.
// With 2 instances, Redis pub/sub will carry these events between them.
import { EventEmitter } from 'node:events';

export const matchEvents = new EventEmitter();
