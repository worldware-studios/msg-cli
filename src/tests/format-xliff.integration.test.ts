import { describe, expect, test } from "vitest";
import { MsgProject, MsgResource } from "@worldware/msg";
import {
  serializeResourceGroupsToXliff,
  type ResourceGroup,
} from "../lib/export-helpers.js";
import {
  extractResourceFromXliffFile,
  parseXliff20,
} from "../lib/import-helpers.js";

/** Creates a project with optional format and zh target locale for import. */
function createProject(
  name: string,
  opts?: { format?: "NONE" | "MF1" | "MF2" }
) {
  return MsgProject.create({
    project: { name, ...(opts?.format ? { format: opts.format } : {}) },
    locales: {
      sourceLocale: "en",
      pseudoLocale: "en-XA",
      targetLocales: { en: ["en"], zh: ["zh"] },
    },
    loader: async () => ({
      title: "",
      attributes: { lang: "", dir: "", dnt: false },
      messages: [],
    }),
  });
}

/**
 * Turns a monolingual export XLIFF into a bilingual file for import tests:
 * sets trgLang and copies each <source> as <target>.
 */
function toBilingualXliff(xliff: string, trgLang: string): string {
  let out = xliff.replace(
    /<xliff([^>]*?)>/,
    (match, attrs: string) => {
      if (/\btrgLang=/.test(attrs)) {
        return match.replace(/trgLang="[^"]*"/, `trgLang="${trgLang}"`);
      }
      return `<xliff${attrs} trgLang="${trgLang}">`;
    }
  );
  out = out.replace(
    /<file([^>]*?)>/,
    (match, attrs: string) => {
      if (/\btrgLang=/.test(attrs)) return match;
      return `<file${attrs} trgLang="${trgLang}">`;
    }
  );
  out = out.replace(
    /<source>([\s\S]*?)<\/source>/g,
    (_m, body: string) => `<source>${body}</source>\n        <target>${body}</target>`
  );
  return out;
}

describe("format XLIFF integration", () => {
  test("export→import round-trip preserves NONE/MF1/MF2 and MF1 PGS plurals", () => {
    const project = createProject("fmtApp", { format: "MF2" });
    const resource = MsgResource.create(
      {
        title: "Strings",
        attributes: { lang: "en", dir: "ltr", dnt: false },
        messages: [
          {
            key: "raw",
            value: "literal {x}",
            attributes: { format: "NONE" },
          },
          {
            key: "files",
            value: "{count, plural, one {# file} other {# files}}",
            attributes: { format: "MF1" },
          },
          {
            key: "hello",
            value: "Hello {$name}",
            attributes: { format: "MF2" },
          },
        ],
      },
      project
    );

    const groups: ResourceGroup[] = [
      { project: "fmtApp", resources: [resource] },
    ];
    const exported = serializeResourceGroupsToXliff(groups)[0]!.xliff;

    expect(exported).toMatch(/name="raw"[^>]*type="msg:NONE"|type="msg:NONE"[^>]*name="raw"/);
    expect(exported).toMatch(/name="files"[^>]*type="msg:MF1"|type="msg:MF1"[^>]*name="files"/);
    expect(exported).toContain('pgs:switch="plural:count"');
    expect(exported).toContain("# file");
    expect(exported).toContain("# files");
    expect(exported).toMatch(/name="hello"[^>]*type="msg:MF2"|type="msg:MF2"[^>]*name="hello"/);

    const bilingual = toBilingualXliff(exported, "zh");
    const parsed = parseXliff20(bilingual);
    const xliffRoot = (parsed as Record<string, unknown>).xliff as Record<
      string,
      unknown
    >;
    const fileEl = (
      Array.isArray(xliffRoot.file) ? xliffRoot.file[0] : xliffRoot.file
    ) as Record<string, unknown>;

    const imported = extractResourceFromXliffFile(
      fileEl,
      "zh",
      project,
      ["zh"]
    );
    expect(imported).not.toBeNull();
    const data = imported!.getData(true);
    expect(data.messages).toHaveLength(3);

    const byKey = Object.fromEntries(
      (data.messages ?? []).map((m) => [m.key, m])
    );
    expect(byKey.raw!.attributes?.format).toBe("NONE");
    expect(byKey.raw!.value).toBe("literal {x}");

    expect(byKey.files!.attributes?.format).toBe("MF1");
    expect(byKey.files!.value).toMatch(/\{count,\s*plural,/);
    expect(byKey.files!.value).toContain("# file");
    expect(byKey.files!.value).toContain("# files");

    expect(
      byKey.hello!.attributes?.format === "MF2" ||
        byKey.hello!.attributes?.format === undefined
    ).toBe(true);
    expect(byKey.hello!.value).toContain("Hello");
  });

  test("export→import round-trip keeps placeholders in MF1 plurals and selects (#81, #82, #85)", () => {
    const project = createProject("mf1App", { format: "MF1" });
    const values: Record<string, string> = {
      cart: "{count, plural, one {{name} has # item} other {{name} has # items}}",
      due: "{count, plural, one {# item, {d, date, short}} other {# items, {d, date, short}}}",
      nested: "{a, plural, other {{b, plural, one {{a} in # box} other {{a} in # boxes}}}}",
      bag: "{g, select, male {{name} left his bag} other {{name} left their bag}}",
      quotes: "{count, plural, one {it''s l''{name}} other {they''re l''{name}}}",
    };
    const resource = MsgResource.create(
      {
        title: "Strings",
        attributes: { lang: "en", dir: "ltr", dnt: false },
        messages: Object.entries(values).map(([key, value]) => ({ key, value })),
      },
      project
    );
    const exported = serializeResourceGroupsToXliff([
      { project: "mf1App", resources: [resource] },
    ])[0]!.xliff;
    const parsed = parseXliff20(toBilingualXliff(exported, "zh")) as Record<string, unknown>;
    const root = parsed.xliff as Record<string, unknown>;
    const file = (Array.isArray(root.file) ? root.file[0] : root.file) as Record<string, unknown>;

    const imported = extractResourceFromXliffFile(file, "zh", project, ["zh"])!;

    for (const [key, value] of Object.entries(values)) {
      expect(imported.get(key)?.value).toBe(value);
    }
  });

  test("export→import round-trip keeps significant whitespace (#62)", () => {
    const project = createProject("wsApp");
    const values: Record<string, string> = {
      trailing: "Total: ",
      leading: "  indented",
      multiline: "line1\n  line2\n",
      crlf: "line1\r\nline2",
      cr: "a\rb",
      tabbed: "a\tb",
      spaces: "a   b",
      only: " ",
      nbsp: "Prix\u00A0:\u00A0",
      plain: "Hello world",
    };
    const resource = MsgResource.create(
      {
        title: "Strings",
        attributes: { lang: "en", dir: "ltr", dnt: false },
        messages: [
          ...Object.entries(values).map(([key, value]) => ({
            key,
            value,
            attributes: { format: "NONE" as const },
          })),
          {
            key: "items",
            value: ".input {$n :number}\n.match $n\none {{{$n} item }}\n* {{{$n} items }}",
            attributes: { format: "MF2" as const },
          },
        ],
      },
      project
    );
    const exported = serializeResourceGroupsToXliff([{ project: "wsApp", resources: [resource] }])[0]!.xliff;
    const xliffRoot = (parseXliff20(toBilingualXliff(exported, "zh")) as Record<string, unknown>)
      .xliff as Record<string, unknown>;
    const imported = extractResourceFromXliffFile(
      xliffRoot.file as Record<string, unknown>,
      "zh",
      project,
      ["zh"]
    );
    const byKey = Object.fromEntries(imported!.getData(true).messages!.map((m) => [m.key, m.value]));

    expect(Object.fromEntries(Object.keys(values).map((k) => [k, byKey[k]]))).toEqual(values);
    expect(byKey.items).toContain("one {{{$n} item }}");
    expect(byKey.items).toContain("* {{{$n} items }}");
  });

  test("MF2 .match export→import round-trip via PGS", () => {
    const project = createProject("mf2App");
    const pluralSrc = `.input {$n :number}
.match $n
one {{One item}}
* {{{$n} items}}`;
    const resource = MsgResource.create(
      {
        title: "R",
        attributes: { lang: "en", dir: "ltr", dnt: false },
        messages: [{ key: "items", value: pluralSrc }],
      },
      project
    );

    const exported = serializeResourceGroupsToXliff([
      { project: "mf2App", resources: [resource] },
    ])[0]!.xliff;
    expect(exported).toContain('type="msg:MF2"');
    expect(exported).toContain('pgs:switch="plural:n"');

    const bilingual = toBilingualXliff(exported, "zh");
    const parsed = parseXliff20(bilingual);
    const xliffRoot = (parsed as Record<string, unknown>).xliff as Record<
      string,
      unknown
    >;
    const fileEl = (
      Array.isArray(xliffRoot.file) ? xliffRoot.file[0] : xliffRoot.file
    ) as Record<string, unknown>;

    const imported = extractResourceFromXliffFile(
      fileEl,
      "zh",
      project,
      ["zh"]
    );
    expect(imported).not.toBeNull();
    const msg = imported!.getData(true).messages![0]!;
    expect(msg.value).toMatch(/\.match/);
    expect(msg.value).toContain("One item");
  });

  test("backslash sequences survive export→import JSON round-trip", () => {
    const expected = "Hello \\{name\\} tab:\\t nl:\\n slash:\\\\";
    const project = createProject("escApp", { format: "NONE" });
    const resource = MsgResource.create(
      {
        title: "R",
        attributes: { lang: "en", dir: "ltr", dnt: false },
        messages: [{ key: "esc", value: expected, attributes: { format: "NONE" } }],
      },
      project
    );

    const exported = serializeResourceGroupsToXliff([
      { project: "escApp", resources: [resource] },
    ])[0]!.xliff;
    expect(exported).toContain("\\{name\\}");

    const bilingual = toBilingualXliff(exported, "zh");
    const parsed = parseXliff20(bilingual);
    const xliffRoot = (parsed as Record<string, unknown>).xliff as Record<
      string,
      unknown
    >;
    const fileEl = (
      Array.isArray(xliffRoot.file) ? xliffRoot.file[0] : xliffRoot.file
    ) as Record<string, unknown>;

    const imported = extractResourceFromXliffFile(fileEl, "zh", project, ["zh"]);
    expect(imported).not.toBeNull();
    expect(imported!.get("esc")?.value).toBe(expected);
    const json = JSON.parse(imported!.toJSON(true)) as {
      messages: { value: string }[];
    };
    expect(json.messages[0]!.value).toBe(expected);
  });
});
