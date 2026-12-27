import { describe, expect, test, vi } from "vitest";
import { mf1ToMessage } from "@messageformat/icu-messageformat-1";
import { parse } from "@messageformat/parser";
import {
  mf1MessageToPgsExport,
  pgsImportToMf1Message,
} from "../lib/pgs-mf1.js";

describe("pgs-mf1", () => {
  test("export plural message to PGS segments", () => {
    const src = "{count, plural, one {# file} other {# files}}";
    const exp = mf1MessageToPgsExport(src);
    expect(exp).not.toBeNull();
    expect(exp!.switchAttr).toBe("plural:count");
    expect(exp!.segments).toHaveLength(2);
    expect(exp!.segments[0]!.caseAttr).toBe("one");
    expect(exp!.segments[1]!.caseAttr).toBe("other");
    expect(exp!.segments[0]!.sourcePattern).toBe("# file");
    expect(exp!.segments[1]!.sourcePattern).toBe("# files");
  });

  test("export selectordinal uses ordinal switch", () => {
    const src =
      "{p, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}";
    const exp = mf1MessageToPgsExport(src);
    expect(exp).not.toBeNull();
    expect(exp!.switchAttr).toBe("ordinal:p");
  });

  test("export select with gender-like keys maps to gender", () => {
    // After MF1→MF2 lift, string selectors with gender keys classify as gender.
    // ICU male/female map to literal keys; gender classification uses feminine/masculine.
    const src =
      "{g, select, feminine {Her party} masculine {His party} other {Their party}}";
    const exp = mf1MessageToPgsExport(src);
    expect(exp).not.toBeNull();
    expect(exp!.switchAttr).toBe("gender:g");
    expect(exp!.segments.map((s) => s.caseAttr)).toEqual([
      "feminine",
      "masculine",
      "other",
    ]);
  });

  test("export select with non-gender keys maps to select", () => {
    const src =
      "{color, select, red {Red} blue {Blue} other {Other}}";
    const exp = mf1MessageToPgsExport(src);
    expect(exp).not.toBeNull();
    expect(exp!.switchAttr).toBe("select:color");
  });

  test("returns null for plain text and simple placeholders", () => {
    expect(mf1MessageToPgsExport("Hello")).toBeNull();
    expect(mf1MessageToPgsExport("Hello {name}")).toBeNull();
  });

  test("returns null for malformed MF1", () => {
    expect(mf1MessageToPgsExport("{count, plural, one {")).toBeNull();
  });

  test("import returns null for empty segments or bad switch", () => {
    expect(pgsImportToMf1Message("", [])).toBeNull();
    expect(pgsImportToMf1Message("plural:n", [])).toBeNull();
    expect(
      pgsImportToMf1Message("plural:n", [{ caseAttr: "one two", body: "x" }])
    ).toBeNull();
  });

  test("round-trip plural via PGS import", () => {
    const src = "{count, plural, one {one file} other {# files}}";
    const exp = mf1MessageToPgsExport(src);
    expect(exp).not.toBeNull();
    const back = pgsImportToMf1Message(
      exp!.switchAttr,
      exp!.segments.map((s) => ({
        caseAttr: s.caseAttr,
        body: s.sourcePattern,
      }))
    );
    expect(back).not.toBeNull();
    // Structural ICU equivalence: same arg, type, and case keys.
    expect(back).toMatch(/\{count,\s*plural,/);
    expect(back).toMatch(/\bone\s*\{/);
    expect(back).toMatch(/\bother\s*\{/);
  });

  test("import reconstructs selectordinal", () => {
    const back = pgsImportToMf1Message("ordinal:n", [
      { caseAttr: "one", body: "1st" },
      { caseAttr: "other", body: "nth" },
    ]);
    expect(back).not.toBeNull();
    expect(back).toMatch(/\{n,\s*selectordinal,/);
    expect(back).toContain("one {1st}");
    expect(back).toContain("other {nth}");
  });

  test("import nests multi-selector switches", () => {
    const back = pgsImportToMf1Message("gender:g plural:n", [
      { caseAttr: "feminine one", body: "She has one" },
      { caseAttr: "feminine other", body: "She has many" },
      { caseAttr: "other one", body: "They have one" },
      { caseAttr: "other other", body: "They have many" },
    ]);
    expect(back).not.toBeNull();
    expect(back).toMatch(/\{g,\s*select,/);
    expect(back).toMatch(/\{n,\s*plural,/);
  });

  test("import preserves backslash sequences in segment bodies through JSON.parse", () => {
    const body = "tab:\\t nl:\\n slash:\\\\";
    const back = pgsImportToMf1Message("plural:n", [
      { caseAttr: "one", body },
      { caseAttr: "other", body },
    ]);
    expect(back).not.toBeNull();
    expect(back).toContain("\\t");
    expect(back).toContain("\\n");
    expect(back).toContain("\\\\");
    const parsed = JSON.parse(JSON.stringify({ value: back })) as { value: string };
    expect(parsed.value).toBe(back);
  });

  describe("messages with several plural variables (#85)", () => {
    test.each([
      ["{a, plural, other {# in {b, plural, other {# boxes}}}}", "{a} in # boxes"],
      ["{a, plural, other {{b, plural, other {{a} of #}}}}", "{a} of #"],
      ["{a, plural, other {{b, selectordinal, other {{a}: #th}}}}", "{a}: #th"],
      ["{a, plural, other {# files}} in {b, plural, other {# folders}}", "{a} files in # folders"],
      // Only one plural variable: still written as #.
      ["{a, plural, other {{g, select, other {{a} or #}}}}", "# or #"],
      ["{g, select, other {{a, plural, other {# files}}}}", "# files"],
    ])("%s keeps its numbers after export and import", (src, segment) => {
      const exp = mf1MessageToPgsExport(src)!;
      expect(exp.segments.map((s) => s.sourcePattern)).toEqual([segment]);

      const back = pgsImportToMf1Message(
        exp.switchAttr,
        exp.segments.map((s) => ({ caseAttr: s.caseAttr, body: s.sourcePattern }))
      )!;
      const format = (mf1: string) => mf1ToMessage("en", mf1).format({ a: 3000, b: 5, g: "x" });
      expect(format(back)).toBe(format(src));
    });

    test("import writes {$name} as # only for the innermost plural variable", () => {
      expect(
        pgsImportToMf1Message("plural:a plural:b", [
          { caseAttr: "other other", body: "{$a} in {$b} boxes" },
        ])
      ).toBe("{a, plural, other {{b, plural, other {{a} in # boxes}}}}");
    });
  });

  describe("typed placeholders keep their format on export (#82)", () => {
    const placeholders = [
      "{d, date}",
      "{d, date, short}",
      "{d, date, ::yMMMd}",
      "{d, time, short}",
      "{n, number}",
      "{n, number, percent}",
      "{n, number, ::currency/EUR}",
      "{n, spellout}",
    ];

    test.each(placeholders)("%s in a plural and in a select", (placeholder) => {
      const cases = `one {{name}: ${placeholder}} other {{name}, ${placeholder}}`;
      const bodies = [`{name}: ${placeholder}`, `{name}, ${placeholder}`];
      for (const src of [`{count, plural, ${cases}}`, `{kind, select, ${cases}}`]) {
        const exp = mf1MessageToPgsExport(src)!;
        expect(exp.segments.map((s) => s.sourcePattern)).toEqual(bodies);
        const back = pgsImportToMf1Message(
          exp.switchAttr,
          exp.segments.map((s) => ({ caseAttr: s.caseAttr, body: s.sourcePattern }))
        );
        expect(back).toBe(src);
      }
    });

    test("a formatted plural variable keeps its format; a plain one is still #", () => {
      const exp = mf1MessageToPgsExport("{n, plural, other {{n, number, percent} {n} #}}");
      expect(exp!.segments[0]!.sourcePattern).toBe("{n, number, percent} # #");
    });
  });

  describe("segment bodies are read as MF1 on import (#81)", () => {
    const roundTrip = (src: string, onInvalid?: () => void) => {
      const exp = mf1MessageToPgsExport(src)!;
      return pgsImportToMf1Message(
        exp.switchAttr,
        exp.segments.map((s) => ({ caseAttr: s.caseAttr, body: s.sourcePattern })),
        onInvalid
      );
    };

    test.each([
      "{count, plural, one {{name} has # item} other {{name} has # items}}",
      "{n, selectordinal, one {{name} is #st} other {{name} is #th}}",
      "{g, select, male {{name} left his bag} other {{name} left their bag}}",
      "{n, plural, one {it''s '{'one'}'} other {they''re #}}",
    ])("round-trips %s unchanged", (src) => {
      const onInvalid = vi.fn();
      expect(roundTrip(src, onInvalid)).toBe(src);
      expect(onInvalid).not.toHaveBeenCalled();
    });

    test("keeps a typed placeholder in a segment", () => {
      expect(
        pgsImportToMf1Message("plural:n", [
          { caseAttr: "other", body: "# items, {d, date, short}" },
        ])
      ).toBe("{n, plural, other {# items, {d, date, short}}}");
    });

    test("accepts {$name} beside MF1 placeholders, but not inside quotes", () => {
      const onInvalid = vi.fn();
      expect(
        pgsImportToMf1Message(
          "plural:n",
          [{ caseAttr: "other", body: "{$n} {$a} {b} '{$c}'" }],
          onInvalid
        )
      ).toBe("{n, plural, other {# {a} {b} '{$c}'}}");
      expect(onInvalid).not.toHaveBeenCalled();
    });

    test("a trailing apostrophe does not quote the brace that closes the case", () => {
      expect(
        pgsImportToMf1Message("plural:n", [
          { caseAttr: "one", body: "the dogs'" },
          { caseAttr: "other", body: "end '{'" },
        ])
      ).toBe("{n, plural, one {the dogs''} other {end '{'}}");
    });

    test.each(["{name}", "{$name}"])(
      "an apostrophe before %s stays text when several cases have one",
      (placeholder) => {
        const body = `l'${placeholder}`;
        const result = pgsImportToMf1Message("plural:n", [
          { caseAttr: "one", body },
          { caseAttr: "other", body },
        ]);
        expect(result).toBe("{n, plural, one {l''{name}} other {l''{name}}}");
      }
    );

    test("apostrophes before two {$name} placeholders do not quote the text between", () => {
      expect(
        pgsImportToMf1Message("select:g", [
          { caseAttr: "other", body: "l'{$a} d'{$b}" },
        ])
      ).toBe("{g, select, other {l''{a} d''{b}}}");
    });

    test("reports quoted text the MF1 parser rejects in a select", () => {
      const onInvalid = vi.fn();
      const segment = { caseAttr: "other", body: "'#{'" };
      const result = pgsImportToMf1Message("select:g", [segment], onInvalid);
      expect(onInvalid).toHaveBeenCalledWith(segment);
      expect(() => parse(result!)).not.toThrow();
    });

    test("writes MF2-escaped braces as quoted MF1 text", () => {
      expect(
        pgsImportToMf1Message("select:g", [{ caseAttr: "other", body: "\\{\\{ {$a} \\}" }])
      ).toBe("{g, select, other {'{{' {a} '}'}}");
    });

    test.each(["{{a}}", "}}", "{'{ it's", "{}'", "a {"])(
      "invalid segment %j reads back as the same literal text",
      (body) => {
        const onInvalid = vi.fn();
        const result = pgsImportToMf1Message(
          "select:g",
          [{ caseAttr: "one", body }, { caseAttr: "other", body: "x" }],
          onInvalid
        );
        expect(onInvalid).toHaveBeenCalledTimes(1);
        expect(parse(result!)).toMatchObject([
          { cases: [{ tokens: [{ type: "content", value: body }] }, { tokens: [{ value: "x" }] }] },
        ]);
      }
    );
  });

  describe("edge cases", () => {
    test("import rejects an empty segment list and case/switch arity mismatches", () => {
      expect(pgsImportToMf1Message("plural:n", [])).toBeNull();
      expect(
        pgsImportToMf1Message("plural:n", [{ caseAttr: "one other", body: "x" }])
      ).toBeNull();
    });

    test("import keeps an empty case body empty", () => {
      expect(
        pgsImportToMf1Message("plural:n", [
          { caseAttr: "one", body: "   " },
          { caseAttr: "other", body: "# items" },
        ])
      ).toBe("{n, plural, one {} other {# items}}");
    });

    test("import escapes a case body that is itself an MF2 .match message", () => {
      const body = ".input {$a :string} .match $a * {{x}}";
      const result = pgsImportToMf1Message("select:g", [{ caseAttr: "other", body }]);
      // Treated as literal text: ICU braces are quoted so they stay literal.
      expect(result).toContain("'{'$a :string'}'");
    });

    test.each(["a {|lit|} b", "{user-name}", "{d, date, short", "a } b", "x} few {y"])(
      "import reports %j and keeps it as literal text",
      (body) => {
        const onInvalid = vi.fn();
        const segment = { caseAttr: "other", body };
        const literal = body.replace(/[{}]/g, "'$&'");
        expect(pgsImportToMf1Message("select:g", [segment], onInvalid)).toBe(
          `{g, select, other {${literal}}}`
        );
        expect(onInvalid.mock.calls).toEqual([[segment]]);
      }
    );

    test("import writes non-plural variables as {name} and plural variables as #", () => {
      expect(
        pgsImportToMf1Message("plural:n", [
          { caseAttr: "other", body: "{$n} for {$name}" },
        ])
      ).toBe("{n, plural, other {# for {name}}}");
    });
  });
});
