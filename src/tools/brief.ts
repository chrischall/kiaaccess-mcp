/**
 * `kia_vehicle_status` with `view: "brief"`: what is locked, open or on, one
 * line per thing for every car (`My EV9 doors — no date — locked`), as a host
 * composing a spoken answer reads it.
 *
 * Four rules shape it:
 *
 *  1. **It never signs in.** Every read passes `signIn: false`, so without a
 *     live session nothing is sent: a background question must not be able to
 *     spend one of the failed sign-ins Kia counts.
 *  2. **It never wakes the car.** It reads the cloud's last report (`cmm/gvi`).
 *  3. **An old report says its age.** See {@link reportAge}.
 *  4. **A car goes by its name**, never its VIN, vehicle key or location.
 *
 * What cannot be read is an `-- error:` note, never "off", "locked" or "none".
 */
import { NO_DATE, briefFlat, briefLine, briefResult, isRecord } from '@chrischall/mcp-utils';
import { KiaSignInRequiredError, extractVehicleStatus } from '../client.js';
import type { KiaClient, KiaVehicleInfo, KiaVehicleSummary } from '../client.js';

const WHO_WROTE = "Vehicle names are typed by the account's owner.";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A report older than this carries its age. */
const FRESH_MS = 15 * MINUTE;
/** How far ahead of this clock a report may be stamped and still be believed. */
const CLOCK_SKEW_MS = 5 * MINUTE;

/** `ownr/gvl`'s only confirmed fuel type: a battery-electric car. */
const FUEL_TYPE_EV = 4;

/** Room for the longest thing and status to follow a name within one 120-character line. */
const NAME_MAX = 36;
const DETAIL_MAX = 24;

const OPENINGS = [
  ['frontLeft', 'front left door'],
  ['frontRight', 'front right door'],
  ['backLeft', 'back left door'],
  ['backRight', 'back right door'],
  ['trunk', 'trunk'],
  ['hood', 'hood'],
] as const;

// ---------------------------------------------------------------------------
// Age
// ---------------------------------------------------------------------------

/** Milliseconds since a Kia `{ utc: "YYYYMMDDhhmmss" }` stamp; `undefined` when unreadable or in the future. */
function ageOf(stamp: unknown, now: number): number | undefined {
  const m = isRecord(stamp) ? /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(String(stamp.utc)) : null;
  if (!m) return undefined;
  const age = now - Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
  return age >= -CLOCK_SKEW_MS ? age : undefined;
}

function ago(age: number): string {
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min ago`;
  if (age < 2 * DAY) return `${Math.floor(age / HOUR)} h ago`;
  return `${Math.floor(age / DAY)} days ago`;
}

/**
 * What to append to a status for the report's age: nothing when it is recent.
 *
 * Kia stamps a report twice and neither clock can be trusted alone to say a
 * reading is recent: `syncDate` has been seen to advance on every read, and
 * `reportDate` / `dateTime` can hold the time of the read while `syncDate` is
 * older (docs/KIA-API.md). So the OLDEST stamp is the age, and a report counts
 * as recent only when both clocks say so. When every stamp is this very minute,
 * both may hold the time of the read, so the reading's own time is unknown.
 */
function reportAge(read: readonly unknown[], sync: readonly unknown[], now: number): string {
  const ages = (stamps: readonly unknown[]) => stamps.map((s) => ageOf(s, now)).filter((a) => a !== undefined);
  const readAges = ages(read);
  const syncAges = ages(sync);
  const oldest = Math.max(...readAges, ...syncAges);
  // Stamped this very minute: possibly the time of this read, not of the reading.
  if (oldest < MINUTE) return ' as of an unknown time';
  if (oldest > FRESH_MS) return ` as of ${ago(oldest)}`;
  return readAges.length > 0 && syncAges.length > 0 ? '' : ' as of an unknown time';
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const cut = (s: string, max: number): string =>
  s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}…`;

/** Account text fit to speak: one line, and nothing at all if it holds a VIN. */
function sayable(vehicle: KiaVehicleSummary, ...parts: unknown[]): string | undefined {
  const text = briefFlat(parts.map((p) => briefFlat(p) ?? '').join(' '));
  if (text === undefined) return undefined;
  const holdsVin =
    (vehicle.vin && text.toLowerCase().includes(vehicle.vin.toLowerCase())) || /\b(?=\w*\d)[A-HJ-NPR-Z0-9]{17}\b/i.test(text);
  return holdsVin ? undefined : text;
}

/** What can tell two cars with one name apart, most familiar first. */
const DETAILS: ReadonlyArray<(v: KiaVehicleSummary) => string | undefined> = [
  (v) => sayable(v, v.modelYear, v.modelName),
  (v) => sayable(v, v.modelYear, v.modelName, v.trim),
  (v) => sayable(v, v.colorName),
];

/** One name per car, in order; cars sharing a name also say what differs, or their place in the list. */
function nameCars(vehicles: readonly KiaVehicleSummary[]): string[] {
  const names = vehicles.map((v) => cut(sayable(v, v.nickName) ?? sayable(v, v.modelYear, v.modelName) ?? 'Kia', NAME_MAX));
  return names.map((name, i) => {
    const twins = vehicles.filter((_, j) => names[j].toLowerCase() === name.toLowerCase());
    if (twins.length === 1) return name;
    for (const detail of DETAILS) {
      const values = twins.map((v) => cut(detail(v) ?? '', DETAIL_MAX).toLowerCase());
      if (!values.includes('') && new Set(values).size === twins.length) {
        return `${name} (${cut(detail(vehicles[i]) as string, DETAIL_MAX)})`;
      }
    }
    return `${name} (car ${i + 1})`;
  });
}

// ---------------------------------------------------------------------------
// One car
// ---------------------------------------------------------------------------

interface Brief {
  lines: string[];
  errors: string[];
}

/** Kia sends 0/1 for an opening; `undefined` is a value this server does not know. */
const isOpen = (v: unknown): boolean | undefined => (v === 1 || v === true ? true : v === 0 || v === false ? false : undefined);

function describeCar(name: string, vehicle: KiaVehicleSummary, info: KiaVehicleInfo | null): Brief {
  const status = extractVehicleStatus(info);
  if (!status) return { lines: [], errors: [`the status of ${name} could not be read`] };

  const now = Date.now();
  const read = [info?.lastVehicleInfo?.vehicleStatusRpt?.reportDate, status.dateTime];
  const age = reportAge(read, [status.syncDate], now);
  const lines: string[] = [];
  const errors: string[] = [];
  const say = (thing: string, state: string, as = age) =>
    lines.push(briefLine({ title: `${name} ${thing}`, date: NO_DATE, status: `${state}${as}` }));
  /** An on/off or locked/unlocked reading, or a note that it has none. */
  const sayBoolean = (thing: string, value: unknown, yes: string, no: string, unread: string, as = age) => {
    if (typeof value === 'boolean') say(thing, value ? yes : no, as);
    else errors.push(`the ${unread} of ${name} could not be read`);
  };

  sayBoolean('doors', status.doorLock, 'locked', 'unlocked', 'door locks');

  const openings = isRecord(status.doorStatus) ? status.doorStatus : {};
  const unknown: string[] = [];
  for (const [key, label] of OPENINGS) {
    const open = isOpen(openings[key]);
    if (open) say(label, 'open');
    else if (open === undefined) unknown.push(label);
  }
  if (unknown.length > 0) {
    const what = unknown.length === 1 ? `the ${unknown[0]}` : 'a door, the trunk or the hood';
    // The name goes last, so cutting a long one never cuts the meaning.
    errors.push(`could not read whether ${what} is open: ${name}`);
  }

  // The block is always asked for, so a missing one is a failed read, not "off".
  sayBoolean('climate', status.climate?.airCtrl, 'on', 'off', 'climate');

  // A battery block, or the one fuel type known to be electric, means it can charge.
  const ev = isRecord(status.evStatus) ? status.evStatus : {};
  if (Object.keys(ev).length > 0 || vehicle.fuelType === FUEL_TYPE_EV) {
    const evAge = reportAge(read, [status.syncDate, ev.syncDate], now);
    sayBoolean('charging', ev.batteryCharge, 'on', 'off', 'charging', evAge);
  }
  return { lines, errors };
}

// ---------------------------------------------------------------------------
// The answer
// ---------------------------------------------------------------------------

/** A sign-in problem in its own words; anything else as `otherwise`, with no upstream text. */
const problem = (err: unknown, otherwise: string): string =>
  err instanceof KiaSignInRequiredError ? err.message : otherwise;

/** The brief answer for every car on the account, or for the one `vehicleKey` names. */
export async function briefVehicles(client: KiaClient, vehicleKey?: string) {
  const answer = (lines: string[], errors: string[]) => briefResult(lines, { errors, whoWrote: WHO_WROTE });

  let vehicles: KiaVehicleSummary[];
  try {
    vehicles = await client.listVehicles({ signIn: false });
  } catch (err) {
    return answer([], [problem(err, 'the list of cars could not be read from Kia; try again shortly')]);
  }

  // Named before choosing, so one car has the same name however it is asked for.
  const names = nameCars(vehicles);
  const cars = vehicles
    .map((vehicle, i) => ({ vehicle, name: names[i] }))
    .filter(({ vehicle }) => vehicleKey === undefined || vehicle.vehicleKey === vehicleKey);
  if (vehicleKey !== undefined && cars.length === 0) {
    return answer([], ['no car on the account has that vehicle_key now; get it from kia_list_vehicles']);
  }

  const briefs = await Promise.all(
    cars.map(async ({ vehicle, name }): Promise<Brief> => {
      try {
        const info = await client.getVehicleStatus(vehicle.vehicleKey, { includeClimate: true, signIn: false });
        return describeCar(name, vehicle, info);
      } catch (err) {
        return { lines: [], errors: [problem(err, `the status of ${name} could not be read`)] };
      }
    }),
  );
  // A session that ended is one problem, not one per car.
  return answer(briefs.flatMap((b) => b.lines), [...new Set(briefs.flatMap((b) => b.errors))]);
}
