/**
 * Maps between ICU MessageFormat 1 plural/selectordinal/select messages and
 * XLIFF 2.2 PGS (`pgs:switch` / `pgs:case`).
 *
 * Export path: MF1 → MF2 data model (via `@messageformat/icu-messageformat-1`)
 * → shared PGS classification used by `pgs-mf2.ts`, with segment bodies
 * rewritten to ICU-friendly text (`#` / `{name}` / `{name, type, style}`).
 * Import path: PGS → nested ICU MF1 string, with valid MF1 bodies kept as written.
 */

import { parse } from "@messageformat/parser";
import { mf1ToMessageData } from "@messageformat/icu-messageformat-1";
import { parseMessage } from "messageformat";
import {
  parsePgsSwitch,
  selectMessageDataToPgsExport,
  type ParsedPgsSwitch,
  type PgsSegmentExport,
  type PgsSegmentImport,
  type PgsSelectorKind,
} from "./pgs-mf2.js";

/**
 * If `source` is an MF1 plural/selectordinal/select message that maps to PGS,
 * returns switch/case segments; otherwise null (caller falls back to plain XLIFF).
 * Segment bodies use ICU MF1 conventions (`#` for plural/ordinal vars).
 */
export function mf1MessageToPgsExport(
  source: string
): { switchAttr: string; segments: PgsSegmentExport[] } | null {
  try {
    const data = mf1ToMessageData(parse(source));
    const exp = selectMessageDataToPgsExport(data);
    if (!exp) return null;
    const parsedSwitch = parsePgsSwitch(exp.switchAttr);
    if (!parsedSwitch) return null;
    const hashVar = octothorpeVarName(parsedSwitch);
    const segments: PgsSegmentExport[] = [];
    for (const seg of exp.segments) {
      const sourcePattern = mf2BodyToMf1(seg.sourcePattern, hashVar);
      // Export the message whole rather than with a part missing.
      if (sourcePattern == null) return null;
      segments.push({ caseAttr: seg.caseAttr, sourcePattern });
    }
    return { switchAttr: exp.switchAttr, segments };
  } catch {
    return null;
  }
}

function kindToIcuType(kind: PgsSelectorKind): "plural" | "selectordinal" | "select" {
  if (kind === "plural") return "plural";
  if (kind === "ordinal") return "selectordinal";
  return "select";
}

/**
 * Name of the variable that `#` stands for: the last plural/ordinal selector,
 * which import nests innermost. Other plural variables need `{name}`, because
 * `#` would read as this one.
 */
function octothorpeVarName(parsedSwitch: ParsedPgsSwitch): string | undefined {
  return parsedSwitch.findLast(
    ({ kind }) => kind === "plural" || kind === "ordinal"
  )?.name;
}

/**
 * Converts an MF2 segment pattern into an ICU MF1 case body.
 * `hashVar` becomes `#`; other vars become `{name}`. A typed
 * placeholder keeps its type and style: `{name, date, short}`.
 * Returns null if the body is not an MF2 pattern or has a part MF1 can't express.
 */
function mf2BodyToMf1(body: string, hashVar: string | undefined): string | null {
  const trimmed = body.trim();
  if (!trimmed) return "";
  try {
    const msg = parseMessage(trimmed);
    if ((msg as { type?: string }).type !== "message") return null;
    return patternPartsToMf1(
      (msg as { pattern: unknown[] }).pattern,
      hashVar
    );
  } catch {
    return null;
  }
}

/** Quoted text as the MF1 parser reads it, or a doubled apostrophe. */
const MF1_QUOTED = /''|'[{}#](?:[^']|'')*'(?!')/g;

/** Whether `body` is valid as the content of a case of the given MF1 type. */
function isMf1CaseBody(body: string, type: "plural" | "select"): boolean {
  // The parser reads a stray `{` as text; it is more likely a broken placeholder.
  const unquoted = body.replace(MF1_QUOTED, "");
  if (unquoted.split("{").length !== unquoted.split("}").length) return false;
  try {
    const tokens = parse(`{x, ${type}, other {${body}}}`);
    const [wrapper] = tokens;
    // A body like `x} few {y` closes the case early and still parses, but then
    // it leaves extra tokens or cases behind.
    return (
      tokens.length === 1 &&
      wrapper?.type === type &&
      wrapper.cases.length === 1
    );
  } catch {
    return false;
  }
}

/**
 * Doubles apostrophes that are plain text in this body but would start quoted
 * text once another case follows, as in `l'{name}`. The text stays the same.
 */
function doubleLoneApostrophes(body: string): string {
  return body.replace(
    /''|'[{}#](?:[^']|'')*'(?!')|'(?=[{}#]|$)/g,
    (match) => (match === "'" ? "''" : match)
  );
}

/**
 * Rewrites MF2 `{$name}` as MF1. Apostrophes don't quote in MF2, so the one in
 * `l'{$name}` is kept as text; only an exact `'{$name}'` is left as MF1 quoting.
 */
function mf2VariablesToMf1(body: string, hashVar: string | undefined): string {
  return body.replace(
    /''|'\{\s*\$\w+\s*\}'(?!')|('?)\{\s*\$([A-Za-z_]\w*)\s*\}|'[{}#](?:[^']|'')*'(?!')/g,
    (match, apostrophe?: string, name?: string) => {
      if (!name) return match;
      const placeholder = name === hashVar ? "#" : `{${name}}`;
      return (apostrophe ? "''" : "") + placeholder;
    }
  );
}

/** Rewrites MF2 `\{` and `\}` as MF1 quoted text. */
function mf2EscapedBracesToMf1(body: string): string {
  return body.replace(/(?:\\[{}])+/g, (match) =>
    escapeIcuLiteral(match.replace(/\\/g, ""))
  );
}

/**
 * Converts a translated segment into an ICU MF1 case body. Valid MF1 is kept as
 * written, so placeholders, formats and quoting survive. MF2-style `{$name}` and
 * `\{` are also accepted. Returns null if the body can't be read either way.
 */
function importedBodyToMf1(body: string, hashVar: string | undefined): string | null {
  // Quoting differs: `'#'` is only special inside a plural.
  const type = hashVar ? "plural" : "select";
  const mf1 = mf2VariablesToMf1(body.trim(), hashVar);
  for (const candidate of [mf1, mf2EscapedBracesToMf1(mf1)]) {
    const safe = doubleLoneApostrophes(candidate);
    if (isMf1CaseBody(safe, type)) return safe;
  }
  return null;
}

/** Returns null if a part can't be expressed in MF1, so callers never lose it silently. */
function patternPartsToMf1(
  pattern: unknown[],
  hashVar: string | undefined
): string | null {
  let out = "";
  for (const part of pattern) {
    if (typeof part === "string") {
      out += escapeIcuLiteral(part);
      continue;
    }
    if (!part || typeof part !== "object") return null;
    const expr = part as {
      type?: string;
      arg?: { type?: string; name?: string };
      functionRef?: unknown;
      attributes?: Record<string, unknown>;
    };
    if (expr.type === "expression" && expr.arg?.type === "variable" && expr.arg.name) {
      const name = expr.arg.name;
      if (expr.functionRef) {
        // mf1ToMessageData keeps the original MF1 type and style as attributes.
        const argType = literalValue(expr.attributes?.["mf1:argType"]);
        if (!argType) return null;
        const argStyle = literalValue(expr.attributes?.["mf1:argStyle"]);
        out += `{${[name, argType, ...(argStyle ? [argStyle] : [])].join(", ")}}`;
      } else {
        out += name === hashVar ? "#" : `{${name}}`;
      }
      continue;
    }
    return null;
  }
  return out;
}

function literalValue(node: unknown): string | undefined {
  const literal = node as { type?: string; value?: string } | undefined;
  return literal?.type === "literal" ? literal.value : undefined;
}

/** Escape `{` / `}` in literal ICU text (leave `#` as-is for translators). */
function escapeIcuLiteral(s: string): string {
  // Quote neighboring braces together: inside quotes `''` is an apostrophe, so
  // `}}` written as `'}''}'` would read as `}'}`.
  return s.replace(/'/g, "''").replace(/[{}](?:['{}]*[{}])?/g, "'$&'");
}

type CaseTree = Map<string, CaseTree | string>;

function insertCase(
  tree: CaseTree,
  tokens: string[],
  body: string,
  depth: number
): boolean {
  if (tokens.length === 0) return false;
  const token = tokens[depth];
  if (token === undefined) return false;

  if (depth === tokens.length - 1) {
    tree.set(token, body);
    return true;
  }

  let child = tree.get(token);
  if (typeof child === "string") return false;
  if (!child) {
    child = new Map();
    tree.set(token, child);
  }
  return insertCase(child, tokens, body, depth + 1);
}

function serializeCaseTree(
  tree: CaseTree,
  parsedSwitch: ParsedPgsSwitch,
  depth: number
): string | null {
  const item = parsedSwitch[depth];
  if (!item) return null;
  const icuType = kindToIcuType(item.kind);
  const parts: string[] = [];

  for (const [key, child] of tree) {
    let content: string;
    if (typeof child === "string") {
      content = child;
    } else {
      const nested = serializeCaseTree(
        child,
        parsedSwitch,
        depth + 1
      );
      if (nested == null) return null;
      content = nested;
    }
    parts.push(`${key} {${content}}`);
  }

  if (parts.length === 0) return null;
  return `{${item.name}, ${icuType}, ${parts.join(" ")}}`;
}

/**
 * Builds an ICU MessageFormat 1 string from PGS `pgs:switch` and segment bodies.
 * Multi-selector switches are nested as ICU select/plural trees.
 * `onInvalid` receives each segment whose body cannot be read as MF1; the body
 * is then kept as literal text.
 */
export function pgsImportToMf1Message(
  switchAttr: string,
  segments: PgsSegmentImport[],
  onInvalid: (segment: PgsSegmentImport) => void = () => {}
): string | null {
  const parsedSwitch = parsePgsSwitch(switchAttr);
  if (!parsedSwitch || parsedSwitch.length === 0) return null;
  const n = parsedSwitch.length;
  if (segments.length === 0) return null;

  const hashVar = octothorpeVarName(parsedSwitch);
  const tree: CaseTree = new Map();

  for (const seg of segments) {
    const tokens = seg.caseAttr.trim().split(/\s+/).filter(Boolean);
    if (tokens.length !== n) return null;
    let body = importedBodyToMf1(seg.body, hashVar);
    if (body == null) {
      onInvalid(seg);
      body = escapeIcuLiteral(seg.body.trim());
    }
    if (!insertCase(tree, tokens, body, 0)) return null;
  }

  return serializeCaseTree(tree, parsedSwitch, 0);
}
