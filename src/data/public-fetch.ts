// SPDX-License-Identifier: Apache-2.0
/**
 * A GET to a public data source (SEC EDGAR, FRED) within a time limit and the caller's signal, and its
 * body read within the answer bound. Not reaching the source, and a body that is too long or not in the
 * form asked for, are the source being unavailable, never an empty answer about the market.
 */

import { message } from "../contracts/index.js";
import { ANSWER_BYTES } from "../contracts/limits.js";
import { bounded } from "./bounded.js";
import { DataError } from "./errors.js";

export type Fetched = { response: Response; source: string };

export async function getFrom(
  source: string,
  url: string,
  {
    fetchImpl,
    timeoutMs,
    headers,
    signal,
  }: {
    fetchImpl: typeof globalThis.fetch;
    timeoutMs: number;
    headers?: Record<string, string>;
    signal?: AbortSignal | undefined;
  },
): Promise<Fetched> {
  try {
    const response = await fetchImpl(url, {
      ...(headers ? { headers } : {}),
      signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]),
    });
    return { response, source };
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new DataError("unavailable", `${source} could not be reached.`, { source });
  }
}

function within({ response, source }: Fetched): Response {
  return bounded(
    response,
    ANSWER_BYTES,
    () =>
      new DataError("unavailable", message("data.answerTooLong", { source, bytes: ANSWER_BYTES }), {
        source,
      }),
  );
}

/** The body as JSON; a body that is not JSON is the source being unavailable. */
export async function jsonOf(fetched: Fetched): Promise<unknown> {
  try {
    return await within(fetched).json();
  } catch (error) {
    if (error instanceof DataError) throw error;
    throw new DataError("unavailable", `${fetched.source} answered in a form this client does not read.`, {
      source: fetched.source,
    });
  }
}

/** The body as text. */
export async function textOf(fetched: Fetched): Promise<string> {
  try {
    return await within(fetched).text();
  } catch (error) {
    if (error instanceof DataError) throw error;
    throw new DataError("unavailable", `${fetched.source} could not be read to the end.`, {
      source: fetched.source,
    });
  }
}
