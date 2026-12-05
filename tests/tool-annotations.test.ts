/**
 * The fleet annotation meta-test: every tool decides what it is.
 *
 * `destructiveHint` DEFAULTS TO TRUE whenever `readOnlyHint` is false, so a
 * write that forgets to declare it is published as destructive and nothing
 * fails — a considered `false` and a forgotten one leave identical
 * annotations. This reads the annotations off the REGISTERED tools (the same
 * `TOOL_REGISTRARS` the server serves, under `KIA_WRITE_MODE=all` so the door
 * commands are included) rather than a hand-kept list.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { annotationProblems, listRegisteredTools, type ListedTool } from '@chrischall/mcp-utils/test';
import type { KiaClient } from '../src/client.js';
import { TOOL_REGISTRARS } from '../src/registrars.js';

const stubClient = {} as unknown as KiaClient;
const originalWriteMode = process.env.KIA_WRITE_MODE;

afterEach(() => {
  if (originalWriteMode === undefined) delete process.env.KIA_WRITE_MODE;
  else process.env.KIA_WRITE_MODE = originalWriteMode;
});

async function served(): Promise<ListedTool[]> {
  process.env.KIA_WRITE_MODE = 'all';
  return listRegisteredTools(TOOL_REGISTRARS.map((register) => (server) => register(server, stubClient)));
}

interface Ann {
  readOnlyHint?: unknown;
  destructiveHint?: unknown;
  openWorldHint?: unknown;
}

async function servedAnnotations(): Promise<Record<string, Ann | undefined>> {
  return Object.fromEntries((await served()).map((t) => [t.name, t.annotations as Ann | undefined]));
}

describe('every tool declares what it is', () => {
  it('covers the full surface (guards against a registrar being dropped)', async () => {
    expect(Object.keys(await servedAnnotations())).toHaveLength(18);
  });

  it('passes the fleet annotation rules (explicit boolean hints, destructive declared on writes, no destructive reads)', async () => {
    expect(annotationProblems(await served())).toEqual([]);
  });

  it('holds the destructive set to the tools with no inverse', async () => {
    // start_login / send_otp / verify_otp spend login attempts and one-time
    // codes on an account that escalates to reCAPTCHA; unlock_doors reduces
    // the car's security and leaves it reduced. Everything else has an
    // inverse in this tool set (lock/unlock aside, start/stop, set again,
    // re-login after forget_session). Growing this set should be a decision.
    const destructive = Object.entries(await servedAnnotations())
      .filter(([, a]) => a?.readOnlyHint === false && a?.destructiveHint === true)
      .map(([name]) => name)
      .sort();
    expect(destructive).toEqual(['kia_send_otp', 'kia_start_login', 'kia_unlock_doors', 'kia_verify_otp']);
  });

  it('marks only the no-network tools as closed-world', async () => {
    const closed = Object.entries(await servedAnnotations())
      .filter(([, a]) => a?.openWorldHint === false)
      .map(([name]) => name)
      .sort();
    expect(closed).toEqual(['kia_forget_session', 'kia_session_status']);
  });
});
