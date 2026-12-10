/**
 * Trae Remote Relay - entry point.
 *
 * Usage:
 *   node src/index.js
 *
 * Env vars:
 *   RELAY_PORT   - WebSocket port for mobile app (default: 3000)
 *   CDP_PORT     - Trae CDP debug port (default: 9222)
 *   POLL_INTERVAL - chat state poll interval ms (default: 500)
 */
import { RelayServer } from './relay-server.js';

const relay = new RelayServer();

process.on('SIGINT', () => {
  console.log('\n[Relay] Shutting down...');
  relay.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  relay.stop();
  process.exit(0);
});

relay.start().catch((e) => {
  console.error('[Fatal]', e);
  process.exit(1);
});
