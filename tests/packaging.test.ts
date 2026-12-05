/**
 * Publish-time packaging invariants (the fleet's shared checks): package.json
 * `files`/`bin`/`repository`, `.claude-plugin/plugin.json` declaring its MCP
 * config under the `mcpServers` key Claude Code reads (never `mcp`, which it
 * ignores) at a file that exists, `.mcp.json` launching via `npx`,
 * `server.json` limits and schema, and the `manifest.json` schema; then
 * `manifest.json#tools` against the served roster, and every version-bearing
 * file registered with release-please.
 */

import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkManifestRoster, checkPackaging, checkReleaseFiles, listRegisteredTools } from '@chrischall/mcp-utils/test';
import type { KiaClient } from '../src/client.js';
import { TOOL_REGISTRARS } from '../src/registrars.js';

const root = join(import.meta.dirname, '..');
const stubClient = {} as unknown as KiaClient;
const originalWriteMode = process.env.KIA_WRITE_MODE;

afterEach(() => {
  if (originalWriteMode === undefined) delete process.env.KIA_WRITE_MODE;
  else process.env.KIA_WRITE_MODE = originalWriteMode;
});

describe('packaging', () => {
  it('package.json, plugin.json, .mcp.json, server.json and manifest.json are publishable', () => {
    expect(checkPackaging({ root })).toEqual([]);
  });

  it('manifest.json#tools names exactly the served tools (full KIA_WRITE_MODE=all surface)', async () => {
    process.env.KIA_WRITE_MODE = 'all';
    const registered = await listRegisteredTools(
      TOOL_REGISTRARS.map((register) => (server) => register(server, stubClient)),
    );
    expect(checkManifestRoster({ root, registered })).toEqual([]);
  });

  it('every version-bearing file matches package.json and is registered with release-please', () => {
    expect(checkReleaseFiles({ root, versionFiles: ['src/version.ts'] })).toEqual([]);
  });
});
