// SPDX-License-Identifier: Apache-2.0
/**
 * A filing's primary document read as plain text, and one section of it found by its Item heading.
 *
 * Headings are found as lines that start with "Item <n>" (after "Part <roman>" in a 10-Q, whose two
 * parts reuse item numbers). The table of contents names every item too, so of the lines that head an
 * item, the one followed by the most text before the next heading is the section. When no line heads
 * the item, nothing is guessed: the section is said not to be found.
 */

import type { FilingSectionName } from "../capabilities.js";

type Family = "annual" | "quarterly";

/** The form types whose sections are read, by family; amendments are read as their forms are. */
export function familyOf(form: string): Family | undefined {
  const base = form.toUpperCase().replace(/\/A$/, "");
  if (/^10-K(405|T)?$/.test(base)) return "annual";
  if (/^10-QT?$/.test(base)) return "quarterly";
  return undefined;
}

type Where = { item: string; part?: "I" | "II" };

/** Where each section is in a form of the family: its item, and in a 10-Q its part. */
const ITEMS: { readonly [F in Family]: { readonly [S in FilingSectionName]?: Where } } = {
  annual: {
    business: { item: "1" },
    risk_factors: { item: "1A" },
    mdna: { item: "7" },
    market_risk: { item: "7A" },
    financial_statements: { item: "8" },
  },
  quarterly: {
    financial_statements: { item: "1", part: "I" },
    mdna: { item: "2", part: "I" },
    market_risk: { item: "3", part: "I" },
    risk_factors: { item: "1A", part: "II" },
  },
};

/** The sections a form's text can be read by, in the order they come; none for other forms. */
export function sectionsOf(form: string): FilingSectionName[] {
  const family = familyOf(form);
  return family ? (Object.keys(ITEMS[family]) as FilingSectionName[]) : [];
}

const BLOCK =
  /<\/?(?:p|div|br|tr|li|ul|ol|table|thead|tbody|h[1-6]|section|article|header|footer|hr|center|blockquote|pre|title)\b[^>]*>/gi;
const CELL = /<\/?(?:td|th)\b[^>]*>/gi;

const NAMED: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201d",
  ldquo: "\u201c",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  bull: "\u2022",
  middot: "\u00b7",
  sect: "\u00a7",
  reg: "\u00ae",
  trade: "\u2122",
  copy: "\u00a9",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  zwsp: "",
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity[0] === "#") {
      const code =
        entity[1] === "x" || entity[1] === "X"
          ? Number.parseInt(entity.slice(2), 16)
          : Number(entity.slice(1));
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[entity.toLowerCase()] ?? whole;
  });
}

/** Lines that carry no text of a section: page numbers and the running link back to the contents. */
const FURNITURE = /^(?:table of contents|\d{1,3}|page \d{1,3}|[ivx]{1,5}|-\s*\d{1,3}\s*-)$/i;

/**
 * A primary document (HTML, or the plain text of an older filing) as text: hidden inline XBRL facts,
 * scripts and styles dropped, one line per block, table cells on one line, entities decoded.
 */
export function documentText(document: string): string {
  const text = decode(
    document
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(head|script|style|ix:header)\b[\s\S]*?<\/\1\s*>/gi, "")
      .replace(BLOCK, "\n")
      .replace(CELL, " ")
      .replace(/<[^>]*>/g, ""),
  );
  return text
    .split("\n")
    .map((line) => line.replace(/[\s\u00a0\u200b]+/g, " ").trim())
    .filter((line) => !FURNITURE.test(line))
    .join("\n")
    .replace(/\n{2,}/g, "\n\n")
    .trim();
}

/** Lines no longer than this can head an item; a sentence that starts "Item 7 ..." is longer. */
const HEADING_CHARS = 200;
const ITEM_LINE =
  /^(?:part\s+(?:i{1,3}|iv)\s*[,.:\u2013\u2014-]?\s*)?item\s*(\d{1,2}[a-c]?)(?=[\s.:\u2013\u2014-]|$)/i;
const PART_LINE = /^part\s+(i{1,3}|iv)(?=[\s.:,\u2013\u2014-]|$)/i;

type Heading = { at: number; item: string; part: string | undefined };

function headings(text: string): Heading[] {
  const found: Heading[] = [];
  let part: string | undefined;
  let at = 0;
  for (const line of text.split("\n")) {
    if (line.length <= HEADING_CHARS) {
      const partHead = PART_LINE.exec(line);
      if (partHead) part = (partHead[1] as string).toUpperCase();
      const item = ITEM_LINE.exec(line);
      if (item) found.push({ at, item: (item[1] as string).toUpperCase(), part });
    }
    at += line.length + 1;
  }
  return found;
}

/**
 * One section's text in a document's text, or undefined when no line heads it. In a 10-Q whose parts
 * are not headed, items are matched by number alone.
 */
export function sectionText(text: string, form: string, section: FilingSectionName): string | undefined {
  const family = familyOf(form);
  const where = family ? ITEMS[family][section] : undefined;
  if (!where) return undefined;
  const all = headings(text);
  const parted = where.part !== undefined && all.some((heading) => heading.part !== undefined);
  let best: { start: number; end: number } | undefined;
  for (const [index, heading] of all.entries()) {
    if (heading.item !== where.item || (parted && heading.part !== where.part)) continue;
    // The section runs to the next heading of another item.
    const next = all
      .slice(index + 1)
      .find((later) => later.item !== heading.item || later.part !== heading.part);
    const end = next?.at ?? text.length;
    if (!best || end - heading.at > best.end - best.start) best = { start: heading.at, end };
  }
  return best ? text.slice(best.start, best.end).trim() : undefined;
}
