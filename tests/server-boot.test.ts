/**
 * End-to-end boot guard: spawn the REAL built artifacts and run the handshake
 * an MCP host runs at install time (`initialize` → `tools/list`), via the
 * fleet's shared suite.
 *
 * It catches what unit tests structurally cannot: an eager import of an
 * esbuild-externalised dependency (`dist/bundle.js` is booted ALONE, with no
 * `node_modules`, exactly as a `.mcpb` install unpacks it), and a `bin` that
 * points at a path `tsc` never emitted. Both run with NO credentials, which
 * proves the deferred-config-error pattern end to end.
 *
 * `minTools` is a LOWER BOUND (the full `KIA_WRITE_MODE=all` surface), never
 * an exact count — `tests/index.test.ts` owns the exact roster.
 */

import { join } from 'node:path';
import { defineServerBootSuite } from '@chrischall/mcp-utils/test';

defineServerBootSuite({
  root: join(import.meta.dirname, '..'),
  minTools: 18,
  mustInclude: ['kia_healthcheck', 'kia_session_status', 'kia_list_vehicles'],
  blankEnv: ['KIA_USERNAME', 'KIA_PASSWORD'],
  env: { KIA_WRITE_MODE: 'all' },
});
