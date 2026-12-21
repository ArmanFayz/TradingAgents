// SPDX-License-Identifier: Apache-2.0
/**
 * FRED as a provider of macro series. A series is keyed `fred.<id>` (fred.unrate, fred.cpiaucsl), which
 * the macro tool reads as a key. Values are FRED's current ones, revisions included: when each was first
 * published is not served, which each observation says.
 */

import { CALLS } from "../../contracts/limits.js";
import type { DataProvider, SeriesMeta, SeriesObservation } from "../capabilities.js";
import { DataError } from "../errors.js";
import { type FredClient, type FredSeries, SOURCE } from "./client.js";

const PREFIX = "fred.";

/** Whether a search is a FRED id itself (UNRATE, DGS10, BAMLH0A0HYM2). */
const ID = /^[A-Za-z0-9_]{2,40}$/;

/** Each FRED frequency's period kind, by its short code. */
const PERIODS: Record<string, string> = {
  D: "day",
  W: "week",
  BW: "biweek",
  M: "month",
  Q: "quarter",
  SA: "half_year",
  A: "year",
};

export function fredProvider(client: FredClient): DataProvider {
  return {
    name: SOURCE,
    capabilities: {
      macroSeries: {
        search: async (query, call) => {
          const words = query.trim();
          // A FRED id asked for by name comes first; the search fills the rest.
          const [exact, found] = await Promise.all([
            ID.test(words) ? client.series(words.toUpperCase(), call?.signal) : Promise.resolve(undefined),
            client.search(words, CALLS.seriesCandidates, call?.signal),
          ]);
          const all = [...(exact ? [exact] : []), ...found.filter((series) => series.id !== exact?.id)];
          return all.slice(0, CALLS.seriesCandidates).map(meta);
        },
        observations: async (key, { limit, end }, call) => {
          const id = idOf(key);
          const series = await client.series(id, call?.signal);
          if (!series) {
            throw new DataError("no_data", `${SOURCE} has no series ${id}.`, { source: SOURCE });
          }
          const kind = PERIODS[periodCode(series.frequency_short)] ?? "observation";
          // Newest first as served; oldest first as answered.
          const served = (
            await client.observations(id, { limit, ...(end ? { end } : {}) }, call?.signal)
          ).reverse();
          const observations: SeriesObservation[] = served.map(({ date, value }) => {
            const number = value === "." ? null : Number(value);
            const known = Number.isFinite(number) ? (number as number) : null;
            return {
              value: known,
              status: known === null ? "missing" : null,
              known_from: null,
              // A value's own state: missing, or (for one there is) why its date of first publication is not given.
              field_states:
                known === null
                  ? { value: { reason: "FRED has no value for this period", retry: "later" } }
                  : {
                      known_from: {
                        reason:
                          "FRED serves the current value, revisions included, without when it was first published",
                        retry: "never",
                      },
                    },
              period: { kind, start: date, label: label(kind, date) },
            };
          });
          const oldest = served[0]?.date;
          return {
            series: meta(series),
            coverage: {
              missing: [],
              // A full page may have older periods before it.
              earlier_end: oldest && served.length >= limit ? dayBefore(oldest) : null,
              complete_reason: null,
            },
            observations,
          };
        },
      },
    },
  };
}

/** The FRED id a key names; a key of another source is not FRED's to answer. */
function idOf(key: string): string {
  const bare = key.replace(/^series:/, "").toLowerCase();
  if (!bare.startsWith(PREFIX) || !ID.test(bare.slice(PREFIX.length))) {
    throw new DataError("unsupported", `${SOURCE} serves series keyed ${PREFIX}<id>, not ${key}.`, {
      source: SOURCE,
    });
  }
  return bare.slice(PREFIX.length).toUpperCase();
}

function meta(series: FredSeries): SeriesMeta {
  return {
    key: `${PREFIX}${series.id.toLowerCase()}`,
    name: series.title,
    frequency: series.frequency ?? null,
    seasonal_adjustment: series.seasonal_adjustment ?? null,
    unit: { kind: unitKind(series.units ?? "") },
    as_published: {
      unit: series.units ?? null,
      frequency: series.frequency ?? null,
      seasonal_adjustment: series.seasonal_adjustment ?? null,
    },
  };
}

/** How a change in the series is read: in points for percents, as a percent change for levels. */
function unitKind(units: string): string {
  if (/^percentage points?/i.test(units)) return "percentage_points";
  if (/^percent/i.test(units)) return "percent";
  if (/^index/i.test(units)) return "index";
  return "level";
}

/** A frequency's short code without its variant (weekly ending Friday is "W"). */
function periodCode(short: string | undefined): string {
  const code = (short ?? "").toUpperCase();
  return code.startsWith("BW") ? "BW" : code.startsWith("W") ? "W" : code;
}

function label(kind: string, start: string): string {
  const [year, month] = [start.slice(0, 4), Number(start.slice(5, 7))];
  if (kind === "month") return start.slice(0, 7);
  if (kind === "quarter") return `${year}-Q${Math.floor((month - 1) / 3) + 1}`;
  if (kind === "half_year") return `${year}-H${month <= 6 ? 1 : 2}`;
  if (kind === "year") return year;
  return start;
}

function dayBefore(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
