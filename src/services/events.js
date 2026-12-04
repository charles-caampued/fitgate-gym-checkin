/**
 * App-wide domain events (Node's built-in EventEmitter, a callback API).
 *
 * Services emit facts after they happen; listeners react without the service knowing about
 * them. Listeners must not throw (an exception in a listener would surface in the emitting
 * request), so register them with `on()` and keep them small. Current listeners are in
 * src/server.js (operations log lines). Events:
 *   payment:settled  { paymentId, reference, method, amountCentavos, via }
 *   member:deleted   { memberId, by }
 */
import { EventEmitter } from 'node:events';

const events = new EventEmitter();

export default events;
