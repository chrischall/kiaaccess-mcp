import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { McpToolError, withCallSignal } from '@chrischall/mcp-utils';
import { KiaCredentialError } from '../src/auth.js';
import {
  KiaClient,
  buildStartClimateBody,
  buildVehicleStatusBody,
  client as singletonClient,
  diffIgnoringSyncDate,
  extractVehicleStatus,
} from '../src/client.js';
import { KiaApiError, type FetchLike, type KiaRequestInit } from '../src/protocol.js';
import type { KiaSessionIO, KiaStoredSession } from '../src/session.js';

const DEVICE_ID = 'FAKE-DEVICE-0000-1111';
const VIN_KEY = 'FAKE-VEHICLE-KEY';
const RMTOKEN = 'fake-rmtoken';
const SID = 'fake-sid-1';

const OK = { statusCode: 0, errorType: 0, errorCode: 0, errorMessage: 'Success with response body' };

interface StubResponse {
  body: unknown;
  headers?: Record<string, string>;
  status?: number;
}

interface Recorded {
  url: string;
  init: KiaRequestInit;
}

/** Queue-backed fetch stub. Every test asserts against `calls`. */
function stubFetch(responses: StubResponse[]): { fetchImpl: FetchLike; calls: Recorded[] } {
  const calls: Recorded[] = [];
  let index = 0;
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const spec = responses[index++];
    if (spec === undefined) throw new Error(`unexpected extra fetch to ${url}`);
    return {
      status: spec.status ?? 200,
      headers: new Headers(spec.headers ?? {}),
      text: async () => JSON.stringify(spec.body),
    } as unknown as Response;
  };
  return { fetchImpl, calls };
}

/** The `prof/authUser` refresh that mints a sid. */
const AUTH_OK: StubResponse = { headers: { sid: SID }, body: { status: OK } };

/** A session store that never touches disk. */
/** A `.then` fulfilment handler for a call that must reject; typed `never` so the error branch is the result type. */
function rejected(): never {
  throw new Error('expected the call to reject');
}

function memoryIO(initial: KiaStoredSession | null = null): KiaSessionIO & { saved: KiaStoredSession[] } {
  const saved: KiaStoredSession[] = [];
  let current = initial;
  return {
    saved,
    load: () => current,
    save: (session) => {
      saved.push(session);
      current = session;
    },
    clear: () => {
      current = null;
    },
  };
}

function makeClient(fetchImpl: FetchLike, overrides: Record<string, unknown> = {}): KiaClient {
  return new KiaClient({
    username: 'driver@example.test',
    password: 'fake-password',
    rmtoken: RMTOKEN,
    deviceId: DEVICE_ID,
    sessionIO: memoryIO(),
    fetchImpl,
    ...overrides,
  });
}

describe('deferred config error', () => {
  beforeEach(() => {
    delete process.env.KIA_USERNAME;
    delete process.env.KIA_PASSWORD;
  });

  it('constructs without credentials so the server still boots and answers tools/list', () => {
    expect(() => new KiaClient()).not.toThrow();
  });

  it('exports a module-level singleton for the stdio server', () => {
    expect(singletonClient).toBeInstanceOf(KiaClient);
  });

  it('does no I/O, randomness or timers at construction (Workers global scope forbids them)', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const uuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID');
    const timerSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      new KiaClient();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(uuidSpy).not.toHaveBeenCalled();
      expect(timerSpy).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('rethrows the config error at request time, without making a network call', async () => {
    const { fetchImpl, calls } = stubFetch([]);
    const client = new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO(), fetchImpl });
    await expect(client.listVehicles()).rejects.toThrow(/KIA_USERNAME/);
    await expect(client.listVehicles()).rejects.toThrow(/KIA_PASSWORD/);
    expect(calls).toHaveLength(0);
  });

  it('names only the credential that is actually missing', async () => {
    process.env.KIA_USERNAME = 'driver@example.test';
    const { fetchImpl } = stubFetch([]);
    const client = new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO(), fetchImpl });
    const err = await client.listVehicles().then(rejected, (e: unknown) => e as Error);
    expect(err.message).toContain('KIA_PASSWORD');
    expect(err.message).not.toContain('KIA_USERNAME');
  });

  it('defers the exact both-missing message and hint, not the raw requireEnvVar error', async () => {
    const client = new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO(), fetchImpl: stubFetch([]).fetchImpl });
    expect(client.isConfigured()).toBe(false);
    const err = await client.listVehicles().then(rejected, (e: unknown) => e as McpToolError);
    expect(err).toBeInstanceOf(McpToolError);
    expect(err.message).toBe('kiaaccess-mcp is not configured: KIA_USERNAME and KIA_PASSWORD are not set.');
    expect(err.message).not.toContain('Missing required environment variable');
    expect(err.hint).toContain('Copy .env.example to .env');
  });

  it('defers the exact one-missing message (singular) for each credential', async () => {
    process.env.KIA_USERNAME = 'driver@example.test';
    const noPassword = new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO(), fetchImpl: stubFetch([]).fetchImpl });
    expect((await noPassword.listVehicles().then(rejected, (e: unknown) => e as Error)).message).toBe(
      'kiaaccess-mcp is not configured: KIA_PASSWORD is not set.',
    );

    delete process.env.KIA_USERNAME;
    process.env.KIA_PASSWORD = 'fake-password';
    const noUsername = new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO(), fetchImpl: stubFetch([]).fetchImpl });
    expect((await noUsername.listVehicles().then(rejected, (e: unknown) => e as Error)).message).toBe(
      'kiaaccess-mcp is not configured: KIA_USERNAME is not set.',
    );
  });

  it('treats an unsubstituted ${...} placeholder credential as missing', () => {
    process.env.KIA_USERNAME = 'driver@example.test';
    process.env.KIA_PASSWORD = '${user_config.kia_password}';
    expect(new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO() }).isConfigured()).toBe(false);
  });

  it('reads credentials from the environment when none are injected', async () => {
    process.env.KIA_USERNAME = 'driver@example.test';
    process.env.KIA_PASSWORD = 'fake-password';
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = new KiaClient({ rmtoken: RMTOKEN, deviceId: DEVICE_ID, sessionIO: memoryIO(), fetchImpl });
    await client.listVehicles();
    expect(JSON.parse(calls[0].init.body!).userCredential.userId).toBe('driver@example.test');
  });

  it('reports whether it is configured without throwing', () => {
    expect(new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO() }).isConfigured()).toBe(false);
    expect(
      new KiaClient({ username: 'driver@example.test', password: 'fake-password', deviceId: DEVICE_ID, sessionIO: memoryIO() })
        .isConfigured(),
    ).toBe(true);
  });
});

describe('sid minting', () => {
  beforeEach(() => {
    process.env.KIA_USERNAME = 'driver@example.test';
    process.env.KIA_PASSWORD = 'fake-password';
  });

  afterEach(() => {
    delete process.env.KIA_USERNAME;
    delete process.env.KIA_PASSWORD;
    delete process.env.KIA_RMTOKEN;
  });

  it('mints a sid from the rmtoken before the first read, then reuses it', async () => {
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      { body: { status: OK, payload: { vehicleSummary: [{ vehicleKey: VIN_KEY, vin: 'FAKEVIN' }] } } },
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = makeClient(fetchImpl);

    const vehicles = await client.listVehicles();
    await client.listVehicles();

    expect(vehicles).toEqual([{ vehicleKey: VIN_KEY, vin: 'FAKEVIN' }]);
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.owners.kia.com/apigw/v1/prof/authUser',
      'https://api.owners.kia.com/apigw/v1/ownr/gvl',
      'https://api.owners.kia.com/apigw/v1/ownr/gvl',
    ]);
    expect(calls[1].init.headers.sid).toBe(SID);
    expect(calls[1].init.headers.date).toMatch(/GMT$/);
  });

  it('coalesces a concurrent burst onto ONE refresh', async () => {
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      { body: { status: OK, payload: { vehicleSummary: [] } } },
      { body: { status: OK, payload: { vehicleSummary: [] } } },
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = makeClient(fetchImpl);

    await Promise.all([client.listVehicles(), client.listVehicles(), client.listVehicles()]);

    expect(calls.filter((c) => c.url.endsWith('prof/authUser'))).toHaveLength(1);
  });

  it('loads the rmtoken from the session store when none is injected', async () => {
    const io = memoryIO({
      accountId: 'driver@example.test',
      rmtoken: 'fake-rmtoken-from-disk',
      deviceId: DEVICE_ID,
      updatedAt: '2026-07-27T19:00:00.000Z',
    });
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    const client = makeClient(fetchImpl, { rmtoken: undefined, sessionIO: io });

    await client.listVehicles();

    expect(calls[0].init.headers.rmtoken).toBe('fake-rmtoken-from-disk');
  });

  it('loads the rmtoken from KIA_RMTOKEN when none is injected (the hosted path)', async () => {
    process.env.KIA_RMTOKEN = 'fake-rmtoken-from-env';
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    const client = makeClient(fetchImpl, { rmtoken: undefined });

    await client.listVehicles();

    expect(calls[0].init.headers.rmtoken).toBe('fake-rmtoken-from-env');
  });

  it('prefers KIA_RMTOKEN over a token on disk, so the host is not overridden by stale state', async () => {
    process.env.KIA_RMTOKEN = 'fake-rmtoken-from-env';
    const io = memoryIO({
      accountId: 'driver@example.test',
      rmtoken: 'fake-rmtoken-from-disk',
      deviceId: DEVICE_ID,
      updatedAt: '2026-07-27T19:00:00.000Z',
    });
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    const client = makeClient(fetchImpl, { rmtoken: undefined, sessionIO: io });

    await client.listVehicles();

    expect(calls[0].init.headers.rmtoken).toBe('fake-rmtoken-from-env');
  });

  it('still prefers an explicitly injected rmtoken over KIA_RMTOKEN', async () => {
    process.env.KIA_RMTOKEN = 'fake-rmtoken-from-env';
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();

    expect(calls[0].init.headers.rmtoken).toBe(RMTOKEN);
  });

  it('asks for the MFA bootstrap when there is no rmtoken anywhere', async () => {
    const { fetchImpl, calls } = stubFetch([]);
    const client = makeClient(fetchImpl, { rmtoken: undefined });
    await expect(client.listVehicles()).rejects.toThrow(/one-time|bootstrap/i);
    expect(calls).toHaveLength(0);
  });

  it('never retries a credential rejection (that would escalate to reCAPTCHA)', async () => {
    const { fetchImpl, calls } = stubFetch([
      {
        body: {
          status: { statusCode: 1, errorCode: 1001, errorMessage: 'Invalid Email or Password' },
          payload: { loginAttempt: 1 },
        },
      },
    ]);
    const client = makeClient(fetchImpl);

    await expect(client.listVehicles()).rejects.toBeInstanceOf(KiaCredentialError);
    expect(calls).toHaveLength(1);
  });

  it('latches a credential rejection so LATER calls do not resend the rejected password', async () => {
    const { fetchImpl, calls } = stubFetch([
      {
        body: {
          status: { statusCode: 1, errorCode: 1001, errorMessage: 'Invalid Email or Password' },
          payload: { loginAttempt: 1 },
        },
      },
    ]);
    const client = makeClient(fetchImpl);

    await expect(client.listVehicles()).rejects.toBeInstanceOf(KiaCredentialError);
    // A second tool call (a model retry, a healthcheck, another read) must
    // rethrow the same rejection locally: each resend is one more failed login
    // towards Kia's permanent reCAPTCHA escalation.
    await expect(client.listVehicles()).rejects.toBeInstanceOf(KiaCredentialError);
    await expect(client.getVehicleStatus(VIN_KEY)).rejects.toBeInstanceOf(KiaCredentialError);
    expect(calls.filter((c) => c.url.endsWith('prof/authUser'))).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it('clears the latched rejection when the session is forgotten', async () => {
    const { fetchImpl, calls } = stubFetch([
      { body: { status: { statusCode: 1, errorCode: 1001, errorMessage: 'Invalid Email or Password' } } },
      AUTH_OK,
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = makeClient(fetchImpl);

    await expect(client.listVehicles()).rejects.toBeInstanceOf(KiaCredentialError);
    client.forgetSession();
    await expect(client.listVehicles()).resolves.toEqual([]);
    expect(calls).toHaveLength(3);
  });

  it('clears the latched rejection after a fresh MFA bootstrap completes', async () => {
    const { fetchImpl, calls } = stubFetch([
      { body: { status: { statusCode: 1, errorCode: 1001, errorMessage: 'Invalid Email or Password' } } },
      { headers: { sid: SID, rmtoken: 'fake-rmtoken-new' }, body: { status: OK } },
      AUTH_OK,
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = makeClient(fetchImpl);

    await expect(client.listVehicles()).rejects.toBeInstanceOf(KiaCredentialError);
    await client.completeLogin({ otpKey: 'fake-otp-key', xid: 'fake-xid', otp: '000000' });
    await expect(client.listVehicles()).resolves.toEqual([]);
    expect(calls).toHaveLength(4);
  });

  it('does not latch a non-credential mint failure', async () => {
    const { fetchImpl, calls } = stubFetch([
      { body: { status: { statusCode: 1, errorCode: 9999, errorMessage: 'Temporary outage' } } },
      AUTH_OK,
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = makeClient(fetchImpl);

    await expect(client.listVehicles()).rejects.toThrow(/outage/);
    await expect(client.listVehicles()).resolves.toEqual([]);
    expect(calls).toHaveLength(3);
  });

  it('re-mints and replays exactly once when a call reports an expired session', async () => {
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      { body: { status: { statusCode: 1, errorCode: 5001, errorMessage: 'Session Key is either invalid or expired' } } },
      { headers: { sid: 'fake-sid-2' }, body: { status: OK } },
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = makeClient(fetchImpl);

    await expect(client.listVehicles()).resolves.toEqual([]);
    expect(calls.map((c) => c.url.split('/v1/')[1])).toEqual([
      'prof/authUser',
      'ownr/gvl',
      'prof/authUser',
      'ownr/gvl',
    ]);
    expect(calls[3].init.headers.sid).toBe('fake-sid-2');
  });

  it('persists a rotated rmtoken but leaves an unrotated one alone', async () => {
    const io = memoryIO();
    const { fetchImpl } = stubFetch([
      { headers: { sid: SID, rmtoken: 'fake-rmtoken-2' }, body: { status: OK } },
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = makeClient(fetchImpl, { sessionIO: io });

    await client.listVehicles();

    expect(io.saved).toHaveLength(1);
    expect(io.saved[0].rmtoken).toBe('fake-rmtoken-2');
  });

  it('does not rewrite the store when the rmtoken is unchanged', async () => {
    const io = memoryIO();
    const { fetchImpl } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    await makeClient(fetchImpl, { sessionIO: io }).listVehicles();
    expect(io.saved).toHaveLength(0);
  });

  it('passes the ambient tool-call signal to fetch, so a cancelled call stops its request', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    const client = makeClient(fetchImpl);
    const controller = new AbortController();

    await withCallSignal(controller.signal, () => client.listVehicles());

    expect(calls).toHaveLength(2);
    // The request signal also carries the per-request deadline, so it is a
    // combined signal rather than the caller's own — cancelling the call must
    // still abort it.
    for (const call of calls) expect(call.init.signal?.aborted).toBe(false);
    controller.abort();
    for (const call of calls) expect(call.init.signal?.aborted).toBe(true);
  });

  it('still bounds every request with a deadline outside a tool call', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    await makeClient(fetchImpl).listVehicles();
    expect(calls[1].init.signal).toBeInstanceOf(AbortSignal);
  });

  it('uses the global fetch when none is injected', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        ({
          status: 200,
          headers: new Headers({ sid: SID }),
          text: async () => JSON.stringify({ status: OK, payload: { vehicleSummary: [] } }),
        }) as unknown as Response,
    );
    try {
      const client = new KiaClient({
        username: 'driver@example.test',
        password: 'fake-password',
        rmtoken: RMTOKEN,
        deviceId: DEVICE_ID,
        sessionIO: memoryIO(),
      });
      await expect(client.listVehicles()).resolves.toEqual([]);
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('reads', () => {
  beforeEach(() => {
    process.env.KIA_USERNAME = 'driver@example.test';
    process.env.KIA_PASSWORD = 'fake-password';
  });

  afterEach(() => {
    delete process.env.KIA_USERNAME;
    delete process.env.KIA_PASSWORD;
  });

  it('requests cmm/gvi with the climate-bearing config flags and the vinkey header', async () => {
    const info = { vinKey: VIN_KEY, lastVehicleInfo: { vehicleStatusRpt: { vehicleStatus: { doorLock: true } } } };
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleInfoList: [info] } } }]);
    const client = makeClient(fetchImpl);

    await expect(client.getVehicleStatus(VIN_KEY)).resolves.toEqual(info);

    expect(calls[1].url).toBe('https://api.owners.kia.com/apigw/v1/cmm/gvi');
    expect(calls[1].init.headers.vinkey).toBe(VIN_KEY);
    const body = JSON.parse(calls[1].init.body!);
    // Climate is ABSENT unless these two flags are "1".
    expect(body.vehicleConfigReq.airTempRange).toBe('1');
    expect(body.vehicleConfigReq.seatHeatCoolOption).toBe('1');
    // The API itself misspells this key; correcting it silently drops the field.
    expect(body.vehicleInfoReq).toHaveProperty('drivingActivty');
    expect(body.vinKey).toEqual([VIN_KEY]);
  });

  it('can ask for the lighter payload without the climate block', () => {
    const body = buildVehicleStatusBody(VIN_KEY, { includeClimate: false }) as {
      vehicleConfigReq: Record<string, string>;
    };
    expect(body.vehicleConfigReq.airTempRange).toBe('0');
    expect(body.vehicleConfigReq.seatHeatCoolOption).toBe('0');
  });

  it('returns null when cmm/gvi reports no vehicle', async () => {
    const { fetchImpl } = stubFetch([AUTH_OK, { body: { status: OK, payload: {} } }]);
    await expect(makeClient(fetchImpl).getVehicleStatus(VIN_KEY)).resolves.toBeNull();
  });

  it('returns an empty vehicle list when the payload is missing', async () => {
    const { fetchImpl } = stubFetch([AUTH_OK, { body: { status: OK } }]);
    await expect(makeClient(fetchImpl).listVehicles()).resolves.toEqual([]);
  });

  it('forces a fresh read from the vehicle with rems/rvs', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: {} } }]);
    await makeClient(fetchImpl).forceVehicleRefresh(VIN_KEY);
    expect(calls[1].url).toBe('https://api.owners.kia.com/apigw/v1/rems/rvs');
    expect(JSON.parse(calls[1].init.body!)).toEqual({ requestType: 0 });
  });

  it('reads EV charge targets', async () => {
    const targets = [{ plugType: 0, targetSOClevel: 80 }];
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { targetSOClist: targets } } }]);
    await expect(makeClient(fetchImpl).getChargeTargets(VIN_KEY)).resolves.toEqual(targets);
    expect(calls[1].init.method).toBe('GET');
    expect(calls[1].url).toBe('https://api.owners.kia.com/apigw/v1/evc/gts');
  });

  it('returns an empty target list when the payload is missing', async () => {
    const { fetchImpl } = stubFetch([AUTH_OK, { body: { status: OK, payload: {} } }]);
    await expect(makeClient(fetchImpl).getChargeTargets(VIN_KEY)).resolves.toEqual([]);
  });

  it('rejects a body that is not a Kia envelope rather than treating it as expired', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { nope: true } }]);
    await expect(makeClient(fetchImpl).listVehicles()).rejects.toThrow(/unrecognized/i);
    // No session-expiry replay: an unrecognized body is not an expired session.
    expect(calls).toHaveLength(2);
  });

  it('throws on a non-zero statusCode even though HTTP was 200', async () => {
    const { fetchImpl } = stubFetch([
      AUTH_OK,
      {
        status: 200,
        body: { status: { statusCode: 1, errorType: 3, errorCode: 9200, errorMessage: 'Missing mandatory data in header' } },
      },
    ]);
    const err = await makeClient(fetchImpl)
      .listVehicles()
      .then(rejected, (e: unknown) => e as KiaApiError);
    expect(err).toBeInstanceOf(KiaApiError);
    expect(err.errorCode).toBe(9200);
  });
});

/**
 * Kia scopes `vinkey` to the CURRENT session: minting a new `sid` rotates every
 * vehicle key, and a key from a previous session fails with errorCode 1005,
 * "Invalid vehicle for current session".
 *
 * The original bug was a two-part trap. That message contains the word
 * "session", so `isSessionExpiredStatus`'s substring heuristic classified it as
 * a dead session and re-ran `prof/authUser` — which rotated the keys AGAIN. Each
 * attempt therefore invalidated the very key the caller had just fetched from
 * `ownr/gvl`, which is why a freshly-fetched key failed exactly like a stale one
 * and why the reported `vehicleKey` changed between two calls minutes apart.
 */
describe('rotated vinkey recovery', () => {
  const STALE_KEY = 'FAKE-VEHICLE-KEY-OLD';
  const FRESH_KEY = 'FAKE-VEHICLE-KEY-NEW';
  const VIN = 'FAKEVIN0000000001';

  const INVALID_VEHICLE = {
    body: {
      status: { statusCode: 1, errorType: 1, errorCode: 1005, errorMessage: 'Invalid vehicle for current session' },
    },
  };

  const vehicleList = (vehicleKey: string): StubResponse => ({
    body: { status: OK, payload: { vehicleSummary: [{ vehicleKey, vin: VIN, nickName: 'Fake Car' }] } },
  });

  const statusOk = (vinKey: string): StubResponse => ({
    body: {
      status: OK,
      payload: { vehicleInfoList: [{ vinKey, lastVehicleInfo: { vehicleStatusRpt: { vehicleStatus: { doorLock: true } } } }] },
    },
  });

  const paths = (calls: Recorded[]): string[] => calls.map((c) => c.url.split('/v1/')[1]);

  it('re-resolves the key against a fresh ownr/gvl and replays, without re-authenticating', async () => {
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      vehicleList(STALE_KEY), // caller learns STALE_KEY (and its VIN)
      INVALID_VEHICLE, // …then Kia rotates it out from under them
      vehicleList(FRESH_KEY), // re-list under the SAME sid
      statusOk(FRESH_KEY), // replay succeeds
    ]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();
    await expect(client.getVehicleStatus(STALE_KEY)).resolves.toMatchObject({ vinKey: FRESH_KEY });

    // Critically: exactly ONE prof/authUser. Re-authenticating would rotate the
    // keys again and make this unrecoverable.
    expect(paths(calls)).toEqual(['prof/authUser', 'ownr/gvl', 'cmm/gvi', 'ownr/gvl', 'cmm/gvi']);
    expect(calls.filter((c) => c.url.endsWith('prof/authUser'))).toHaveLength(1);
  });

  it('rewrites the vinkey in the cmm/gvi BODY as well as the header on replay', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, vehicleList(STALE_KEY), INVALID_VEHICLE, vehicleList(FRESH_KEY), statusOk(FRESH_KEY)]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();
    await client.getVehicleStatus(STALE_KEY);

    const replay = calls[4];
    expect(replay.init.headers.vinkey).toBe(FRESH_KEY);
    // cmm/gvi is the one endpoint that also carries the key in the body — a
    // replay that rewrote only the header would still ask for the dead vehicle.
    expect(JSON.parse(replay.init.body!).vinKey).toEqual([FRESH_KEY]);
  });

  it('recovers a command endpoint too (the key is only in the header there)', async () => {
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      vehicleList(STALE_KEY),
      INVALID_VEHICLE,
      vehicleList(FRESH_KEY),
      { headers: { xid: 'FAKE-XID' }, body: { status: OK } },
    ]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();
    await expect(client.lockDoors(STALE_KEY)).resolves.toMatchObject({ xid: 'FAKE-XID' });
    expect(calls[4].init.headers.vinkey).toBe(FRESH_KEY);
  });

  it('reuses the remap for later calls instead of re-listing every time', async () => {
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      vehicleList(STALE_KEY),
      INVALID_VEHICLE,
      vehicleList(FRESH_KEY),
      statusOk(FRESH_KEY),
      statusOk(FRESH_KEY), // second read goes straight out with the fresh key
    ]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();
    await client.getVehicleStatus(STALE_KEY);
    await client.getVehicleStatus(STALE_KEY);

    expect(paths(calls)).toEqual(['prof/authUser', 'ownr/gvl', 'cmm/gvi', 'ownr/gvl', 'cmm/gvi', 'cmm/gvi']);
    expect(calls[5].init.headers.vinkey).toBe(FRESH_KEY);
    // The header is only half of it: cmm/gvi repeats the key in its body, and a
    // remapped header over a body still naming the dead vehicle is the same
    // mismatch the replay exists to avoid. `kia_start_climate` makes several of
    // these calls per invocation (baseline read, then confirmation polling), so
    // this is the common case, not an edge one.
    expect(JSON.parse(calls[5].init.body!).vinKey).toEqual([FRESH_KEY]);
  });

  it('keeps header and body agreeing on every endpoint that carries the key in both', async () => {
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      vehicleList(STALE_KEY),
      INVALID_VEHICLE,
      vehicleList(FRESH_KEY),
      statusOk(FRESH_KEY),
      statusOk(FRESH_KEY),
      statusOk(FRESH_KEY),
    ]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();
    await client.getVehicleStatus(STALE_KEY);
    await client.getVehicleStatus(STALE_KEY, { includeClimate: false });
    await client.getVehicleStatus(STALE_KEY);

    for (const call of calls.filter((c) => c.url.endsWith('cmm/gvi'))) {
      expect(JSON.parse(call.init.body!).vinKey).toEqual([call.init.headers.vinkey]);
    }
  });

  it('falls back to the sole enrolled vehicle when the stale key was never seen in a list', async () => {
    // No prior listVehicles() — nothing maps the caller's key to a VIN, but with
    // exactly one enrolled car there is no ambiguity about what they meant.
    const { fetchImpl, calls } = stubFetch([AUTH_OK, INVALID_VEHICLE, vehicleList(FRESH_KEY), statusOk(FRESH_KEY)]);

    await expect(makeClient(fetchImpl).getVehicleStatus(STALE_KEY)).resolves.toMatchObject({ vinKey: FRESH_KEY });
    expect(calls[3].init.headers.vinkey).toBe(FRESH_KEY);
  });

  it('surfaces the error instead of looping when the key is genuinely unknown', async () => {
    const OTHER_VIN = 'FAKEVIN0000000002';
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      INVALID_VEHICLE,
      // Two cars, neither matching the caller's key — no safe remap exists.
      {
        body: {
          status: OK,
          payload: {
            vehicleSummary: [
              { vehicleKey: FRESH_KEY, vin: VIN },
              { vehicleKey: 'FAKE-VEHICLE-KEY-OTHER', vin: OTHER_VIN },
            ],
          },
        },
      },
    ]);

    await expect(makeClient(fetchImpl).getVehicleStatus(STALE_KEY)).rejects.toThrow(/Invalid vehicle for current session/);
    // One attempt, one re-list, then stop. No replay, and no re-auth.
    expect(paths(calls)).toEqual(['prof/authUser', 'cmm/gvi', 'ownr/gvl']);
  });

  it('does not replay when the rejected key is still the current one', async () => {
    // 1005 for a key `ownr/gvl` still lists is not a rotation — it means
    // something else, and replaying the identical request would just fail again.
    const { fetchImpl, calls } = stubFetch([AUTH_OK, INVALID_VEHICLE, vehicleList(STALE_KEY)]);

    await expect(makeClient(fetchImpl).getVehicleStatus(STALE_KEY)).rejects.toThrow(/Invalid vehicle for current session/);
    expect(paths(calls)).toEqual(['prof/authUser', 'cmm/gvi', 'ownr/gvl']);
  });

  it('ignores a list entry with no vin, which cannot anchor a remap', async () => {
    const { fetchImpl } = stubFetch([
      AUTH_OK,
      // Kia omitted the vin here, so there is nothing stable to match on later.
      { body: { status: OK, payload: { vehicleSummary: [{ vehicleKey: STALE_KEY }, { vehicleKey: 'FAKE-KEY-2', vin: VIN }] } } },
      INVALID_VEHICLE,
      // Two cars back, and the rejected key's vin was never learned — no
      // unambiguous remap, so Kia's error stands.
      {
        body: {
          status: OK,
          payload: {
            vehicleSummary: [
              { vehicleKey: FRESH_KEY, vin: 'FAKEVIN0000000009' },
              { vehicleKey: 'FAKE-KEY-3', vin: VIN },
            ],
          },
        },
      },
    ]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();
    await expect(client.getVehicleStatus(STALE_KEY)).rejects.toThrow(/Invalid vehicle for current session/);
  });

  it('does not replay twice when the fresh key also fails', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, vehicleList(STALE_KEY), INVALID_VEHICLE, vehicleList(FRESH_KEY), INVALID_VEHICLE]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();
    await expect(client.getVehicleStatus(STALE_KEY)).rejects.toThrow(/Invalid vehicle for current session/);
    expect(paths(calls)).toEqual(['prof/authUser', 'ownr/gvl', 'cmm/gvi', 'ownr/gvl', 'cmm/gvi']);
  });

  it('drops the remap when the sid rotates, since the keys rotate with it', async () => {
    const NEWER_KEY = 'FAKE-VEHICLE-KEY-NEWER';
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      vehicleList(STALE_KEY),
      INVALID_VEHICLE,
      vehicleList(FRESH_KEY),
      statusOk(FRESH_KEY),
      // A genuine session expiry re-mints the sid — every key rotates again, so
      // the cached STALE_KEY -> FRESH_KEY remap is now worthless.
      { body: { status: { statusCode: 1, errorCode: 5001, errorMessage: 'Session Key is either invalid or expired' } } },
      { headers: { sid: 'fake-sid-2' }, body: { status: OK } },
      INVALID_VEHICLE,
      vehicleList(NEWER_KEY),
      statusOk(NEWER_KEY),
    ]);
    const client = makeClient(fetchImpl);

    await client.listVehicles();
    await client.getVehicleStatus(STALE_KEY);
    await expect(client.getVehicleStatus(STALE_KEY)).resolves.toMatchObject({ vinKey: NEWER_KEY });

    expect(calls[9].init.headers.vinkey).toBe(NEWER_KEY);
    expect(calls[9].init.headers.sid).toBe('fake-sid-2');
  });
});

describe('commands', () => {
  beforeEach(() => {
    process.env.KIA_USERNAME = 'driver@example.test';
    process.env.KIA_PASSWORD = 'fake-password';
  });

  afterEach(() => {
    delete process.env.KIA_USERNAME;
    delete process.env.KIA_PASSWORD;
  });

  it('locks the doors and returns the Xid response header, never polling cmm/gts', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { headers: { Xid: 'fake-action-xid' }, body: { status: OK } }]);

    const result = await makeClient(fetchImpl).lockDoors(VIN_KEY);

    expect(result.xid).toBe('fake-action-xid');
    expect(result.raw.status.statusCode).toBe(0);
    expect(result.verified).toBe(true);
    expect(calls[1].init.method).toBe('GET');
    expect(calls[1].url).toBe('https://api.owners.kia.com/apigw/v1/rems/door/lock');
    expect(calls[1].init.headers.vinkey).toBe(VIN_KEY);
    // cmm/gts is NOT a per-action poll — a client that waits on it waits forever.
    expect(calls.some((c) => c.url.includes('cmm/gts'))).toBe(false);
  });

  it('reports a null xid when the header is absent', async () => {
    const { fetchImpl } = stubFetch([AUTH_OK, { body: { status: OK } }]);
    await expect(makeClient(fetchImpl).unlockDoors(VIN_KEY)).resolves.toMatchObject({
      xid: null,
      path: 'rems/door/unlock',
    });
  });

  it('starts climate with the verified body shape', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK } }]);

    await makeClient(fetchImpl).startClimate(VIN_KEY, { airTempF: 72, defrost: true, durationMinutes: 10 });

    expect(calls[1].init.method).toBe('POST');
    expect(calls[1].url).toBe('https://api.owners.kia.com/apigw/v1/rems/start');
    expect(JSON.parse(calls[1].init.body!)).toEqual({
      remoteClimate: {
        airTemp: { unit: 1, value: '72' },
        airCtrl: true,
        defrost: true,
        heatingAccessory: { rearWindow: 0, sideMirror: 0, steeringWheel: 0, steeringWheelStep: 0 },
        ignitionOnDuration: { unit: 4, value: 10 },
      },
    });
  });

  it('defaults the climate body to the live-verified values', () => {
    expect(buildStartClimateBody()).toEqual({
      remoteClimate: {
        airTemp: { unit: 1, value: '70' },
        airCtrl: true,
        defrost: false,
        heatingAccessory: { rearWindow: 0, sideMirror: 0, steeringWheel: 0, steeringWheelStep: 0 },
        ignitionOnDuration: { unit: 4, value: 5 },
      },
    });
  });

  it('stops climate with a GET', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK } }]);
    await makeClient(fetchImpl).stopClimate(VIN_KEY);
    expect(calls[1].init.method).toBe('GET');
    expect(calls[1].url).toBe('https://api.owners.kia.com/apigw/v1/rems/stop');
  });

  it('flags the EV charge commands as verified', async () => {
    const { fetchImpl, calls } = stubFetch([
      AUTH_OK,
      { body: { status: OK } },
      { body: { status: OK } },
      { body: { status: OK } },
    ]);
    const client = makeClient(fetchImpl);

    expect((await client.startCharge(VIN_KEY, 80)).verified).toBe(true);
    expect((await client.cancelCharge(VIN_KEY)).verified).toBe(true);
    expect((await client.setChargeTargets(VIN_KEY, [{ plugType: 1, targetSOClevel: 90 }])).verified).toBe(true);

    expect(JSON.parse(calls[1].init.body!)).toEqual({ chargeRatio: 80 });
    expect(calls[2].init.method).toBe('GET');
    expect(JSON.parse(calls[3].init.body!)).toEqual({ targetSOClist: [{ plugType: 1, targetSOClevel: 90 }] });
  });

  it('defaults the charge ratio to 100', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK } }]);
    await makeClient(fetchImpl).startCharge(VIN_KEY);
    expect(JSON.parse(calls[1].init.body!)).toEqual({ chargeRatio: 100 });
  });
});

describe('diffIgnoringSyncDate', () => {
  it('ignores syncDate at any depth (it advances on EVERY read)', () => {
    const before = { syncDate: { utc: 1 }, vehicleStatus: { syncDate: 111, doorLock: true } };
    const after = { syncDate: { utc: 2 }, vehicleStatus: { syncDate: 222, doorLock: true } };
    expect(diffIgnoringSyncDate(before, after)).toEqual([]);
  });

  it('reports the real change with a dotted path', () => {
    const before = { vehicleStatus: { doorLock: true, climate: { airCtrl: false }, syncDate: 1 } };
    const after = { vehicleStatus: { doorLock: false, climate: { airCtrl: true }, syncDate: 2 } };
    expect(diffIgnoringSyncDate(before, after).sort()).toEqual(['vehicleStatus.climate.airCtrl', 'vehicleStatus.doorLock']);
  });

  it('reports appearing and disappearing keys', () => {
    expect(diffIgnoringSyncDate({ a: 1 }, { a: 1, b: 2 })).toEqual(['b']);
    expect(diffIgnoringSyncDate({ a: 1, b: 2 }, { a: 1 })).toEqual(['b']);
  });

  it('handles arrays element-wise and by length', () => {
    expect(diffIgnoringSyncDate({ a: [1, 2] }, { a: [1, 3] })).toEqual(['a[1]']);
    expect(diffIgnoringSyncDate({ a: [1] }, { a: [1, 2] })).toEqual(['a']);
    expect(diffIgnoringSyncDate({ a: [{ syncDate: 1, v: 2 }] }, { a: [{ syncDate: 9, v: 2 }] })).toEqual([]);
  });

  it('labels a changed scalar root', () => {
    expect(diffIgnoringSyncDate(1, 2)).toEqual(['(root)']);
    expect(diffIgnoringSyncDate(null, { a: 1 })).toEqual(['(root)']);
    expect(diffIgnoringSyncDate(null, null)).toEqual([]);
  });
});

describe('extractVehicleStatus', () => {
  it('digs the nested vehicleStatus out of a cmm/gvi record', () => {
    const status = { doorLock: true, climate: { airCtrl: false } };
    expect(extractVehicleStatus({ vinKey: VIN_KEY, lastVehicleInfo: { vehicleStatusRpt: { vehicleStatus: status } } })).toEqual(
      status,
    );
  });

  it('returns null for a missing or partial record', () => {
    expect(extractVehicleStatus(null)).toBeNull();
    expect(extractVehicleStatus({ vinKey: VIN_KEY })).toBeNull();
    expect(extractVehicleStatus({ vinKey: VIN_KEY, lastVehicleInfo: {} })).toBeNull();
  });
});

describe('verifyCommand (over mcp-utils verifyAfterWrite)', () => {
  const client = new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO() });

  // verifyAfterWrite owns the sleep and the clock now, so these drive it with
  // fake timers rather than injected sleep/now.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Run a verification to completion under fake timers. */
  async function run<T>(pending: Promise<T>, advanceMs = 600_000): Promise<T> {
    await vi.advanceTimersByTimeAsync(advanceMs);
    return pending;
  }

  it('re-reads until the predicate holds and reports the changed fields', async () => {
    const baseline = { doorLock: false, syncDate: 1 };
    const snapshots = [
      { doorLock: false, syncDate: 2 },
      { doorLock: true, syncDate: 3 },
    ];
    let index = 0;

    const result = await run(
      client.verifyCommand(
        async () => snapshots[index++],
        (snapshot) => snapshot.doorLock === true,
        { baseline, timeoutMs: 30_000, intervalMs: 5_000 },
      ),
    );

    expect(result.verified).toBe(true);
    expect(result.attempts).toBe(2);
    expect(result.changedFields).toEqual(['doorLock']);
    expect(result.snapshot).toEqual({ doorLock: true, syncDate: 3 });
    expect(result.elapsedMs).toBe(5_000);
  });

  it('EXCLUDES syncDate from change detection (including it makes every command look successful)', async () => {
    const baseline = { doorLock: false, syncDate: '2026-07-27T19:00:00Z' };
    const after = { doorLock: false, syncDate: '2026-07-27T19:05:00Z' };

    const result = await run(client.verifyCommand(async () => after, () => false, { baseline, timeoutMs: 0 }));

    expect(result.verified).toBe(false);
    expect(result.changedFields).toEqual([]);
  });

  it('checks exactly once with a zero budget (waitSeconds: 0)', async () => {
    const read = vi.fn().mockResolvedValue({ doorLock: false });
    const result = await run(client.verifyCommand(read, () => false, { timeoutMs: 0 }));
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.snapshot).toEqual({ doorLock: false });
    expect(result.cancelled).toBe(false);
  });

  it('gives up after the timeout instead of polling forever', async () => {
    const read = vi.fn().mockResolvedValue({ doorLock: false });

    const result = await run(
      client.verifyCommand(read, () => false, { timeoutMs: 12_000, intervalMs: 5_000 }),
    );

    expect(result.verified).toBe(false);
    expect(result.attempts).toBe(3);
    expect(result.elapsedMs).toBe(10_000);
    expect(result.cancelled).toBe(false);
  });

  it('verifies on the very first read without waiting', async () => {
    const result = await run(
      client.verifyCommand(async () => ({ doorLock: true }), (s) => s.doorLock),
      0,
    );
    expect(result.verified).toBe(true);
    expect(result.attempts).toBe(1);
    expect(result.elapsedMs).toBe(0);
  });

  it('stops polling as soon as the caller cancels, instead of hitting Kia for minutes', async () => {
    const controller = new AbortController();
    const read = vi.fn().mockResolvedValue({ doorLock: false });
    setTimeout(() => controller.abort(new Error('cancelled by client')), 7_500);

    const result = await run(
      client.verifyCommand(read, () => false, {
        timeoutMs: 300_000,
        intervalMs: 5_000,
        signal: controller.signal,
      }),
    );

    expect(result.verified).toBe(false);
    expect(result.cancelled).toBe(true);
    // The read at 0 and the one at 5s; the abort during the second wait ends
    // the loop without another read.
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.elapsedMs).toBe(7_500);
  });

  it('does not poll at all when the caller has already gone', async () => {
    const controller = new AbortController();
    controller.abort();
    const read = vi.fn().mockResolvedValue({ doorLock: false });

    const result = await run(client.verifyCommand(read, () => false, { signal: controller.signal }));

    expect(result.cancelled).toBe(true);
    expect(result.verified).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(result.snapshot).toBeUndefined();
  });

  it('honours the ambient tool-call signal by default, cutting the wait short', async () => {
    const controller = new AbortController();
    const read = vi.fn().mockResolvedValue({ doorLock: false });
    setTimeout(() => controller.abort(), 20);

    const result = await withCallSignal(controller.signal, () =>
      run(client.verifyCommand(read, () => false, { timeoutMs: 60_000, intervalMs: 30_000 })),
    );

    expect(result.cancelled).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.elapsedMs).toBe(20);
  });

  it('propagates a failed re-read, as before', async () => {
    const read = vi.fn().mockRejectedValue(new Error('Kia 503'));
    // Attach the rejection handler BEFORE advancing the fake clock, so the
    // rejection is never momentarily unhandled.
    const settled = expect(client.verifyCommand(read, () => false)).rejects.toThrow('Kia 503');
    await vi.advanceTimersByTimeAsync(0);
    await settled;
  });

  it('reports progress while polling, when the caller asked for it', async () => {
    const notify = vi.fn();
    const request = { _meta: { progressToken: 'tok-1' }, notify };
    const snapshots = [{ doorLock: false }, { doorLock: false }, { doorLock: true }];
    let index = 0;

    await withCallSignal(
      new AbortController().signal,
      () =>
        run(
          client.verifyCommand(async () => snapshots[index++], (s) => s.doorLock, {
            timeoutMs: 30_000,
            intervalMs: 5_000,
          }),
        ),
      request,
    );

    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls[0][0]).toMatchObject({
      method: 'notifications/progress',
      params: {
        progressToken: 'tok-1',
        progress: 5_000,
        total: 30_000,
        message: 'Waiting for the vehicle to confirm (read 2)',
      },
    });
  });

  it('keeps verifying when a progress notification fails to send', async () => {
    const request = { _meta: { progressToken: 'tok-1' }, notify: vi.fn().mockRejectedValue(new Error('closed')) };
    const snapshots = [{ doorLock: false }, { doorLock: true }];
    let index = 0;

    const result = await withCallSignal(
      new AbortController().signal,
      () =>
        run(
          client.verifyCommand(async () => snapshots[index++], (s) => s.doorLock, {
            intervalMs: 1,
            timeoutMs: 5_000,
          }),
        ),
      request,
    );

    expect(result.verified).toBe(true);
  });

  it('diffs against the first read when no baseline is supplied', async () => {
    const snapshots = [{ ign3: false }, { ign3: true }];
    let index = 0;
    const result = await run(
      client.verifyCommand(async () => snapshots[index++], (s) => s.ign3, {
        intervalMs: 1,
        timeoutMs: 5_000,
      }),
    );
    expect(result.changedFields).toEqual(['ign3']);
  });
});

describe('MFA bootstrap through the client', () => {
  beforeEach(() => {
    process.env.KIA_USERNAME = 'driver@example.test';
    process.env.KIA_PASSWORD = 'fake-password';
  });

  afterEach(() => {
    delete process.env.KIA_USERNAME;
    delete process.env.KIA_PASSWORD;
  });

  it('runs the three steps and persists the rmtoken without ever returning it', async () => {
    const io = memoryIO();
    const { fetchImpl, calls } = stubFetch([
      { headers: { xid: 'fake-xid' }, body: { status: OK, payload: { otpKey: 'fake-otp-key', nextAction: 'MFA_REQUIRED' } } },
      { body: { status: OK, payload: { message: 'OTP sent successfully' } } },
      { headers: { sid: SID, rmtoken: 'fake-rmtoken-new' }, body: { status: OK } },
    ]);
    const client = makeClient(fetchImpl, { rmtoken: undefined, sessionIO: io });

    const started = await client.beginLogin();
    expect(started.otpKey).toBe('fake-otp-key');
    expect(started.xid).toBe('fake-xid');

    await client.sendLoginOtp({ otpKey: started.otpKey, xid: started.xid, notifyType: 'SMS' });

    const completed = await client.completeLogin({ otpKey: started.otpKey, xid: started.xid, otp: '000000' });

    expect(completed).toEqual({ accountId: 'driver@example.test', deviceId: DEVICE_ID, persisted: true });
    expect(JSON.stringify(completed)).not.toContain('fake-rmtoken-new');
    expect(io.saved).toHaveLength(1);
    expect(io.saved[0]).toMatchObject({ accountId: 'driver@example.test', rmtoken: 'fake-rmtoken-new', deviceId: DEVICE_ID });
    expect(calls.map((c) => c.url.split('/v1/')[1])).toEqual(['prof/authUser', 'cmm/sendOTP', 'cmm/verifyOTP']);
  });

  it('mints the next sid from the freshly bootstrapped rmtoken', async () => {
    const { fetchImpl, calls } = stubFetch([
      { headers: { sid: SID, rmtoken: 'fake-rmtoken-new' }, body: { status: OK } },
      AUTH_OK,
      { body: { status: OK, payload: { vehicleSummary: [] } } },
    ]);
    const client = makeClient(fetchImpl, { rmtoken: undefined });

    await client.completeLogin({ otpKey: 'fake-otp-key', xid: 'fake-xid', otp: '000000' });
    await client.listVehicles();

    expect(calls[1].init.headers.rmtoken).toBe('fake-rmtoken-new');
  });

  it('reports whether a stored session exists and can forget it', async () => {
    const io = memoryIO({
      accountId: 'driver@example.test',
      rmtoken: RMTOKEN,
      deviceId: DEVICE_ID,
      updatedAt: '2026-07-27T19:00:00.000Z',
    });
    const { fetchImpl } = stubFetch([]);
    const client = makeClient(fetchImpl, { rmtoken: undefined, sessionIO: io });

    expect(client.hasSession()).toBe(true);
    client.forgetSession();
    expect(client.hasSession()).toBe(false);
  });

  it('re-reads KIA_RMTOKEN after forgetting, since the env var is host config not stored state', async () => {
    process.env.KIA_RMTOKEN = 'fake-rmtoken-from-env';
    const io = memoryIO({
      accountId: 'driver@example.test',
      rmtoken: RMTOKEN,
      deviceId: DEVICE_ID,
      updatedAt: '2026-07-27T19:00:00.000Z',
    });
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    const client = makeClient(fetchImpl, { rmtoken: undefined, sessionIO: io });

    client.forgetSession();

    // The stored record is gone, but the host still supplies a token: the
    // next call must see it rather than demand a fresh MFA bootstrap.
    expect(io.load('driver@example.test')).toBeNull();
    expect(client.hasSession()).toBe(true);
    await client.listVehicles();
    expect(calls[0].init.headers.rmtoken).toBe('fake-rmtoken-from-env');
  });

  it('re-reads an injected rmtoken after forgetting', async () => {
    const io = memoryIO({
      accountId: 'driver@example.test',
      rmtoken: 'fake-rmtoken-on-disk',
      deviceId: DEVICE_ID,
      updatedAt: '2026-07-27T19:00:00.000Z',
    });
    const { fetchImpl, calls } = stubFetch([AUTH_OK, { body: { status: OK, payload: { vehicleSummary: [] } } }]);
    const client = makeClient(fetchImpl, { sessionIO: io });

    client.forgetSession();
    expect(client.hasSession()).toBe(true);
    await client.listVehicles();
    expect(calls[0].init.headers.rmtoken).toBe(RMTOKEN);
  });

  it('reports no session for an unconfigured client instead of throwing', () => {
    delete process.env.KIA_USERNAME;
    delete process.env.KIA_PASSWORD;
    const client = new KiaClient({ deviceId: DEVICE_ID, sessionIO: memoryIO() });
    expect(client.hasSession()).toBe(false);
    expect(() => client.forgetSession()).not.toThrow();
    expect(client.describeConfig()).toEqual({
      accountId: null,
      deviceId: DEVICE_ID,
      configured: false,
      hasSession: false,
    });
  });

  it('exposes the resolved device id for diagnostics', () => {
    expect(makeClient(stubFetch([]).fetchImpl).describeConfig()).toEqual({
      accountId: 'driver@example.test',
      deviceId: DEVICE_ID,
      configured: true,
      hasSession: true,
    });
  });

  it('falls back to the resolved (env / persisted) device id when none is injected', () => {
    process.env.KIA_DEVICE_ID = 'ENV-DEVICE-ID';
    try {
      const client = new KiaClient({ username: 'driver@example.test', password: 'fake', sessionIO: memoryIO() });
      expect(client.describeConfig().deviceId).toBe('ENV-DEVICE-ID');
    } finally {
      delete process.env.KIA_DEVICE_ID;
    }
  });
});

describe('stored session device binding', () => {
  const VEHICLES_OK: StubResponse = { body: { status: OK, payload: { vehicleSummary: [] } } };
  const stored = (deviceId?: string): KiaStoredSession =>
    ({
      accountId: 'driver@example.test',
      rmtoken: 'stored-rmtoken',
      ...(deviceId === undefined ? {} : { deviceId }),
      updatedAt: '2026-01-01T00:00:00.000Z',
    }) as KiaStoredSession;
  const storeClient = (fetchImpl: FetchLike, record: KiaStoredSession, deviceId?: string): KiaClient =>
    new KiaClient({
      username: 'driver@example.test',
      password: 'fake-password',
      ...(deviceId === undefined ? {} : { deviceId }),
      sessionIO: memoryIO(record),
      fetchImpl,
    });

  beforeEach(() => {
    // Host-supplied tokens bypass the store entirely; keep them out of these cases.
    delete process.env.KIA_RMTOKEN;
  });

  afterEach(() => {
    delete process.env.KIA_DEVICE_ID;
  });

  it('uses a stored token minted against the same device id', async () => {
    const { fetchImpl, calls } = stubFetch([AUTH_OK, VEHICLES_OK]);
    await storeClient(fetchImpl, stored(DEVICE_ID), DEVICE_ID).listVehicles();
    expect(calls[0].init.headers.deviceid).toBe(DEVICE_ID);
  });

  it('refuses, without contacting Kia, a stored token minted for a different explicit device id', async () => {
    const { fetchImpl, calls } = stubFetch([]);
    const client = storeClient(fetchImpl, stored('OTHER-DEVICE-ID'), DEVICE_ID);
    expect(client.hasSession()).toBe(false);
    const err = await client.listVehicles().then(rejected, (e: unknown) => e as Error);
    expect(err.message).toMatch(/different device/i);
    expect(err.message).toContain('KIA_DEVICE_ID');
    expect(err.message).not.toContain('OTHER-DEVICE-ID');
    expect(calls).toHaveLength(0);
  });

  it('treats a mismatched KIA_DEVICE_ID the same way', async () => {
    process.env.KIA_DEVICE_ID = 'ENV-DEVICE-ID';
    const { fetchImpl, calls } = stubFetch([]);
    const client = storeClient(fetchImpl, stored('OTHER-DEVICE-ID'));
    await expect(client.listVehicles()).rejects.toThrow(/different device/i);
    expect(calls).toHaveLength(0);
  });

  it('adopts the stored device id when none is configured (e.g. the device-id file was lost)', async () => {
    const realHome = process.env.HOME;
    const tmpHome = mkdtempSync(join(tmpdir(), 'kiaaccess-home-'));
    process.env.HOME = tmpHome;
    try {
      const { fetchImpl, calls } = stubFetch([AUTH_OK, VEHICLES_OK]);
      const client = storeClient(fetchImpl, stored('STORED-DEVICE-ID'));
      await client.listVehicles();
      for (const call of calls) expect(call.init.headers.deviceid).toBe('STORED-DEVICE-ID');
      expect(client.describeConfig().deviceId).toBe('STORED-DEVICE-ID');
    } finally {
      if (realHome === undefined) delete process.env.HOME;
      else process.env.HOME = realHome;
      rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('accepts a legacy record that predates the deviceId field', async () => {
    const { fetchImpl } = stubFetch([AUTH_OK, VEHICLES_OK]);
    await expect(storeClient(fetchImpl, stored(), DEVICE_ID).listVehicles()).resolves.toBeDefined();
  });
});
