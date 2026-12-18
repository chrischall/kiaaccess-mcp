/**
 * `_meta.mint` context-group hints (mcp-host's context-groups contract), read
 * off the SERVED tool list — the same `TOOL_REGISTRARS` the entry point hands
 * to `runMcp`, under `KIA_WRITE_MODE=all` so the door commands are included.
 *
 * What this asserts is the contract's reviewer rules, not just this server's
 * table: every tool but the healthcheck is in the `home` group with a valid
 * intent; exactly one read is canonical, the cached status for "what is on or
 * off now" (a car answers no "what's new / due / on" question); aliases are short,
 * lowercase spoken words; and no tool names a `subject` (vehicle keys are
 * session-scoped and cannot be listed at start without a sign-in — see
 * src/tools/hints.ts).
 */

import { afterEach, describe, expect, it } from 'vitest';
import { expectCanonicalReadContract, expectMintHintContract, listRegisteredTools, mintHintReport, type ListedTool } from '@chrischall/mcp-utils/test';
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

type Mint = { canonical?: boolean; subject?: string; when?: unknown; aliases?: string[]; intent?: string };
const mintOf = (t: ListedTool): Mint | undefined => (t._meta as { mint?: Mint } | undefined)?.mint;

/** The intent each tool answers. A new tool must be placed here deliberately. */
const EXPECTED_INTENT: Record<string, string> = {
  kia_session_status: 'lookup',
  kia_start_login: 'other',
  kia_send_otp: 'other',
  kia_verify_otp: 'other',
  kia_forget_session: 'other',
  kia_list_vehicles: 'lookup',
  kia_vehicle_status: 'whats-status',
  kia_vehicle_location: 'lookup',
  kia_charge_targets: 'lookup',
  kia_refresh_status: 'other',
  kia_start_climate: 'turn-on-off',
  kia_stop_climate: 'turn-on-off',
  kia_start_charge: 'turn-on-off',
  kia_stop_charge: 'turn-on-off',
  kia_lock_doors: 'turn-on-off',
  kia_unlock_doors: 'turn-on-off',
  kia_set_charge_limits: 'change',
};

describe('_meta.mint context-group hints', () => {
  it('gives every served tool except the healthcheck a valid home-group hint (the mcp-host contract)', async () => {
    const tools = await served();
    expect(tools).toHaveLength(18);
    // kia_healthcheck is registered by mcp-utils' registerCredentialHealthcheckTool without a hint.
    expectMintHintContract(tools, { prefix: 'kia', domain: 'home' });
  });

  it('places each tool under the intent that fits what it does', async () => {
    const { byIntent } = mintHintReport(await served(), { prefix: 'kia', domain: 'home' });
    const actual = Object.fromEntries(
      Object.entries(byIntent).flatMap(([intent, names]) => names.map((n) => [n, intent])),
    );
    expect(actual).toEqual(EXPECTED_INTENT);
  });

  it('marks one canonical read, the cached status, and answers no what’s-new / what’s-due / what’s-on question', async () => {
    const tools = await served();
    for (const t of tools) expect(['whats-new', 'whats-due', 'whats-on'], t.name).not.toContain(mintOf(t)?.intent);
    expect(tools.filter((t) => mintOf(t)?.canonical).map((t) => t.name)).toEqual(['kia_vehicle_status']);
  });

  it('lets a host ask the canonical read with nothing but view: "brief"', async () => {
    const tools = await served();
    expectCanonicalReadContract(tools, { kia_vehicle_status: 'standing' });
    expect(tools.find((t) => t.name === 'kia_vehicle_status')?.inputSchema?.required ?? []).toEqual([]);
  });

  it('names no subject and no range: vehicles cannot be listed at start without a sign-in', async () => {
    for (const t of await served()) {
      expect(mintOf(t)?.subject, t.name).toBeUndefined();
      expect(mintOf(t)?.when, t.name).toBeUndefined();
    }
  });

  it('keeps aliases to the words a person says, never a tool name', async () => {
    const tools = await served();
    const names = tools.map((t) => t.name);
    const withAliases = tools.filter((t) => mintOf(t)?.aliases);
    expect(withAliases.length).toBeGreaterThan(0);
    for (const t of withAliases) for (const a of mintOf(t)!.aliases!) expect(names, t.name).not.toContain(a);
  });

  it('gives the switches the everyday words for what they reach', async () => {
    const tools = await served();
    const aliasesOf = (name: string) => mintOf(tools.find((t) => t.name === name)!)?.aliases ?? [];
    expect(aliasesOf('kia_start_climate')).toContain('warm up the car');
    expect(aliasesOf('kia_start_charge')).toContain('charging');
    expect(aliasesOf('kia_lock_doors')).toContain('lock the car');
    expect(aliasesOf('kia_vehicle_location')).toContain('where is my car');
  });
});
