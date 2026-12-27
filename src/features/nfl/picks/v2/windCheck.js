/**
 * A locked wind under against the forecast now. Pure.
 *
 * Sunday's card locks on Friday at 9 AM PT, on a forecast two days out. The
 * record behind wind unders (unders in 10+ mph wind, outdoors) was measured
 * on the wind at kickoff. A locked pick is never taken off the card, so
 * when the forecast drops under the bar the pick says so: the reader sees
 * the same thing we do, and can pass.
 */

import { CALIBRATION } from './outcome.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** The wind a pick was locked on: stored since v3.1.0, read out of its wording before that. */
export function windAtLock(payload) {
  const w = payload?.outcome?.wind;
  if (isNum(w)) return w;
  const m = /(\d+(?:\.\d+)?) mph wind/.exec(String(payload?.why || payload?.rationale?.why || ''));
  return m ? Number(m[1]) : null;
}

/**
 * @param {object} args
 * @param {object} args.payload      the locked pick as stored
 * @param {object} args.environment  the game's conditions now ({ indoor, wind })
 * @returns {null | { atLock:number|null, now:number, faded:boolean, note:string|null }}
 */
export function windCheck({ payload, environment, minMph = CALIBRATION.windUnder.minMph } = {}) {
  if (payload?.outcome?.driver !== 'wind') return null;
  const now = environment?.indoor === false && isNum(environment?.wind) ? environment.wind : null;
  if (!isNum(now)) return null;
  const atLock = windAtLock(payload);
  const faded = now < minMph;
  const from = isNum(atLock) ? `, down from ${Math.round(atLock)} mph when this pick locked` : '';
  return {
    atLock,
    now,
    faded,
    note: faded
      ? `Forecast update: the wind is now ${Math.round(now)} mph${from}. Under ${minMph} mph, the record behind this pick no longer applies. It stays on the card and is graded; we would pass at this forecast.`
      : null,
  };
}
