import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { pathToFileURL } from "url";
import { MSG_DEFAULT_FORMAT } from "@worldware/msg";
import {
  dynamicImportFromUrl,
  readPackageJsonForCreateResource,
  importMsgProjectForResource,
  generateMsgResourceContent,
  writeMsgResourceFile,
} from "../lib/create-resource-helpers.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("create-resource-helpers", () => {
  describe("readPackageJsonForCreateResource", () => {
    let tmp: string;

    beforeEach(() => {
      tmp = join(tmpdir(), `msg-cr-helpers-${Date.now()}`);
      mkdirSync(tmp, { recursive: true });
    });

    afterEach(() => {
      rmSync(tmp, { recursive: true, force: true });
    });

    test("returns i18nDir, isEsm, useTypeScript when valid package.json", () => {
      writeFileSync(
        join(tmp, "package.json"),
        JSON.stringify({
          name: "app",
          type: "module",
          directories: { i18n: "src/i18n", l10n: "res/l10n" },
        })
      );
      writeFileSync(join(tmp, "tsconfig.json"), "{}");
      const result = readPackageJsonForCreateResource(tmp);
      expect(result.i18nDir).toBe("src/i18n");
      expect(result.isEsm).toBe(true);
      expect(result.useTypeScript).toBe(true);
    });

    test("returns useTypeScript false when no tsconfig.json", () => {
      writeFileSync(
        join(tmp, "package.json"),
        JSON.stringify({
          name: "app",
          directories: { i18n: "i18n", l10n: "l10n" },
        })
      );
      const result = readPackageJsonForCreateResource(tmp);
      expect(result.useTypeScript).toBe(false);
      expect(result.isEsm).toBe(false);
    });

    test("returns isEsm true when type is module", () => {
      writeFileSync(
        join(tmp, "package.json"),
        JSON.stringify({
          name: "app",
          type: "module",
          directories: { i18n: "i18n", l10n: "l10n" },
        })
      );
      const result = readPackageJsonForCreateResource(tmp);
      expect(result.isEsm).toBe(true);
    });

    test("throws when package.json not found", () => {
      expect(() => readPackageJsonForCreateResource(tmp)).toThrow(
        /package\.json not found|directories\.i18n|Run 'msg init'|init/
      );
    });

    test("throws when directories.i18n missing", () => {
      writeFileSync(join(tmp, "package.json"), JSON.stringify({ name: "app" }));
      expect(() => readPackageJsonForCreateResource(tmp)).toThrow(
        /directories\.i18n|Run 'msg init'|init/
      );
    });

    test("throws when package.json is invalid JSON", () => {
      writeFileSync(join(tmp, "package.json"), "{ invalid json");
      expect(() => readPackageJsonForCreateResource(tmp)).toThrow(
        /Invalid package\.json|package\.json could not/
      );
    });
  });

  describe("importMsgProjectForResource", () => {
    let tmp: string;

    beforeEach(() => {
      // Must be unique per test: a reused path returns the previous test's
      // project file from Node's module cache.
      tmp = mkdtempSync(join(tmpdir(), "msg-cr-import-"));
    });

    afterEach(() => {
      rmSync(tmp, { recursive: true, force: true });
    });

    test("returns undefined when project file does not exist", async () => {
      const result = await importMsgProjectForResource(tmp, "nonexistent");
      expect(result).toBeUndefined();
    });

    test("reads sourceLocale from a project module with named exports only", async () => {
      writeFileSync(join(tmp, "named.ts"), "export const locales = { sourceLocale: 'he' };");
      const result = await importMsgProjectForResource(tmp, "named");
      expect(result).toEqual({ sourceLocale: "he", dir: "rtl", format: "MF2" });
    });

    test("returns sourceLocale and dir ltr for en locale", async () => {
      writeFileSync(
        join(tmp, "myProject.js"),
        "module.exports = { locales: { sourceLocale: 'en' } };"
      );
      const result = await importMsgProjectForResource(tmp, "myProject");
      expect(result).toEqual({ sourceLocale: "en", dir: "ltr", format: "MF2" });
    });

    test("returns dir rtl for ar sourceLocale", async () => {
      writeFileSync(
        join(tmp, "myProject.js"),
        "module.exports = { locales: { sourceLocale: 'ar' } };"
      );
      const result = await importMsgProjectForResource(tmp, "myProject");
      expect(result).toEqual({ sourceLocale: "ar", dir: "rtl", format: "MF2" });
    });

    test("returns dir rtl for ar-SA sourceLocale", async () => {
      writeFileSync(
        join(tmp, "myProject.js"),
        "module.exports = { locales: { sourceLocale: 'ar-SA' } };"
      );
      const result = await importMsgProjectForResource(tmp, "myProject");
      expect(result).toEqual({ sourceLocale: "ar-SA", dir: "rtl", format: "MF2" });
    });

    test("returns dir rtl for he sourceLocale", async () => {
      writeFileSync(
        join(tmp, "myProject.js"),
        "module.exports = { locales: { sourceLocale: 'he' } };"
      );
      const result = await importMsgProjectForResource(tmp, "myProject");
      expect(result).toEqual({ sourceLocale: "he", dir: "rtl", format: "MF2" });
    });

    test("returns dir rtl for he-IL sourceLocale", async () => {
      writeFileSync(
        join(tmp, "myProject.js"),
        "module.exports = { locales: { sourceLocale: 'he-IL' } };"
      );
      const result = await importMsgProjectForResource(tmp, "myProject");
      expect(result).toEqual({ sourceLocale: "he-IL", dir: "rtl", format: "MF2" });
    });

    test("returns the format set in the project data", async () => {
      writeFileSync(
        join(tmp, "myProject.js"),
        "module.exports = { project: { format: 'MF1' }, locales: { sourceLocale: 'en' } };"
      );
      const result = await importMsgProjectForResource(tmp, "myProject");
      expect(result?.format).toBe("MF1");
    });

    test("falls back to the project's format getter", async () => {
      writeFileSync(
        join(tmp, "myProject.js"),
        "module.exports = { get format() { return 'NONE'; }, locales: { sourceLocale: 'en' } };"
      );
      const result = await importMsgProjectForResource(tmp, "myProject");
      expect(result?.format).toBe("NONE");
    });

    test("uses the library default when the project has no format", async () => {
      writeFileSync(
        join(tmp, "myProject.js"),
        "module.exports = { project: { name: 'myProject' }, locales: { sourceLocale: 'en' } };"
      );
      const result = await importMsgProjectForResource(tmp, "myProject");
      expect(result?.format).toBe(MSG_DEFAULT_FORMAT);
    });

    // @worldware/msg formats any unrecognized value as MF2.
    test.each(["mf2", "mf1", "bogus"])(
      "sample uses MF2 syntax when the project format is unrecognized (%s)",
      async (format) => {
        writeFileSync(
          join(tmp, "myProject.js"),
          `module.exports = { project: { format: '${format}' }, locales: { sourceLocale: 'en' } };`
        );
        const project = await importMsgProjectForResource(tmp, "myProject");
        if (!project) throw new Error("project not found");
        const content = generateMsgResourceContent({
          title: "Messages",
          projectName: "myProject",
          isEsm: true,
          ...project,
        });
        expect(content).toContain("value: 'Hi, {$name}'");
      }
    );

    test("throws when project file throws on import", async () => {
      writeFileSync(join(tmp, "broken.js"), "throw new Error('bad');");
      await expect(
        importMsgProjectForResource(tmp, "broken")
      ).rejects.toThrow(/could not be loaded|bad/);
    });

    test("throws when project has no sourceLocale", async () => {
      writeFileSync(
        join(tmp, "noLocale.js"),
        "module.exports = { locales: {} };"
      );
      await expect(
        importMsgProjectForResource(tmp, "noLocale")
      ).rejects.toThrow(/sourceLocale|could not be loaded/);
    });

    test("throws when sourceLocale is not a string (e.g. number)", async () => {
      writeFileSync(
        join(tmp, "badLocale.js"),
        "module.exports = { locales: { sourceLocale: 42 } };"
      );
      await expect(
        importMsgProjectForResource(tmp, "badLocale")
      ).rejects.toThrow(/sourceLocale|must export.*locales\.sourceLocale|got number/);
    });
  });

  describe("generateMsgResourceContent", () => {
    test("generates ESM content with getLang, named resource, and loader", () => {
      const content = generateMsgResourceContent({
        title: "Messages",
        projectName: "Main",
        sourceLocale: "en",
        dir: "ltr",
        format: "MF2",
        isEsm: true,
      });
      expect(content).toContain("import { MsgResource, getLang } from '@worldware/msg'");
      expect(content).toContain("import project from '#i18n/projects/Main.js'");
      expect(content).toContain("title: 'Messages'");
      expect(content).toContain("lang: 'en'");
      expect(content).toContain("dir: 'ltr'");
      expect(content).toContain("export const resource = MsgResource.create");
      expect(content).toContain("messages: /** @type {const} */ ([");
      expect(content).toContain("key: 'sampleKey'");
      expect(content).toContain("key: 'sampleKey2'");
      expect(content).not.toMatch(/\.add\('sampleKey/);
      expect(content).toContain("export async function getMessages()");
      expect(content).toContain("resource.getTranslation(getLang())");
      expect(content).not.toContain("export default");
      expect(content).not.toContain("module.exports");
      expect(content).not.toContain("../projects/");
    });

    test("generates CJS content with named exports object", () => {
      const content = generateMsgResourceContent({
        title: "Messages",
        projectName: "Main",
        sourceLocale: "en",
        dir: "ltr",
        format: "MF2",
        isEsm: false,
      });
      expect(content).toContain("const { MsgResource, getLang } = require('@worldware/msg')");
      expect(content).toContain("require('#i18n/projects/Main.js')");
      expect(content).toContain("const resource = MsgResource.create");
      expect(content).toContain("messages: /** @type {const} */ ([");
      expect(content).toContain("key: 'sampleKey'");
      expect(content).toContain("key: 'sampleKey2'");
      expect(content).not.toMatch(/\.add\('sampleKey/);
      expect(content).toContain("async function getMessages()");
      expect(content).toContain("module.exports = {\n  resource,\n  getMessages\n}");
      expect(content).not.toContain("export default");
      expect(content).not.toContain("export const resource");
      expect(content).toContain("dir: 'ltr'");
    });

    test("generates rtl dir when dir is rtl", () => {
      const content = generateMsgResourceContent({
        title: "messages",
        projectName: "myProject",
        sourceLocale: "ar",
        dir: "rtl",
        format: "MF2",
        isEsm: true,
      });
      expect(content).toContain("dir: 'rtl'");
    });

    test("always names the loader getMessages regardless of title", () => {
      const content = generateMsgResourceContent({
        title: "my-messages",
        projectName: "app",
        sourceLocale: "en",
        dir: "ltr",
        format: "MF2",
        isEsm: true,
      });
      expect(content).toContain("title: 'my-messages'");
      expect(content).toContain("export async function getMessages()");
    });

    test("handles short projectName and title", () => {
      const content = generateMsgResourceContent({
        title: "t",
        projectName: "p",
        sourceLocale: "en",
        dir: "ltr",
        format: "MF2",
        isEsm: true,
      });
      expect(content).toContain("title: 't'");
      expect(content).toContain("import project from '#i18n/projects/p.js'");
      expect(content).toContain("export async function getMessages()");
    });

    test("escapes single quotes in title", () => {
      const content = generateMsgResourceContent({
        title: "O'Brien",
        projectName: "myProject",
        sourceLocale: "en",
        dir: "ltr",
        format: "MF2",
        isEsm: true,
      });
      expect(content).toContain("title: 'O\\'Brien'");
      expect(content).not.toMatch(/title: 'O'Brien'/);
    });

    test("escapes single quotes in projectName", () => {
      const content = generateMsgResourceContent({
        title: "messages",
        projectName: "O'Brien",
        sourceLocale: "en",
        dir: "ltr",
        format: "MF2",
        isEsm: true,
      });
      expect(content).toContain("import project from '#i18n/projects/O\\'Brien.js'");
    });

    test("escapes single quotes in sourceLocale", () => {
      const content = generateMsgResourceContent({
        title: "messages",
        projectName: "myProject",
        sourceLocale: "en-US",
        dir: "ltr",
        format: "MF2",
        isEsm: true,
      });
      expect(content).toMatch(/lang:\s*'[^']*'/);
    });

    test("includes resource DESCRIPTION note derived from title", () => {
      const content = generateMsgResourceContent({
        title: "Messages",
        projectName: "Main",
        sourceLocale: "en",
        dir: "ltr",
        format: "MF2",
        isEsm: true,
      });
      expect(content).toContain(
        "{type: 'DESCRIPTION', content: 'This is the Messages resource.'}"
      );
    });

    test.each([true, false])(
      "keeps sample message attributes and notes inside create() (isEsm=%s)",
      (isEsm) => {
        const content = generateMsgResourceContent({
          title: "Messages",
          projectName: "Main",
          sourceLocale: "en",
          dir: "ltr",
          format: "MF2",
          isEsm,
        });
        expect(content).toContain("attributes: { dnt: true }");
        expect(content).toContain("content: 'This is first message.'");
        expect(content).toContain("content: 'This is the second message.'");
        expect(content).toMatch(/content: 'The \{\$?name\} parameter holds the user name\.'/);
        // .add() is still documented as the untyped way to add messages.
        expect(content).toMatch(/add\(key, value, attributes, notes\)/);
        expect(content).not.toMatch(/\.add\('sampleKey/);
      }
    );
  });

  describe("generateMsgResourceContent sample parameter", () => {
    test.each([
      { format: "MF1", isEsm: true, param: "{name}" },
      { format: "MF1", isEsm: false, param: "{name}" },
      { format: "MF2", isEsm: true, param: "{$name}" },
      { format: "MF2", isEsm: false, param: "{$name}" },
      { format: "NONE", isEsm: true, param: "{name}" },
      { format: "NONE", isEsm: false, param: "{name}" },
    ] as const)("writes $param for $format (isEsm=$isEsm)", ({ format, isEsm, param }) => {
      const content = generateMsgResourceContent({
        title: "Messages",
        projectName: "Main",
        sourceLocale: "en",
        dir: "ltr",
        format,
        isEsm,
      });
      expect(content).toContain(`value: 'Hi, ${param}'`);
      expect(content).toContain(`content: 'The ${param} parameter holds the user name.'`);
    });
  });

  describe("writeMsgResourceFile", () => {
    let tmp: string;

    beforeEach(() => {
      tmp = join(tmpdir(), `msg-cr-write-${Date.now()}`);
      mkdirSync(tmp, { recursive: true });
    });

    afterEach(() => {
      rmSync(tmp, { recursive: true, force: true });
    });

    test("writes content to file and creates parent dirs", () => {
      const filePath = join(tmp, "resources", "messages.msg.js");
      const content = "// test content";
      writeMsgResourceFile(filePath, content);
      expect(existsSync(filePath)).toBe(true);
      expect(readFileSync(filePath, "utf-8")).toBe(content);
    });

    test("overwrites existing file with new content", () => {
      const filePath = join(tmp, "existing.msg.js");
      writeFileSync(filePath, "old content", "utf-8");
      writeMsgResourceFile(filePath, "new content");
      expect(readFileSync(filePath, "utf-8")).toBe("new content");
    });
  });

  describe("dynamicImportFromUrl", () => {
    let tmp: string;

    beforeEach(() => {
      tmp = join(tmpdir(), `msg-cr-dynamic-${Date.now()}`);
      mkdirSync(tmp, { recursive: true });
    });

    afterEach(() => {
      rmSync(tmp, { recursive: true, force: true });
    });

    test("imports CJS file and returns module", async () => {
      const cjsPath = join(tmp, "mod.js");
      writeFileSync(
        cjsPath,
        "module.exports = { foo: 1, bar: 2 };",
        "utf-8"
      );
      const url = pathToFileURL(cjsPath).href;
      const mod = await dynamicImportFromUrl(url);
      expect(mod).toBeDefined();
      expect(mod.foo).toBe(1);
      expect(mod.bar).toBe(2);
    });

    test("throws when file fails to load", async () => {
      const badPath = join(tmp, "syntax-error.js");
      writeFileSync(badPath, "{{{ invalid", "utf-8");
      const url = pathToFileURL(badPath).href;
      await expect(dynamicImportFromUrl(url)).rejects.toThrow();
    });
  });
});
