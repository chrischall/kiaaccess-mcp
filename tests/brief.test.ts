/**
 * `kia_vehicle_status` with `view: "brief"`: what is locked, open or on, one
 * line per thing, for every car on the account.
 *
 * Unlike tests/vehicles.test.ts this runs the REAL `KiaClient` over a fake
 * transport, because what matters most here is which requests leave: never a
 * sign-in, never a passcode, never a wake-up of the car. Every fixture is an
 * obvious fake.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestHarness, parseToolResult, type TestHarness } from '@chrischall/mcp-utils/test';
import type { McpServer } from '@modelcontextprotocol/server';
import { KiaClient, type KiaClientOptions } from '../src/client.js';
import { ENDPOINTS, type FetchLike } from '../src/protocol.js';
import { registerVehiclesTools } from '../src/tools/vehicles.js';

const NOW = Date.UTC(2026, 6, 27, 19, 0, 0);
const MINUTE = 60_000;
const VIN = 'FAKEVIN0000ABC123';

/** Kia's `{ utc: "YYYYMMDDhhmmss" }`, `minutes` before {@link NOW}. */
const stamp = (minutes: number) => ({
  utc: new Date(NOW - minutes * MINUTE).toISOString().replace(/\D/g, '').slice(0, 14),
  offset: -4,
});

const CLOSED = { frontLeft: 0, frontRight: 0, backLeft: 0, backRight: 0, trunk: 0, hood: 0 };

interface FakeReport {
  reportDate?: unknown;
  vehicleStatus?: Record<string, unknown> | null;
}

/** A report `minutes` old on every clock it carries. */
function report(minutes: number, status: Record<string, unknown> = {}): FakeReport {
  return {
    reportDate: stamp(minutes),
    vehicleStatus: {
      doorLock: true,
      doorStatus: CLOSED,
      climate: { airCtrl: false },
      evStatus: { batteryCharge: false, batteryStatus: 78 },
      dateTime: stamp(minutes),
      syncDate: stamp(minutes),
      ...status,
    },
  };
}

type FakeCar = Record<string, unknown> & { vehicleKey: string };
const car = (n: number, over: Record<string, unknown> = {}): FakeCar => ({
  vehicleKey: `FAKEKEY${n}`,
  vin: VIN,
  nickName: 'Fake EV9',
  modelYear: '2024',
  modelName: 'EV9',
  fuelType: 4,
  ...over,
});

/** A fake Kia that answers by path and records what was asked. */
class FakeKia {
  cars: FakeCar[] = [car(1)];
  reports: Record<string, FakeReport | 'fail' | 'none'> = {};
  /** Non-zero status to answer on these paths. */
  failures: Record<string, { statusCode: number; errorCode?: number; errorMessage: string }> = {};
  paths: string[] = [];
  onPath: (path: string) => void = () => {};

  fetch: FetchLike = async (url, init) => {
    const path = Object.values(ENDPOINTS).find((p) => url.endsWith(p)) ?? url;
    this.paths.push(path);
    this.onPath(path);
    const failure = this.failures[path];
    if (failure) return this.answer({ status: failure });
    let payload: unknown;
    if (path === ENDPOINTS.vehicleList) payload = { vehicleSummary: this.cars };
    if (path === ENDPOINTS.vehicleStatus) {
      const key = init.headers.vinkey;
      const r = this.reports[key] ?? report(5);
      if (r === 'fail') return this.answer({ status: { statusCode: 1, errorCode: 9999, errorMessage: 'busy' } });
      payload = {
        vehicleInfoList:
          r === 'none'
            ? []
            : [{ vinKey: key, lastVehicleInfo: { vehicleStatusRpt: r, location: { coord: { lat: 12.34, lon: -56.78 } } } }],
      };
    }
    return this.answer({ status: { statusCode: 0 }, payload }, path === ENDPOINTS.authUser ? { sid: 'fake-sid' } : {});
  };

  private answer(body: unknown, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), { headers });
  }
}

/** Every request that would sign in, send a passcode or check one. */
const SIGN_IN_PATHS: string[] = [ENDPOINTS.authUser, ENDPOINTS.sendOtp, ENDPOINTS.verifyOtp];

let kia: FakeKia;
let harness: TestHarness;

async function start(opts: KiaClientOptions = {}): Promise<KiaClient> {
  const client = new KiaClient({
    username: 'driver@example.test',
    password: 'fake-password',
    rmtoken: 'fake-rmtoken',
    deviceId: 'FAKE-DEVICE',
    sessionIO: { load: () => null, save: () => {}, clear: () => {} },
    fetchImpl: kia.fetch,
    ...opts,
  });
  harness = await createTestHarness((server: McpServer) => registerVehiclesTools(server, client));
  return client;
}

/** A server whose Kia session is already live, with the request log cleared. */
async function signedIn(opts: KiaClientOptions = {}): Promise<KiaClient> {
  const client = await start(opts);
  await client.listVehicles();
  kia.paths = [];
  return client;
}

async function brief(args: Record<string, unknown> = {}): Promise<string[]> {
  const result = await harness.callTool('kia_vehicle_status', { view: 'brief', ...args });
  expect(result.isError).toBeFalsy();
  const body = parseToolResult<{ untrusted_content: boolean; note: string; data: string[] }>(result);
  expect(body.untrusted_content).toBe(true);
  expect(body.note).toMatch(/^Vehicle names are typed by the account's owner\./);
  for (const line of body.data) expect(line.length).toBeLessThanOrEqual(120);
  return body.data;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  kia = new FakeKia();
});

afterEach(async () => {
  vi.useRealTimers();
  await harness.close();
});

describe('what it reports', () => {
  it('answers doors, climate and charging for the car, with view as the only argument', async () => {
    await signedIn();
    expect(await brief()).toEqual([
      'Fake EV9 doors — no date — locked',
      'Fake EV9 climate — no date — off',
      'Fake EV9 charging — no date — off',
    ]);
  });

  it('answers unlocked, on, and each open door, the trunk and the hood', async () => {
    await signedIn();
    kia.reports.FAKEKEY1 = report(5, {
      doorLock: false,
      doorStatus: { frontLeft: 1, frontRight: true, backLeft: 1, backRight: 1, trunk: 1, hood: 1 },
      climate: { airCtrl: true },
      evStatus: { batteryCharge: true },
    });
    expect(await brief()).toEqual([
      'Fake EV9 doors — no date — unlocked',
      'Fake EV9 front left door — no date — open',
      'Fake EV9 front right door — no date — open',
      'Fake EV9 back left door — no date — open',
      'Fake EV9 back right door — no date — open',
      'Fake EV9 trunk — no date — open',
      'Fake EV9 hood — no date — open',
      'Fake EV9 climate — no date — on',
      'Fake EV9 charging — no date — on',
    ]);
  });

  it('answers for every car, and for one when vehicle_key names it', async () => {
    kia.cars = [car(1), car(2, { nickName: 'Fake Soul', fuelType: 1 })];
    kia.reports.FAKEKEY2 = report(5, { evStatus: undefined });
    await signedIn();
    expect(await brief()).toEqual([
      'Fake EV9 doors — no date — locked',
      'Fake EV9 climate — no date — off',
      'Fake EV9 charging — no date — off',
      // Not an EV and no battery block: it cannot charge, so it says nothing.
      'Fake Soul doors — no date — locked',
      'Fake Soul climate — no date — off',
    ]);
    expect(await brief({ vehicle_key: 'FAKEKEY2' })).toEqual([
      'Fake Soul doors — no date — locked',
      'Fake Soul climate — no date — off',
    ]);
    expect(await brief({ vehicle_key: 'FAKEKEY9' })).toEqual([
      '-- error: no car on the account has that vehicle_key now; get it from kia_list_vehicles',
    ]);
  });

  it('answers charging for a plug-in that is not marked as an EV', async () => {
    kia.cars = [car(1, { fuelType: 3 })];
    await signedIn();
    expect(await brief()).toContain('Fake EV9 charging — no date — off');
  });

  it('says none for an account with no cars', async () => {
    kia.cars = [];
    await signedIn();
    expect(await brief()).toEqual(['-- none']);
  });
});

describe('what could not be read', () => {
  it('says so, and never reports it as off, locked or closed', async () => {
    await signedIn();
    kia.reports.FAKEKEY1 = report(5, {
      doorLock: undefined,
      doorStatus: undefined,
      climate: undefined,
      evStatus: undefined,
    });
    expect(await brief()).toEqual([
      '-- error: the door locks of Fake EV9 could not be read',
      '-- error: could not read whether a door, the trunk or the hood is open: Fake EV9',
      '-- error: the climate of Fake EV9 could not be read',
      '-- error: the charging of Fake EV9 could not be read',
    ]);
  });

  it('still says what failed when the car has a long name', async () => {
    kia.cars = [car(1, { nickName: 'N'.repeat(80) }), car(2, { nickName: 'N'.repeat(80), modelName: 'M'.repeat(40) })];
    await signedIn();
    kia.reports.FAKEKEY1 = report(5, { doorStatus: undefined });
    const note = (await brief({ vehicle_key: 'FAKEKEY1' })).find((l) => l.includes('trunk'));
    expect(note).toMatch(/^-- error: could not read whether a door, the trunk or the hood is open: N/);
  });

  it('names the one door reading it does not know', async () => {
    await signedIn();
    kia.reports.FAKEKEY1 = report(5, { doorStatus: { ...CLOSED, hood: 2, trunk: 1 } });
    const lines = await brief();
    expect(lines).toContain('Fake EV9 trunk — no date — open');
    expect(lines).toContain('-- error: could not read whether the hood is open: Fake EV9');
    expect(lines.filter((l) => l.startsWith('-- '))).toHaveLength(1);
  });

  it('keeps the other cars when one fails or has never reported', async () => {
    kia.cars = [car(1), car(2, { nickName: 'Fake Niro' }), car(3, { nickName: 'Fake Soul' }), car(4, { nickName: 'Fake EV6' })];
    kia.reports = { FAKEKEY2: 'fail', FAKEKEY3: 'none', FAKEKEY4: { vehicleStatus: null } };
    await signedIn();
    expect(await brief()).toEqual([
      'Fake EV9 doors — no date — locked',
      'Fake EV9 climate — no date — off',
      'Fake EV9 charging — no date — off',
      '-- error: the status of Fake Niro could not be read',
      '-- error: the status of Fake Soul could not be read',
      '-- error: the status of Fake EV6 could not be read',
    ]);
  });

  it('says so when the car list itself fails', async () => {
    await signedIn();
    kia.failures[ENDPOINTS.vehicleList] = { statusCode: 1, errorCode: 9999, errorMessage: 'busy' };
    expect(await brief()).toEqual(['-- error: the list of cars could not be read from Kia; try again shortly']);
  });
});

describe('how old the report is', () => {
  const doors = async (r: FakeReport): Promise<string> => {
    kia.reports.FAKEKEY1 = r;
    return (await brief())[0];
  };

  it('puts the age on every status once the report is older than 15 minutes', async () => {
    await signedIn();
    kia.reports.FAKEKEY1 = report(3 * 60 + 20, { doorLock: false, doorStatus: { ...CLOSED, hood: 1 } });
    expect(await brief()).toEqual([
      'Fake EV9 doors — no date — unlocked as of 3 h ago',
      'Fake EV9 hood — no date — open as of 3 h ago',
      'Fake EV9 climate — no date — off as of 3 h ago',
      'Fake EV9 charging — no date — off as of 3 h ago',
    ]);
  });

  it('counts minutes, hours and days', async () => {
    await signedIn();
    expect(await doors(report(15))).toBe('Fake EV9 doors — no date — locked');
    expect(await doors(report(16))).toBe('Fake EV9 doors — no date — locked as of 16 min ago');
    expect(await doors(report(60))).toBe('Fake EV9 doors — no date — locked as of 1 h ago');
    expect(await doors(report(47 * 60))).toBe('Fake EV9 doors — no date — locked as of 47 h ago');
    expect(await doors(report(50 * 60))).toBe('Fake EV9 doors — no date — locked as of 2 days ago');
  });

  it('goes by the oldest time the report carries', async () => {
    await signedIn();
    // Kia can stamp the report with the time it was asked for while the car last synced hours ago.
    expect(await doors(report(0, { syncDate: stamp(120) }))).toBe('Fake EV9 doors — no date — locked as of 2 h ago');
    // …and syncDate can advance on a read of an old report.
    expect(await doors(report(120, { syncDate: stamp(0) }))).toBe('Fake EV9 doors — no date — locked as of 2 h ago');
    kia.reports.FAKEKEY1 = report(1, { evStatus: { batteryCharge: true, syncDate: stamp(90) } });
    expect(await brief()).toEqual([
      'Fake EV9 doors — no date — locked',
      'Fake EV9 climate — no date — off',
      'Fake EV9 charging — no date — on as of 1 h ago',
    ]);
  });

  it('says the time is unknown when the report has none it can read', async () => {
    await signedIn();
    const unknown = 'Fake EV9 doors — no date — locked as of an unknown time';
    const times = (reportDate: unknown, dateTime: unknown, syncDate: unknown): FakeReport => ({
      ...report(0, { dateTime, syncDate }),
      reportDate,
    });
    expect(await doors(times(undefined, undefined, undefined))).toBe(unknown);
    expect(await doors(times({ utc: 'soon' }, { utc: '20269999999999' }, 'x'))).toBe(unknown);
    // A clock in the future is not a reading from now.
    expect(await doors(times(stamp(-60), stamp(-60), stamp(-60)))).toBe(unknown);
    // Every clock reading "just now" may only be the time of this read.
    expect(await doors(report(0))).toBe(unknown);
    expect(await doors(report(1))).toBe('Fake EV9 doors — no date — locked');
    // Either clock alone looking recent does not show that the reading is.
    expect(await doors(times(undefined, undefined, stamp(5)))).toBe(unknown);
    expect(await doors(times(stamp(5), stamp(5), undefined))).toBe(unknown);
    // Old is old, whichever clock says it.
    expect(await doors(times(undefined, undefined, stamp(120)))).toMatch(/as of 2 h ago$/);
  });
});

describe('what it asks Kia for', () => {
  it('reads the list and the last report, and never wakes the car', async () => {
    await signedIn();
    kia.reports.FAKEKEY1 = report(600);
    await brief();
    expect(kia.paths).toEqual([ENDPOINTS.vehicleList, ENDPOINTS.vehicleStatus]);
  });

  it('never signs in: without a session it says to, and sends nothing at all', async () => {
    await start({ rmtoken: undefined });
    expect(await brief()).toEqual(['-- error: not signed in to Kia; sign in first with kia_start_login']);
    expect(kia.paths).toEqual([]);
  });

  it('sends nothing when no credentials are configured', async () => {
    vi.stubEnv('KIA_USERNAME', '');
    vi.stubEnv('KIA_PASSWORD', '');
    try {
      await start({ username: undefined, password: undefined });
      expect(await brief()).toEqual(['-- error: not signed in to Kia; sign in first with kia_start_login']);
      expect(kia.paths).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  const NO_LIVE_SESSION = '-- error: no live Kia session, and this read never signs in by itself; sign in with kia_list_vehicles first';

  it('does not renew a session from the remember-me token, which would send the password', async () => {
    await start();
    expect(await brief()).toEqual([NO_LIVE_SESSION]);
    expect(kia.paths).toEqual([]);
  });

  it('does not renew a session that has run out', async () => {
    await signedIn();
    vi.setSystemTime(NOW + 2 * 60 * MINUTE);
    expect(await brief()).toEqual([NO_LIVE_SESSION]);
    expect(kia.paths).toEqual([]);
  });

  it('does not sign in again when Kia says the session has ended', async () => {
    kia.cars = [car(1), car(2, { nickName: 'Fake Soul' })];
    await signedIn();
    kia.failures[ENDPOINTS.vehicleStatus] = { statusCode: 1, errorCode: 1003, errorMessage: 'Session Key is expired' };
    // Said once, not once per car.
    expect(await brief()).toEqual([NO_LIVE_SESSION]);
    expect(kia.paths.filter((p) => SIGN_IN_PATHS.includes(p))).toEqual([]);
  });

  it('does not sign in to recover a vehicle key Kia has rotated', async () => {
    await signedIn();
    kia.failures[ENDPOINTS.vehicleStatus] = { statusCode: 1, errorCode: 1005, errorMessage: 'Invalid vehicle for current session' };
    // The session ends between the status read and the list read that looks the key up again.
    kia.onPath = (path) => {
      if (path === ENDPOINTS.vehicleStatus) {
        kia.failures[ENDPOINTS.vehicleList] = { statusCode: 1, errorCode: 1003, errorMessage: 'Session Key is expired' };
      }
    };
    expect(await brief()).toEqual([NO_LIVE_SESSION]);
    expect(kia.paths).toEqual([ENDPOINTS.vehicleList, ENDPOINTS.vehicleStatus, ENDPOINTS.vehicleList]);
  });

  it('does not retry a sign-in Kia refused', async () => {
    kia.failures[ENDPOINTS.authUser] = { statusCode: 1, errorCode: 1001, errorMessage: 'Invalid credentials' };
    const client = await start();
    await expect(client.listVehicles()).rejects.toThrow();
    kia.paths = [];
    expect(await brief()).toEqual([
      '-- error: Kia refused the last sign-in; check the password in the Kia app before signing in again',
    ]);
    expect(kia.paths).toEqual([]);
  });

  it('leaves every other read signing in as it did', async () => {
    await start();
    const result = await harness.callTool('kia_vehicle_status');
    expect(result.isError).toBeFalsy();
    expect(kia.paths[0]).toBe(ENDPOINTS.authUser);
  });
});

describe('what it calls the cars', () => {
  const names = async (cars: FakeCar[]): Promise<string[]> => {
    kia.cars = cars;
    await signedIn();
    const lines = await brief();
    expect(JSON.stringify(lines)).not.toContain(VIN);
    expect(JSON.stringify(lines)).not.toMatch(/FAKEKEY|12\.34|56\.78/);
    return lines.filter((l) => /climate/.test(l)).map((l) => l.replace(/ climate — .*/, ''));
  };

  it('falls back to the model, then to the make, when a car has no nickname', async () => {
    expect(await names([car(1, { nickName: ' ' }), car(2, { nickName: undefined, modelYear: undefined, modelName: undefined })])).toEqual([
      '2024 EV9',
      'Kia',
    ]);
  });

  it('never prints a VIN left as the nickname', async () => {
    expect(await names([car(1, { nickName: `EV9 ${VIN.toLowerCase()}` }), car(2, { vin: undefined, nickName: '0A1B2C3D4E5F6G7H8', modelName: 'Soul' })])).toEqual([
      '2024 EV9',
      '2024 Soul',
    ]);
  });

  it('tells two cars with one name apart by model, then trim, then colour, then order', async () => {
    const fake = (n: number, over = {}) => car(n, { nickName: n === 1 ? 'Family' : 'family ', ...over });
    expect(await names([fake(1), fake(2, { modelName: 'Soul' })])).toEqual(['Family (2024 EV9)', 'family (2024 Soul)']);
    await harness.close();
    expect(await names([fake(1, { trim: 'Land' }), fake(2, { trim: 'Wind' })])).toEqual(['Family (2024 EV9 Land)', 'family (2024 EV9 Wind)']);
    await harness.close();
    expect(await names([fake(1, { colorName: 'Blue' }), fake(2, { colorName: 'Red' })])).toEqual(['Family (Blue)', 'family (Red)']);
    await harness.close();
    expect(await names([fake(1), fake(2), car(3, { nickName: 'Solo' })])).toEqual(['Family (car 1)', 'family (car 2)', 'Solo']);
  });

  it('keeps what a line is about when the name is very long, and never lets a name pose as a note', async () => {
    kia.cars = [car(1, { nickName: `-- none ${'x'.repeat(200)}` }), car(2, { nickName: `-- none ${'x'.repeat(200)}`, modelName: 'y'.repeat(80) })];
    kia.reports = { FAKEKEY1: { ...report(0, { doorStatus: { ...CLOSED, frontRight: 1 }, dateTime: undefined, syncDate: undefined }), reportDate: undefined } };
    await signedIn();
    const lines = await brief();
    expect(lines[0]).toMatch(/^\\-- none x+… \(2024 EV9\) doors — no date — locked as of an unknown time$/);
    expect(lines[1]).toMatch(/ front right door — no date — open as of an unknown time$/);
    expect(lines[4]).toMatch(/^\\-- none x+… \(2024 y+…\) doors — no date — locked$/);
  });
});
