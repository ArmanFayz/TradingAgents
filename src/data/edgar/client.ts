// SPDX-License-Identifier: Apache-2.0
/**
 * SEC EDGAR, keyless: the SEC's ticker list, each company's filing history (data.sec.gov submissions),
 * and filing documents from the archive. The SEC asks automated clients to name themselves and give a
 * contact in the User-Agent, and to stay under ten requests a second; this client does both, and keeps
 * the ticker list and recent histories for a while so a session does not ask again.
 */

import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { REQUEST_MS } from "../../contracts/limits.js";
import { DataError } from "../errors.js";
import { type Fetched, getFrom, jsonOf, textOf } from "../public-fetch.js";

export const SOURCE = "SEC EDGAR";
const WWW = "https://www.sec.gov";
const DATA = "https://data.sec.gov";

/** Requests start at least this far apart: eight a second, under the SEC's ten. */
const GAP_MS = 125;
/** How long the ticker list and a company's history are kept before they are asked for again. */
const TICKERS_MS = 24 * 60 * 60 * 1000;
const HISTORY_MS = 10 * 60 * 1000;
/** Primary documents kept read, for reading a long section part by part. */
const DOCUMENTS = 4;

/** The venues of US listings, by MIC, as the tools may name them. */
const US_VENUES = new Set(["XNAS", "XNYS", "ARCX", "BATS", "XASE"]);

const tickersSchema = z.object({
  fields: z.array(z.string()),
  data: z.array(z.array(z.union([z.string(), z.number(), z.null()]))),
});

/** A page of a company's history, one array per field, a filing per index. */
const columnsSchema = z.object({
  accessionNumber: z.array(z.string()),
  filingDate: z.array(z.string()),
  reportDate: z.array(z.string()),
  acceptanceDateTime: z.array(z.string()),
  form: z.array(z.string()),
  primaryDocument: z.array(z.string()),
});
const submissionsSchema = z.object({
  cik: z.union([z.string(), z.number()]),
  name: z.string(),
  tickers: z.array(z.string()).optional(),
  exchanges: z.array(z.string().nullable()).optional(),
  filings: z.object({
    recent: columnsSchema,
    files: z.array(z.object({ name: z.string() })).optional(),
  }),
});

export type Company = { cik: string; name: string; ticker: string; exchange: string | null };

export type Filing = {
  form: string;
  accession: string;
  filed: string;
  /** When the SEC accepted it, as an ISO instant. */
  accepted_at: string | null;
  report_date: string | null;
  primaryDocument: string;
};

/** A company's filings, newest first, read page by page: older pages are read only when asked for. */
export type History = {
  name: string;
  recent: Filing[];
  older: string[];
};

export class EdgarClient {
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly userAgent: string;
  private next = 0;
  private tickers: { at: number; byTicker: Promise<Map<string, Company>> } | undefined;
  private readonly histories = new Map<string, { at: number; history: Promise<History> }>();
  private readonly olderPages = new Map<string, Promise<Filing[]>>();
  private readonly documents = new Map<string, Promise<string>>();

  constructor({
    userAgent,
    fetch: fetchImpl = fetch,
  }: { userAgent: string; fetch?: typeof globalThis.fetch }) {
    this.userAgent = userAgent;
    this.fetchImpl = fetchImpl;
  }

  /** The company a US ticker (or MIC:TICKER on a US venue) names, as the SEC's ticker list has it. */
  async company(symbol: string, signal?: AbortSignal): Promise<Company> {
    const [venue, ticker] = symbol.includes(":") ? symbol.split(":", 2) : [undefined, symbol];
    if (venue !== undefined && !US_VENUES.has(venue.toUpperCase())) {
      throw new DataError("unsupported", `${SOURCE} lists US companies only, not listings on ${venue}.`, {
        source: SOURCE,
        code: "venue_not_served",
      });
    }
    // The SEC writes share classes with a hyphen (BRK-B).
    const wanted = (ticker ?? "").toUpperCase().replaceAll(".", "-");
    const found = (await this.byTicker(signal)).get(wanted);
    if (!found) {
      throw new DataError(
        "unsupported",
        `${SOURCE}'s ticker list has no ${wanted}; it lists the current tickers of SEC registrants only.`,
        { source: SOURCE, code: "ticker_not_listed" },
      );
    }
    return found;
  }

  /** A company's filing history, its newest page read. */
  history(cik: string, signal?: AbortSignal): Promise<History> {
    const kept = this.histories.get(cik);
    if (kept && Date.now() - kept.at < HISTORY_MS) return kept.history;
    const history = this.json(`${DATA}/submissions/CIK${cik.padStart(10, "0")}.json`, signal).then((body) => {
      const parsed = submissionsSchema.safeParse(body);
      if (!parsed.success) throw unreadable();
      return {
        name: parsed.data.name,
        recent: rows(parsed.data.filings.recent),
        older: (parsed.data.filings.files ?? []).map((file) => file.name),
      };
    });
    this.keep(this.histories, cik, { at: Date.now(), history }, history);
    return history;
  }

  /** One older page of a company's history, by the name the newest page gives it. */
  older(name: string, signal?: AbortSignal): Promise<Filing[]> {
    if (!/^CIK\d{10}-submissions-\d{3}\.json$/.test(name)) return Promise.reject(unreadable());
    const kept = this.olderPages.get(name);
    if (kept) return kept;
    const page = this.json(`${DATA}/submissions/${name}`, signal).then((body) => {
      const parsed = columnsSchema.safeParse(body);
      if (!parsed.success) throw unreadable();
      return rows(parsed.data);
    });
    this.keep(this.olderPages, name, page, page);
    return page;
  }

  /** A filing's primary document, as served. */
  document(
    cik: string,
    filing: Pick<Filing, "accession" | "primaryDocument">,
    signal?: AbortSignal,
  ): Promise<string> {
    const kept = this.documents.get(filing.accession);
    if (kept) return kept;
    const document = this.get(documentUrl(cik, filing), signal).then(textOf);
    this.keep(this.documents, filing.accession, document, document, DOCUMENTS);
    return document;
  }

  private byTicker(signal?: AbortSignal): Promise<Map<string, Company>> {
    if (this.tickers && Date.now() - this.tickers.at < TICKERS_MS) return this.tickers.byTicker;
    const byTicker = this.json(`${WWW}/files/company_tickers_exchange.json`, signal).then((body) => {
      const parsed = tickersSchema.safeParse(body);
      if (!parsed.success) throw unreadable();
      const column = (name: string) => parsed.data.fields.indexOf(name);
      const [cik, name, ticker, exchange] = ["cik", "name", "ticker", "exchange"].map(column);
      if ([cik, name, ticker].some((index) => index === undefined || index < 0)) throw unreadable();
      const map = new Map<string, Company>();
      for (const row of parsed.data.data) {
        const symbol = row[ticker as number];
        const id = row[cik as number];
        if (typeof symbol !== "string" || (typeof id !== "number" && typeof id !== "string")) continue;
        // The list repeats a company once per ticker; the first entry of a ticker is kept.
        if (map.has(symbol.toUpperCase())) continue;
        const venue = exchange !== undefined && exchange >= 0 ? row[exchange] : null;
        map.set(symbol.toUpperCase(), {
          cik: String(id),
          name: String(row[name as number] ?? symbol),
          ticker: symbol.toUpperCase(),
          exchange: typeof venue === "string" ? venue : null,
        });
      }
      return map;
    });
    // A failed read is not kept: the next call asks again.
    byTicker.catch(() => {
      if (this.tickers?.byTicker === byTicker) this.tickers = undefined;
    });
    this.tickers = { at: Date.now(), byTicker };
    return byTicker;
  }

  /** Keeps a read, dropped once it fails (so the next call asks again) or once `max` newer ones are kept. */
  private keep<V>(map: Map<string, V>, key: string, value: V, pending: Promise<unknown>, max = 32): void {
    map.delete(key);
    map.set(key, value);
    pending.catch(() => {
      if (map.get(key) === value) map.delete(key);
    });
    while (map.size > max) map.delete(map.keys().next().value as string);
  }

  private async json(url: string, signal?: AbortSignal): Promise<unknown> {
    return jsonOf(await this.get(url, signal));
  }

  private async get(url: string, signal?: AbortSignal): Promise<Fetched> {
    // Requests are spaced out across the session, whoever makes them.
    const now = Date.now();
    const wait = Math.max(0, this.next - now);
    this.next = Math.max(now, this.next) + GAP_MS;
    if (wait) await sleep(wait, undefined, signal ? { signal } : {});
    const fetched = await getFrom(SOURCE, url, {
      fetchImpl: this.fetchImpl,
      timeoutMs: REQUEST_MS.edgar,
      headers: { "User-Agent": this.userAgent },
      signal,
    });
    const { status } = fetched.response;
    if (fetched.response.ok) return fetched;
    // Nothing more of a refused answer is read.
    await fetched.response.body?.cancel().catch(() => undefined);
    if (status === 429) {
      throw new DataError("rate_limited", `${SOURCE} is limiting requests.`, { source: SOURCE, status });
    }
    if (status === 403) {
      throw new DataError(
        "rejected",
        `${SOURCE} refused the request (403). The SEC asks for your name and email in SEC_USER_AGENT, and blocks clients that ask too fast.`,
        { source: SOURCE, status },
      );
    }
    if (status === 404) {
      throw new DataError("no_data", `${SOURCE} has no such record.`, { source: SOURCE, status });
    }
    throw new DataError("unavailable", `${SOURCE} answered ${status}.`, { source: SOURCE, status });
  }
}

function unreadable(): DataError {
  return new DataError("unavailable", `${SOURCE} answered in a form this client does not read.`, {
    source: SOURCE,
  });
}

/** A page of columns as filings, newest first as the SEC serves them. */
function rows(columns: z.infer<typeof columnsSchema>): Filing[] {
  return columns.accessionNumber.map((accession, index) => {
    const accepted = columns.acceptanceDateTime[index];
    return {
      form: columns.form[index] ?? "",
      accession,
      filed: columns.filingDate[index] ?? "",
      accepted_at: accepted && !Number.isNaN(Date.parse(accepted)) ? new Date(accepted).toISOString() : null,
      report_date: columns.reportDate[index] || null,
      primaryDocument: columns.primaryDocument[index] ?? "",
    };
  });
}

/** Where a filing's primary document is in the SEC's archive (its index, when it names none). */
export function documentUrl(
  cik: string,
  { accession, primaryDocument }: Pick<Filing, "accession" | "primaryDocument">,
): string {
  const folder = `${WWW}/Archives/edgar/data/${Number(cik)}/${accession.replaceAll("-", "")}`;
  return primaryDocument ? `${folder}/${primaryDocument}` : `${folder}/${accession}-index.htm`;
}
