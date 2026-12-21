// SPDX-License-Identifier: Apache-2.0
/**
 * FRED, the St. Louis Fed's economic data API, with a free key: series search, a series' description,
 * and its observations. FRED serves each value as revised today, without when it was first published.
 */

import { z } from "zod";
import { REQUEST_MS } from "../../contracts/limits.js";
import { DataError } from "../errors.js";
import { getFrom, jsonOf } from "../public-fetch.js";

export const SOURCE = "FRED";
const BASE = "https://api.stlouisfed.org/fred";

export const seriesSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  frequency: z.string().optional(),
  frequency_short: z.string().optional(),
  units: z.string().optional(),
  seasonal_adjustment: z.string().optional(),
  observation_start: z.string().optional(),
  observation_end: z.string().optional(),
  last_updated: z.string().optional(),
});
export type FredSeries = z.infer<typeof seriesSchema>;
const seriesListSchema = z.object({ seriess: z.array(seriesSchema) });
const observationsSchema = z.object({
  observations: z.array(z.object({ date: z.string(), value: z.string() })),
});
const errorSchema = z.object({ error_message: z.string() });

export class FredClient {
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly apiKey: string;

  constructor({ apiKey, fetch: fetchImpl = fetch }: { apiKey: string; fetch?: typeof globalThis.fetch }) {
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  /** Series matching the words, most popular first. */
  async search(text: string, limit: number, signal?: AbortSignal): Promise<FredSeries[]> {
    const body = await this.get(
      "series/search",
      { search_text: text, limit: String(limit), order_by: "popularity", sort_order: "desc" },
      signal,
    );
    const parsed = seriesListSchema.safeParse(body);
    if (!parsed.success) throw unreadable();
    return parsed.data.seriess;
  }

  /** One series by its FRED id, or undefined when FRED has none. */
  async series(id: string, signal?: AbortSignal): Promise<FredSeries | undefined> {
    let body: unknown;
    try {
      body = await this.get("series", { series_id: id }, signal);
    } catch (error) {
      if (error instanceof DataError && error.kind === "no_data") return undefined;
      throw error;
    }
    const parsed = seriesListSchema.safeParse(body);
    if (!parsed.success) throw unreadable();
    return parsed.data.seriess[0];
  }

  /** A series' latest `limit` observations up to `end`, newest first; "." is FRED's missing value. */
  async observations(
    id: string,
    { limit, end }: { limit: number; end?: string },
    signal?: AbortSignal,
  ): Promise<{ date: string; value: string }[]> {
    const body = await this.get(
      "series/observations",
      { series_id: id, limit: String(limit), sort_order: "desc", ...(end ? { observation_end: end } : {}) },
      signal,
    );
    const parsed = observationsSchema.safeParse(body);
    if (!parsed.success) throw unreadable();
    return parsed.data.observations;
  }

  private async get(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
    const query = new URLSearchParams({ ...params, api_key: this.apiKey, file_type: "json" });
    const fetched = await getFrom(SOURCE, `${BASE}/${path}?${query}`, {
      fetchImpl: this.fetchImpl,
      timeoutMs: REQUEST_MS.fred,
      signal,
    });
    const { status } = fetched.response;
    if (fetched.response.ok) return jsonOf(fetched);
    if (status === 429) {
      await fetched.response.body?.cancel().catch(() => undefined);
      throw new DataError("rate_limited", `${SOURCE} is limiting requests.`, { source: SOURCE, status });
    }
    // FRED says what was wrong in the body; the key is never repeated in what is said.
    const said = errorSchema.safeParse(await jsonOf(fetched).catch(() => undefined));
    const reason = said.success ? said.data.error_message.replaceAll(this.apiKey, "<key>") : "";
    if (/api_key/i.test(reason)) {
      throw new DataError("rejected", `${SOURCE} refused the key in FRED_API_KEY.`, {
        source: SOURCE,
        status,
      });
    }
    if (status === 400 && /does not exist/i.test(reason)) {
      throw new DataError("no_data", `${SOURCE} has no series ${params.series_id ?? ""}.`, {
        source: SOURCE,
        status,
      });
    }
    if (status === 400) {
      throw new DataError(
        "invalid",
        `${SOURCE} could not answer this as asked: ${reason || "bad request"}.`,
        {
          source: SOURCE,
          status,
        },
      );
    }
    throw new DataError("unavailable", `${SOURCE} answered ${status}.`, { source: SOURCE, status });
  }
}

function unreadable(): DataError {
  return new DataError("unavailable", `${SOURCE} answered in a form this client does not read.`, {
    source: SOURCE,
  });
}
