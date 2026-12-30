import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import CreateProject from "../commands/create/project.js";
import CreateResource from "../commands/create/resource.js";
import Export from "../commands/export.js";
import ImportCmd from "../commands/import.js";
import { setupInitializedApp, translateXliff } from "./e2e-helpers.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_ROOT = join(__dirname, "..", "..");

/**
 * Prints the sample formatted with { name: "Ada" }, in English and French.
 * bidiIsolation leaves out the invisible characters around the parameter.
 */
const FORMAT_SAMPLE = `
import * as messages from './i18n/resources/Messages.msg.js';
const { resource } = messages;
const format = (r) => r.get('sampleKey2').format({ name: 'Ada' }, { bidiIsolation: 'none' });
console.log(JSON.stringify([format(resource), format(await resource.getTranslation('fr'))]));
`;

/**
 * #90: the sample message must use the placeholder syntax of the project's
 * format, or formatting it ignores the parameter. These tests format the
 * generated sample, before and after a trip through export and import. They run
 * it in plain Node, as an app would: inside Vitest, the ESM project's loader
 * can't import the translation file.
 */
describe.each([
  { isEsm: true, label: "ESM" },
  { isEsm: false, label: "CJS" },
])("sample message matches the project format ($label)", ({ isEsm }) => {
  let tmp: string;
  let origCwd: string;

  beforeEach(() => {
    // Resolve symlinks (macOS /var -> /private/var) to match process.cwd().
    tmp = realpathSync(mkdtempSync(join(tmpdir(), "msg-format-e2e-")));
    origCwd = process.cwd();
    process.chdir(tmp);
    symlinkSync(join(CLI_ROOT, "node_modules"), join(tmp, "node_modules"), "dir");
    for (const command of [CreateProject, CreateResource, Export, ImportCmd]) {
      vi.spyOn(command.prototype, "log").mockImplementation(() => {});
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.chdir(origCwd);
    rmSync(tmp, { recursive: true, force: true });
  });

  function formatSample(): unknown {
    writeFileSync(join(tmp, "format-sample.mjs"), FORMAT_SAMPLE);
    const output = execFileSync(process.execPath, ["format-sample.mjs"], {
      cwd: tmp,
      encoding: "utf-8",
      // Capture stderr: the loader's missing-translation warning is expected,
      // and if Node fails, the thrown error includes it.
      stdio: "pipe",
    });
    return JSON.parse(output);
  }

  test.each([
    { name: "default", flags: [], param: "{$name}", en: "Hi, Ada", fr: "Salut, Ada" },
    { name: "MF1", flags: ["--format", "MF1"], param: "{name}", en: "Hi, Ada", fr: "Salut, Ada" },
    { name: "MF2", flags: ["--format", "MF2"], param: "{$name}", en: "Hi, Ada", fr: "Salut, Ada" },
    // NONE has no placeholders, so the text is returned as written.
    { name: "NONE", flags: ["--format", "NONE"], param: "{name}", en: "Hi, {name}", fr: "Salut, {name}" },
  ])("$name project: sample formats as '$en'", async ({ flags, param, en, fr }) => {
    setupInitializedApp(tmp, isEsm);
    await CreateProject.run(["Main", "en", "fr", ...flags], CLI_ROOT);
    await CreateResource.run(["Main", "Messages"], CLI_ROOT);

    await Export.run([], CLI_ROOT);
    const xliff = readFileSync(join(tmp, "l10n", "xliff", "Main.xliff"), "utf-8");
    writeFileSync(
      join(tmp, "l10n", "xliff", "Main.fr.xliff"),
      translateXliff(xliff, { [`Hi, ${param}`]: `Salut, ${param}` })
    );
    await ImportCmd.run([], CLI_ROOT);

    expect(formatSample()).toEqual([en, fr]);
  });

  test("project that inherits MF1 through --extend: sample formats as 'Hi, Ada'", async () => {
    setupInitializedApp(tmp, isEsm);
    await CreateProject.run(["Base", "en", "fr", "--format", "MF1"], CLI_ROOT);
    await CreateProject.run(["Main", "en", "fr", "--extend", "Base"], CLI_ROOT);
    await CreateResource.run(["Main", "Messages"], CLI_ROOT);

    const resourcePath = join(tmp, "i18n", "resources", "Messages.msg.js");
    expect(readFileSync(resourcePath, "utf-8")).toContain("value: 'Hi, {name}'");
    // Nothing is translated yet, so French falls back to the English text.
    expect(formatSample()).toEqual(["Hi, Ada", "Hi, Ada"]);
  });
});
