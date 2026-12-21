// SPDX-License-Identifier: Apache-2.0
/**
 * SEC EDGAR as a provider: a company's filings, newest first, and the text of the main sections of its
 * 10-K and 10-Q filings, read from each filing's primary document. EDGAR files each company under one
 * CIK and does not link it to predecessors, so a predecessor's filings are not listed; answers say so.
 */

import type { DataProvider, FilingSectionName } from "../capabilities.js";
import { DataError } from "../errors.js";
import { documentUrl, type EdgarClient, type Filing, SOURCE } from "./client.js";
import { documentText, familyOf, sectionsOf, sectionText } from "./sections.js";

/** Documents kept as text, for reading a long section part by part. */
const TEXTS = 4;

export function edgarProvider(client: EdgarClient): DataProvider {
  const texts = new Map<string, Promise<string>>();
  const textOf = (cik: string, filing: Filing, signal?: AbortSignal): Promise<string> => {
    const kept = texts.get(filing.accession);
    if (kept) return kept;
    const text = client.document(cik, filing, signal).then(documentText);
    texts.set(filing.accession, text);
    text.catch(() => {
      if (texts.get(filing.accession) === text) texts.delete(filing.accession);
    });
    while (texts.size > TEXTS) texts.delete(texts.keys().next().value as string);
    return text;
  };

  /** A company's filings that match, newest first, reading older pages only while more are needed. */
  const matching = async (
    cik: string,
    matches: (filing: Filing) => boolean,
    enough: (found: Filing[]) => boolean,
    signal?: AbortSignal,
  ): Promise<{ name: string; found: Filing[] }> => {
    const history = await client.history(cik, signal);
    const found = history.recent.filter(matches);
    for (const page of history.older) {
      if (enough(found)) break;
      found.push(...(await client.older(page, signal)).filter(matches));
    }
    return { name: history.name, found };
  };

  return {
    name: SOURCE,
    capabilities: {
      filings: {
        list: async (symbol, { limit, forms, after }, call) => {
          const skip = after === undefined ? 0 : cursor(after);
          const company = await client.company(symbol, call?.signal);
          const wanted = forms?.length ? new Set(forms.map((form) => form.toUpperCase())) : undefined;
          const { name, found } = await matching(
            company.cik,
            (filing) => !wanted || wanted.has(filing.form.toUpperCase()),
            (so) => so.length > skip + limit,
            call?.signal,
          );
          return {
            instrument: { key: `security:${company.ticker}`, name, venue: company.exchange },
            succession: {
              // EDGAR is where the filings are made, so the filer's own are all here.
              registrants: [{ cik: company.cik, complete: true }],
              stop: { ciks: [company.cik], reason: "EDGAR does not link a company to its predecessors" },
            },
            data: found.slice(skip, skip + limit).map((filing) => ({
              form: filing.form,
              accession: filing.accession,
              cik: company.cik,
              predecessor: false,
              filed: filing.filed || null,
              accepted_at: filing.accepted_at,
              report_date: filing.report_date,
              url: documentUrl(company.cik, filing),
              sections: filing.primaryDocument
                ? sectionsOf(filing.form).map((section) => ({ section, state: "available" }))
                : [],
            })),
            next_cursor: found.length > skip + limit ? String(skip + limit) : null,
          };
        },
        section: async ({ symbol, accession, section }, { after }, call) => {
          // A section is served whole, so there is never a later page to continue from.
          if (after !== undefined) {
            throw new DataError("invalid", `${SOURCE} serves a section in one page; read on with \`from\`.`, {
              source: SOURCE,
            });
          }
          const company = await client.company(symbol, call?.signal);
          const {
            found: [filing],
          } = await matching(
            company.cik,
            (one) => one.accession === accession,
            (so) => so.length > 0,
            call?.signal,
          );
          if (!filing) {
            throw new DataError(
              "invalid",
              `${accession} is not one of ${symbol}'s filings on ${SOURCE}; list them with filings.`,
              { source: SOURCE },
            );
          }
          const head = {
            form: filing.form,
            accession: filing.accession,
            accepted_at: filing.accepted_at,
            section,
          };
          const refused = unread(filing, section);
          if (refused) {
            return {
              ...head,
              state: null,
              content: null,
              chars: null,
              next_cursor: null,
              field_states: { content: { reason: refused, retry: "never" } },
            };
          }
          const content = sectionText(await textOf(company.cik, filing, call?.signal), filing.form, section);
          if (content === undefined) {
            return {
              ...head,
              state: "not_found",
              content: null,
              chars: null,
              next_cursor: null,
              field_states: {
                content: {
                  reason: `the filing's main document has no heading for this section (the filing may leave it out, or lay out its items another way); the document is at ${documentUrl(company.cik, filing)}`,
                  retry: "never",
                },
              },
            };
          }
          return {
            ...head,
            state: "available",
            content,
            chars: content.length,
            next_cursor: null,
            field_states: null,
          };
        },
      },
    },
  };
}

/** Why a section of this filing is not read, or undefined when it is. */
function unread(filing: Filing, section: FilingSectionName): string | undefined {
  if (!familyOf(filing.form)) return `${SOURCE} reads the sections of 10-K and 10-Q filings only`;
  if (!filing.primaryDocument) return "the filing names no main document";
  if (!sectionsOf(filing.form).includes(section))
    return `a ${filing.form} has no ${section.replaceAll("_", " ")} section`;
  return undefined;
}

function cursor(after: string): number {
  if (!/^\d{1,6}$/.test(after)) {
    throw new DataError("invalid", `${after} is not a cursor ${SOURCE} gave.`, { source: SOURCE });
  }
  return Number(after);
}
