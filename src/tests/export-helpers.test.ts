import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "fs";
import { join, dirname } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { pathToFileURL } from "url";
import { MsgProject, MsgResource, type MsgNote } from "@worldware/msg";
import {
  findMsgResourceFilePaths,
  importMsgResourcesFromPaths,
  groupResourcesByProject,
  filterResourceGroupsByProject,
  serializeResourceGroupsToXliff,
  writeXliffFiles,
  type ResourceGroup,
} from "../lib/export-helpers.js";
import { generateMsgResourceContent } from "../lib/create-resource-helpers.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_MSG = join(__dirname, "fixtures", "msg-files");
const FIXTURES_MSG_INVALID = join(__dirname, "fixtures", "msg-files-invalid");

/** Creates a minimal MsgProject for use in tests. */
function createTestProject(
  name: string,
  opts?: { format?: "NONE" | "MF1" | "MF2" }
) {
  return MsgProject.create({
    project: { name, ...(opts?.format ? { format: opts.format } : {}) },
    locales: {
      sourceLocale: "en",
      pseudoLocale: "en-XA",
      targetLocales: { en: ["en"] },
    },
    loader: async () => ({
      title: "",
      attributes: { lang: "", dir: "", dnt: false },
      messages: [],
    }),
  });
}


/** Creates a minimal MsgResource for use in tests. */
function createTestResource(
  title: string,
  projectName: string,
  messages: {
    key: string;
    value: string;
    attributes?: { dnt?: boolean; dir?: string; format?: "NONE" | "MF1" | "MF2" };
    notes?: MsgNote[];
  }[] = [],
  resourceOpts?: {
    attributes?: {
      lang?: string;
      dir?: string;
      dnt?: boolean;
      format?: "NONE" | "MF1" | "MF2";
    };
    notes?: MsgNote[];
    projectFormat?: "NONE" | "MF1" | "MF2";
  }
) {
  const project = createTestProject(projectName, {
    format: resourceOpts?.projectFormat,
  });
  const data = {
    title,
    attributes: { lang: "en", dir: "ltr", dnt: false, ...resourceOpts?.attributes },
    notes: resourceOpts?.notes,
    messages: messages.map((m) => ({
      key: m.key,
      value: m.value,
      attributes: m.attributes,
      notes: m.notes,
    })),
  };
  return MsgResource.create(data, project);
}

describe("export-helpers", () => {
  describe("findMsgResourceFilePaths", () => {
    let tmp: string;

    beforeEach(() => {
      tmp = join(tmpdir(), `msg-export-find-${Date.now()}`);
      mkdirSync(tmp, { recursive: true });
    });

    afterEach(() => {
      rmSync(tmp, { recursive: true, force: true });
    });

    test("returns empty array when directory is empty", async () => {
      const result = await findMsgResourceFilePaths(tmp);
      expect(result).toEqual([]);
    });

    test("returns paths for .msg.js and .msg.ts files in root", async () => {
      writeFileSync(join(tmp, "a.msg.js"), "");
      writeFileSync(join(tmp, "b.msg.ts"), "");
      const result = await findMsgResourceFilePaths(tmp);
      expect(result).toHaveLength(2);
      expect(result.map((p) => p.replace(tmp, ""))).toContain("/a.msg.js");
      expect(result.map((p) => p.replace(tmp, ""))).toContain("/b.msg.ts");
    });

    test("ignores plain .js and .ts files", async () => {
      writeFileSync(join(tmp, "plain.js"), "");
      writeFileSync(join(tmp, "plain.ts"), "");
      const result = await findMsgResourceFilePaths(tmp);
      expect(result).toHaveLength(0);
    });

    test("recursively finds files in nested directories", async () => {
      mkdirSync(join(tmp, "sub"), { recursive: true });
      mkdirSync(join(tmp, "sub", "deep"), { recursive: true });
      writeFileSync(join(tmp, "root.msg.js"), "");
      writeFileSync(join(tmp, "sub", "nested.msg.ts"), "");
      writeFileSync(join(tmp, "sub", "deep", "deep.msg.js"), "");
      const result = await findMsgResourceFilePaths(tmp);
      expect(result).toHaveLength(3);
      expect(result.some((p) => p.endsWith("root.msg.js"))).toBe(true);
      expect(result.some((p) => p.endsWith("nested.msg.ts"))).toBe(true);
      expect(result.some((p) => p.endsWith("deep.msg.js"))).toBe(true);
    });

    test("with fixtures dir returns all .msg. file paths", async () => {
      const result = await findMsgResourceFilePaths(FIXTURES_MSG);
      expect(result.length).toBeGreaterThanOrEqual(3);
      expect(result.some((p) => p.endsWith("Example.msg.ts"))).toBe(true);
      expect(result.some((p) => p.endsWith("Other.msg.js"))).toBe(true);
      expect(result.some((p) => p.endsWith("Nested.msg.ts"))).toBe(true);
      expect(result.some((p) => p.endsWith("Deep.msg.js"))).toBe(true);
    });

    test("rejects when directory does not exist", async () => {
      const badDir = join(tmp, "nonexistent");
      await expect(findMsgResourceFilePaths(badDir)).rejects.toThrow();
    });
  });

  describe("importMsgResourcesFromPaths", () => {
    test("returns array of MsgResource when given valid fixture paths", async () => {
      const paths = await findMsgResourceFilePaths(FIXTURES_MSG);
      const firstPath = paths.find((p) => p.endsWith("Example.msg.ts")) ?? paths[0];
      const result = await importMsgResourcesFromPaths([firstPath]);
      expect(result).toHaveLength(1);
      expect(result[0]).toBeInstanceOf(MsgResource);
      expect(result[0].title).toBe("Example");
      expect(result[0].getProject().project.name).toBe("test");
    });

    test("throws when file does not export valid MsgResource", async () => {
      const invalidPath = join(FIXTURES_MSG_INVALID, "Invalid.msg.ts");
      await expect(
        importMsgResourcesFromPaths([invalidPath])
      ).rejects.toThrow(/MsgResource|no valid export|Failed to import/);
    });

    test("returns multiple resources when given multiple paths", async () => {
      const paths = await findMsgResourceFilePaths(FIXTURES_MSG);
      const twoPaths = paths.slice(0, 2);
      const result = await importMsgResourcesFromPaths(twoPaths);
      expect(result).toHaveLength(2);
    });

    test("imports MsgResource from named resource export (create resource shape)", async () => {
      const tmp = join(tmpdir(), `msg-named-resource-${Date.now()}`);
      mkdirSync(tmp, { recursive: true });
      const cliRoot = join(__dirname, "..", "..");
      try {
        const { symlinkSync } = await import("fs");
        try {
          const target = join(cliRoot, "node_modules");
          if (existsSync(target)) {
            symlinkSync(target, join(tmp, "node_modules"), "dir");
          }
        } catch {
          // Skip if symlink fails (e.g. sandbox)
        }

        writeFileSync(
          join(tmp, "Named.msg.js"),
          `const { MsgProject, MsgResource, getLang } = require('@worldware/msg');
const project = MsgProject.create({
  project: { name: 'namedProj' },
  locales: {
    sourceLocale: 'en',
    pseudoLocale: 'en-XA',
    targetLocales: { en: ['en'] },
  },
  loader: async () => ({
    title: '',
    attributes: { lang: '', dir: '', dnt: false },
    messages: [],
  }),
});
const resource = MsgResource.create({
  title: 'Named',
  attributes: { lang: 'en', dir: 'ltr' },
  notes: [{ type: 'DESCRIPTION', content: 'This is the Named resource.' }],
}, project);
resource.add('sampleKey', 'Sample value.', {}, [
  { type: 'DESCRIPTION', content: 'This is first message.' },
]);
async function getMessages() {
  return await resource.getTranslation(getLang());
}
module.exports = { resource, getMessages };
`,
          "utf-8"
        );

        const result = await importMsgResourcesFromPaths([
          join(tmp, "Named.msg.js"),
        ]);
        expect(result).toHaveLength(1);
        expect(result[0].title).toBe("Named");
        expect(result[0].getProject().project.name).toBe("namedProj");
        expect(
          result[0].getData().messages?.some((m) => m.key === "sampleKey")
        ).toBe(true);

        const { createRequire } = await import("module");
        const req = createRequire(join(tmp, "Named.msg.js"));
        const mod = req(join(tmp, "Named.msg.js")) as {
          getMessages: () => Promise<MsgResource>;
        };
        const translated = await mod.getMessages();
        expect(translated.title).toBe("Named");
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });

    // Typed resources (messages passed to create() with a const assertion)
    // must still be found by the duck-type check and keep all their data.
    test.each([
      { isEsm: true, label: "ESM" },
      { isEsm: false, label: "CJS" },
    ])(
      "imports a typed resource generated by create resource ($label)",
      async ({ isEsm }) => {
        const tmp = mkdtempSync(
          join(tmpdir(), `msg-typed-resource-${isEsm ? "esm" : "cjs"}-`)
        );
        const projectsDir = join(tmp, "i18n", "projects");
        const resourcesDir = join(tmp, "i18n", "resources");
        mkdirSync(projectsDir, { recursive: true });
        mkdirSync(resourcesDir, { recursive: true });
        try {
          const cliRoot = join(__dirname, "..", "..");
          symlinkSync(join(cliRoot, "node_modules"), join(tmp, "node_modules"), "dir");
          writeFileSync(
            join(tmp, "package.json"),
            JSON.stringify({
              name: "typed-app",
              ...(isEsm ? { type: "module" } : {}),
              imports: { "#i18n/*": "./i18n/*" },
            })
          );
          const exportKeyword = isEsm ? "export default" : "module.exports =";
          const importLine = isEsm
            ? "import { MsgProject } from '@worldware/msg';"
            : "const { MsgProject } = require('@worldware/msg');";
          writeFileSync(
            join(projectsDir, "Main.js"),
            `${importLine}
${exportKeyword} MsgProject.create({
  project: { name: 'Main' },
  locales: { sourceLocale: 'en', pseudoLocale: 'en-XA', targetLocales: { en: ['en'] } },
  loader: async () => ({ title: '', attributes: { lang: '', dir: '' }, messages: [] }),
});
`
          );
          const resourcePath = join(resourcesDir, "Messages.msg.js");
          writeFileSync(
            resourcePath,
            generateMsgResourceContent({
              title: "Messages",
              projectName: "Main",
              sourceLocale: "en",
              dir: "ltr",
              format: "MF2",
              isEsm,
            })
          );

          const [resource] = await importMsgResourcesFromPaths([resourcePath]);

          expect(resource?.title).toBe("Messages");
          expect(resource?.getProject().project.name).toBe("Main");
          const messages = resource?.getData().messages ?? [];
          expect(messages.map((m) => m.key)).toEqual(["sampleKey", "sampleKey2"]);
          expect(messages[1]?.attributes?.dnt).toBe(true);
          expect(messages[1]?.notes?.map((n) => n.type)).toEqual([
            "DESCRIPTION",
            "PARAMETERS",
          ]);
        } finally {
          rmSync(tmp, { recursive: true, force: true });
        }
      }
    );
  });

  describe("groupResourcesByProject", () => {
    test("returns empty array when resources is empty", () => {
      const result = groupResourcesByProject([]);
      expect(result).toEqual([]);
    });

    test("groups single resource by project name", () => {
      const res = createTestResource("R1", "myProject", [
        { key: "k1", value: "v1" },
      ]);
      const result = groupResourcesByProject([res]);
      expect(result).toHaveLength(1);
      expect(result[0].project).toBe("myProject");
      expect(result[0].resources).toHaveLength(1);
      expect(result[0].resources[0].title).toBe("R1");
    });

    test("groups multiple resources from same project", () => {
      const r1 = createTestResource("A", "proj");
      const r2 = createTestResource("B", "proj");
      const result = groupResourcesByProject([r1, r2]);
      expect(result).toHaveLength(1);
      expect(result[0].project).toBe("proj");
      expect(result[0].resources).toHaveLength(2);
    });

    test("splits resources from different projects", () => {
      const r1 = createTestResource("A", "projectA");
      const r2 = createTestResource("B", "projectB");
      const r3 = createTestResource("C", "projectA");
      const result = groupResourcesByProject([r1, r2, r3]);
      expect(result).toHaveLength(2);
      const groupA = result.find((g) => g.project === "projectA");
      const groupB = result.find((g) => g.project === "projectB");
      expect(groupA?.resources).toHaveLength(2);
      expect(groupB?.resources).toHaveLength(1);
    });
  });

  describe("filterResourceGroupsByProject", () => {
    test("returns empty when no group matches", () => {
      const groups: ResourceGroup[] = [
        { project: "A", resources: [createTestResource("R", "A")] },
      ];
      const result = filterResourceGroupsByProject(groups, "B");
      expect(result).toEqual([]);
    });

    test("returns only the matching project group", () => {
      const rA = createTestResource("R1", "projectA");
      const rB = createTestResource("R2", "projectB");
      const groups: ResourceGroup[] = [
        { project: "projectA", resources: [rA] },
        { project: "projectB", resources: [rB] },
      ];
      const result = filterResourceGroupsByProject(groups, "projectA");
      expect(result).toHaveLength(1);
      expect(result[0].project).toBe("projectA");
      expect(result[0].resources).toHaveLength(1);
    });

    test("leaves other groups unchanged when not filtering", () => {
      const groups: ResourceGroup[] = [
        { project: "X", resources: [createTestResource("R", "X")] },
      ];
      const result = filterResourceGroupsByProject(groups, "X");
      expect(result).toHaveLength(1);
      expect(result[0].project).toBe("X");
    });
  });

  describe("serializeResourceGroupsToXliff", () => {
    test("returns empty array when groups is empty", () => {
      const result = serializeResourceGroupsToXliff([]);
      expect(result).toEqual([]);
    });

    test("produces valid XLIFF 2.2 with PGS namespace", () => {
      const res = createTestResource("TestRes", "myProj", [
        { key: "hello", value: "Hello" },
      ]);
      const groups: ResourceGroup[] = [
        { project: "myProj", resources: [res] },
      ];
      const result = serializeResourceGroupsToXliff(groups);
      expect(result).toHaveLength(1);
      expect(result[0].project).toBe("myProj");
      const xliff = result[0].xliff;
      expect(xliff).toContain('xmlns="urn:oasis:names:tc:xliff:document:2.2"');
      expect(xliff).toContain('xmlns:pgs="urn:oasis:names:tc:xliff:pgs:1.0"');
      expect(xliff).toContain('version="2.2"');
      expect(xliff).toContain("<source>Hello</source>");
      expect(xliff).toContain("<unit ");
      expect(xliff).toContain("<segment>");
    });

    test("emits PGS multi-segment unit for classifiable .match messages", () => {
      const pluralSrc = `.input {$n :number}
.match $n
one {{One item}}
* {{{$n} items}}`;
      const res = createTestResource("Res", "proj", [
        { key: "itemsCount", value: pluralSrc },
      ]);
      const result = serializeResourceGroupsToXliff([
        { project: "proj", resources: [res] },
      ]);
      const xliff = result[0].xliff;
      expect(xliff).toContain('pgs:switch="plural:n"');
      expect(xliff).toContain('pgs:case="one"');
      expect(xliff).toContain('pgs:case="other"');
      expect(xliff).toMatch(/<segment[^>]*id="[^"]*_s1"/);
      expect(xliff).toMatch(/<segment[^>]*id="[^"]*_s2"/);
    });

    test("includes message key and value in unit/segment", () => {
      const res = createTestResource("R", "P", [
        { key: "msg.key", value: "Message text" },
      ]);
      const result = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ]);
      expect(result[0].xliff).toContain("Message text");
      expect(result[0].xliff).toMatch(/id="[^"]*"/);
    });

    test("merges multiple resources in one group into one XLIFF file", () => {
      const r1 = createTestResource("R1", "same", [
        { key: "a", value: "A" },
      ]);
      const r2 = createTestResource("R2", "same", [
        { key: "b", value: "B" },
      ]);
      const result = serializeResourceGroupsToXliff([
        { project: "same", resources: [r1, r2] },
      ]);
      expect(result).toHaveLength(1);
      expect(result[0].xliff).toContain("<source>A</source>");
      expect(result[0].xliff).toContain("<source>B</source>");
    });

    test("produces one xliff string per group", () => {
      const g1 = {
        project: "P1",
        resources: [createTestResource("R1", "P1")],
      };
      const g2 = {
        project: "P2",
        resources: [createTestResource("R2", "P2")],
      };
      const result = serializeResourceGroupsToXliff([g1, g2]);
      expect(result).toHaveLength(2);
      expect(result[0].project).toBe("P1");
      expect(result[1].project).toBe("P2");
    });

    test("preserves message key as unit id and name attribute", () => {
      const res = createTestResource("R", "P", [
        { key: "greeting.hello", value: "Hello" },
      ]);
      const result = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ]);
      expect(result[0].xliff).toContain('id="greeting.hello"');
      expect(result[0].xliff).toContain('name="greeting.hello"');
      expect(result[0].xliff).toContain("<source>Hello</source>");
    });

    test("preserves message notes in unit notes", () => {
      const res = createTestResource("R", "P", [
        {
          key: "k1",
          value: "v1",
          notes: [
            { type: "DESCRIPTION", content: "A description" },
            { type: "CONTEXT", content: "Login screen" },
          ],
        },
      ]);
      const result = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ]);
      expect(result[0].xliff).toContain("<notes>");
      expect(result[0].xliff).toContain(
        'category="description">A description</note>'
      );
      expect(result[0].xliff).toContain(
        'category="context">Login screen</note>'
      );
    });

    test("preserves resource notes in file notes", () => {
      const res = createTestResource(
        "R",
        "P",
        [{ key: "k1", value: "v1" }],
        { notes: [{ type: "COMMENT", content: "Resource-level note" }] }
      );
      const result = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ]);
      expect(result[0].xliff).toContain("<notes>");
      expect(result[0].xliff).toContain(
        'category="comment">Resource-level note</note>'
      );
    });

    test("preserves resource attributes (dir, dnt) on file", () => {
      const res = createTestResource("R", "P", [{ key: "k1", value: "v1" }], {
        attributes: { dir: "rtl", dnt: false },
      });
      const result = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ]);
      expect(result[0].xliff).toContain('srcDir="rtl"');
    });

    test("preserves message translate=no when dnt is true", () => {
      const res = createTestResource("R", "P", [
        { key: "k1", value: "v1", attributes: { dnt: true } },
      ]);
      const result = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ]);
      expect(result[0].xliff).toContain('translate="no"');
    });

    test("preserves message dir attribute as unit srcDir", () => {
      const res = createTestResource("R", "P", [
        { key: "k1", value: "v1", attributes: { dir: "rtl" } },
      ]);
      const result = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ]);
      expect(result[0].xliff).toContain('srcDir="rtl"');
    });

    test("omits file srcDir when resource dir is auto", () => {
      const res = createTestResource("R", "P", [{ key: "k1", value: "v1" }], {
        attributes: { dir: "auto" },
      });
      const result = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ]);
      expect(result[0].xliff).not.toContain("srcDir");
    });

    test("omits unit srcDir when message dir is auto", () => {
      const res = createTestResource("R", "P", [
        { key: "k1", value: "v1", attributes: { dir: "auto" } },
      ], {
        attributes: { dir: "ltr" },
      });
      const xliff = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ])[0]!.xliff;
      expect(xliff).toContain('srcDir="ltr"');
      expect(xliff).not.toMatch(/<unit[^>]*srcDir="auto"/);
    });

    test("sets unit type from resolved message format", () => {
      const res = createTestResource(
        "R",
        "P",
        [
          { key: "raw", value: "literal {x}", attributes: { format: "NONE" } },
          {
            key: "icu",
            value: "{count, plural, one {# file} other {# files}}",
            attributes: { format: "MF1" },
          },
          { key: "plain", value: "Hello" },
        ],
        { projectFormat: "MF2" }
      );
      const xliff = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ])[0]!.xliff;
      expect(xliff).toMatch(/name="raw"[^>]*type="msg:NONE"|type="msg:NONE"[^>]*name="raw"/);
      expect(xliff).toMatch(/name="icu"[^>]*type="msg:MF1"|type="msg:MF1"[^>]*name="icu"/);
      expect(xliff).toMatch(/name="plain"[^>]*type="msg:MF2"|type="msg:MF2"[^>]*name="plain"/);
    });

    test("emits PGS for MF1 plural messages", () => {
      const res = createTestResource(
        "R",
        "P",
        [
          {
            key: "files",
            value: "{count, plural, one {# file} other {# files}}",
            attributes: { format: "MF1" },
          },
        ],
        { projectFormat: "MF1" }
      );
      const xliff = serializeResourceGroupsToXliff([
        { project: "P", resources: [res] },
      ])[0]!.xliff;
      expect(xliff).toContain('type="msg:MF1"');
      expect(xliff).toContain('pgs:switch="plural:count"');
      expect(xliff).toContain('pgs:case="one"');
      expect(xliff).toContain('pgs:case="other"');
    });
  });

  describe("writeXliffFiles", () => {
    let tmp: string;

    beforeEach(() => {
      tmp = join(tmpdir(), `msg-export-write-${Date.now()}`);
      mkdirSync(tmp, { recursive: true });
    });

    afterEach(() => {
      rmSync(tmp, { recursive: true, force: true });
    });

    test("creates directory if it does not exist", async () => {
      const xliffDir = join(tmp, "l10n", "xliff");
      const groups = [
        { project: "myProject", xliff: '<?xml version="1.0"?><xliff version="2.0"></xliff>' },
      ];
      await writeXliffFiles(xliffDir, groups);
      expect(existsSync(xliffDir)).toBe(true);
    });

    test("writes one file per group with project name as filename", async () => {
      const xliffDir = join(tmp, "xliff");
      mkdirSync(xliffDir, { recursive: true });
      const content = '<?xml version="1.0"?><xliff version="2.0" xmlns="urn:oasis:names:tc:xliff:document:2.0">ok</xliff>';
      await writeXliffFiles(xliffDir, [
        { project: "myApp", xliff: content },
      ]);
      const filePath = join(xliffDir, "myApp.xliff");
      expect(existsSync(filePath)).toBe(true);
      expect(readFileSync(filePath, "utf-8")).toBe(content);
    });

    test("writes multiple files for multiple groups", async () => {
      const xliffDir = join(tmp, "xliff");
      mkdirSync(xliffDir, { recursive: true });
      await writeXliffFiles(xliffDir, [
        { project: "projA", xliff: "<xliff>A</xliff>" },
        { project: "projB", xliff: "<xliff>B</xliff>" },
      ]);
      expect(readFileSync(join(xliffDir, "projA.xliff"), "utf-8")).toBe(
        "<xliff>A</xliff>"
      );
      expect(readFileSync(join(xliffDir, "projB.xliff"), "utf-8")).toBe(
        "<xliff>B</xliff>"
      );
    });
  });

  describe("edge cases", () => {
    /** Serializes one resource on its own and returns the XLIFF string. */
    function xliffFor(resource: MsgResource): string {
      const [group] = serializeResourceGroupsToXliff(groupResourcesByProject([resource]));
      return group!.xliff;
    }

    test("importMsgResourcesFromPaths rejects paths without .msg. in the filename", async () => {
      await expect(importMsgResourcesFromPaths(["/tmp/plain.ts"])).rejects.toThrow(
        /does not have \.msg\. in filename/
      );
    });

    test("unit ids starting with a digit get a k prefix", () => {
      const xliff = xliffFor(createTestResource("R", "p", [{ key: "1st", value: "First" }]));
      expect(xliff).toContain('id="k1st"');
      expect(xliff).toContain('name="1st"');
    });

    test("x- note types pass through and unknown note types get an x- prefix", () => {
      const xliff = xliffFor(
        createTestResource("R", "p", [
          {
            key: "k",
            value: "v",
            notes: [
              { type: "X-REVIEW" as MsgNote["type"], content: "a" },
              { type: "CUSTOM" as MsgNote["type"], content: "b" },
            ],
          },
        ])
      );
      expect(xliff).toContain('category="x-review"');
      expect(xliff).toContain('category="x-custom"');
    });

    test("a do-not-translate resource sets translate=no on its file", () => {
      const xliff = xliffFor(
        createTestResource("R", "p", [{ key: "k", value: "v" }], { attributes: { dnt: true } })
      );
      expect(xliff).toMatch(/<file [^>]*translate="no"/);
    });

    describe("xml:space (#62)", () => {
      /** Returns the opening <unit> tag for `key` in the exported XLIFF. */
      function unitTag(xliff: string, key: string): string {
        return xliff.match(new RegExp(`<unit [^>]*name="${key}"[^>]*>`))![0];
      }

      test.each([
        ["trailing space", "Total: "],
        ["leading space", "  indented"],
        ["line break", "line1\nline2"],
        ["tab", "a\tb"],
        ["run of spaces", "a  b"],
        ["whitespace only", " "],
      ])("marks a unit preserve for %s", (_label, value) => {
        expect(unitTag(xliffFor(createTestResource("R", "p", [{ key: "k", value }])), "k")).toContain(
          'xml:space="preserve"'
        );
      });

      test.each([
        ["single spaces", "Hello world"],
        ["non-breaking spaces", "Prix\u00A0:\u00A0"],
        ["empty", ""],
      ])("leaves a unit unmarked for %s", (_label, value) => {
        expect(unitTag(xliffFor(createTestResource("R", "p", [{ key: "k", value }])), "k")).not.toContain(
          "xml:space"
        );
      });

      test("escapes CR as a character reference so XML parsing cannot turn it into LF", () => {
        const xliff = xliffFor(createTestResource("R", "p", [{ key: "k", value: "a\r\nb" }]));
        expect(xliff).toContain("<source>a&#13;\nb</source>");
      });

      test("checks PGS case bodies, not the multi-line MF2 message", () => {
        const plain = ".input {$n :number}\n.match $n\none {{{$n} item}}\n* {{{$n} items}}";
        const spaced = ".input {$n :number}\n.match $n\none {{{$n} item }}\n* {{{$n} items}}";
        const xliff = xliffFor(
          createTestResource(
            "R",
            "p",
            [
              { key: "plain", value: plain },
              { key: "spaced", value: spaced },
            ],
            { projectFormat: "MF2" }
          )
        );
        expect(unitTag(xliff, "plain")).toContain("pgs:switch");
        expect(unitTag(xliff, "plain")).not.toContain("xml:space");
        expect(unitTag(xliff, "spaced")).toContain('xml:space="preserve"');
      });
    });

    test("a group with no resources defaults srcLang to en", () => {
      const [group] = serializeResourceGroupsToXliff([{ project: "empty", resources: [] }]);
      expect(group!.xliff).toContain('srcLang="en"');
      expect(group!.xliff).not.toContain("<file");
    });
  });
});
