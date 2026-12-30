# msg-cli

## Overview

msg-cli is a command-line tool for the [msg](https://github.com/worldware-studios/msg) library. It helps you scaffold internationalization (i18n) and localization (l10n) layout and wire up your project for use with msg.

**Current status:** CLI for the msg library (npm: `@worldware/msg-cli`, v0.2.2). Commands: `init` (scaffold i18n/l10n and config), `create project` (new MsgProject in i18n/projects), `create resource` (new MsgResource in i18n/resources), `export` (serialize MsgResources to XLIFF 2.2 in l10n/xliff), `import` (import translations from XLIFF 2.0/2.2 to JSON in l10n/translations).

## Installation

Install globally:

```bash
npm install -g @worldware/msg-cli
```

Or use via `npx`:

```bash
npx msg <command>
```

For project-local setup, run `msg init` in your project root to add `@worldware/msg` and scaffold directories and config. Install msg-cli globally (as above) or as a dev dependency to run the commands.

## Core Concepts

- **i18n (internationalization):** Source message projects and resources. MsgProject and MsgResource files live under the i18n directory (default `src/i18n`).
- **l10n (localization):** Exported XLIFF files and imported translation JSON. Exports and translation data live under the l10n directory (default `res/l10n`).
- **Import aliases:** The init command adds `#i18n/*` and `#l10n/*` (and `#root/*`) to `package.json` so you can import with short paths like `import project from '#i18n/projects/main'`.

## Usage

**Commands:** `init`, `create project`, `create resource`, `export`, `import`.

### init

Scaffold a msg project: create i18n and l10n directories, update `package.json` (directories, import aliases, scripts), optionally update `tsconfig.json` for path aliases, and install `@worldware/msg`.

```bash
msg init
```

| Flag | Description |
|------|-------------|
| `-h`, `--help` | Show help for the init command. |
| `-i` | Interactive: prompt for i18n and l10n directory paths. |
| `-f`, `--force` | Force clean install; overwrite existing msg setup. |
| `--i18nDir <path>` | Relative path for the i18n directory (default: `src/i18n`). |
| `--l10nDir <path>` | Relative path for the l10n directory (default: `res/l10n`). |

**Examples:**

```bash
# Default layout (src/i18n, res/l10n)
msg init

# Custom paths
msg init --i18nDir lib/i18n --l10nDir data/l10n

# Re-run and overwrite existing setup
msg init -f

# Prompt for paths
msg init -i
```

**What init does:**

1. Creates `i18n` with subdirectories `projects` and `resources`, and `l10n` with `translations` and `xliff` (or your custom paths).
2. Adds `.gitkeep` in each leaf directory.
3. Adds `directories.i18n`, `directories.l10n`, and `directories.root` to `package.json`.
4. Adds import aliases `#i18n/*`, `#l10n/*`, and `#root/*` to `package.json`.
5. Adds scripts `i18n-export` and `l10n-import` (running `msg export` and `msg import`).
6. If `tsconfig.json` exists, adds `compilerOptions.baseUrl` and `compilerOptions.paths` for the aliases.
7. Installs the latest `@worldware/msg` as a dependency.

### create project

Create a new MsgProject file in the i18n projects directory. Requires `package.json` with `directories.i18n` and `directories.l10n` (run `msg init` first).

```bash
msg create project <projectName> [source] [targets...] [--extend <name>] [--format <MF1|MF2|NONE>]
```

| Argument     | Required | Description                              |
|-------------|----------|------------------------------------------|
| `projectName` | Yes      | Name of the project (used as file name). |
| `source`      | Yes*     | Source locale (e.g. `en`).               |
| `targets`     | Yes* (≥1) | Target locale(s), e.g. `fr`, `de`, `es`. |

\* `source` and `targets` are optional when `--extend` is passed; they are inherited from the base project.

| Flag        | Short | Description                    |
|------------|-------|--------------------------------|
| `--extend` | `-e`  | Extend an existing project.   |
| `--format` | `-f`  | Default message format: `MF1`, `MF2`, or `NONE` (default `MF2`). When omitted with `--extend`, inherits the base project's format. |
| `--help`   | `-h`  | Show help for create project.  |

**Examples:**

```bash
# Create project myApp with source en and targets fr, de (format defaults to MF2)
msg create project myApp en fr de

# Create with MessageFormat 1 as the project default
msg create project myApp en fr -f MF1

# Extend an existing project (inherits source, targets, and format from base)
msg create project extendedApp --extend base

# Extend and override format
msg create project extendedApp --extend base --format NONE

# Extend and add/override locales
msg create project extendedApp en de --extend base

# Help
msg create project -h
```

**Behavior:**

- Writes the file to `i18n/projects/<projectName>.js` (always `.js`).
- Uses ES module or CommonJS export syntax based on `package.json` `"type"` or presence of `tsconfig.json`.
- Always includes `format` on `project` settings in the generated file (`MF2` by default).
- Generates a translation loader that imports from `l10n/translations` using the relative path from `i18n/projects` (from `directories` in package.json).
- Includes `pseudoLocale: 'en-XA'` by default (or inherits from the base project when extending), for use with msg's `getTranslation(pseudoLocale)` pseudolocalization support.
- With `--extend <name>`, merges target locales and pseudoLocale from the existing project. If `source` and `targets` are omitted, they are inherited from the base project. If `--format` is omitted, format is inherited from the base project when set.
- Errors if the project name already exists, package.json is missing or invalid, required directories are not configured, or `--format` is not one of `MF1` / `MF2` / `NONE`.

### create resource

Create a new MsgResource file in the i18n resources directory. Requires `msg init` and a project file in `i18n/projects` (run `msg create project` first).

```bash
msg create resource <projectName> <title> [-f] [-e]
```

| Argument     | Required | Description                                        |
|-------------|----------|----------------------------------------------------|
| `projectName` | Yes      | Name of the project to import in the MsgResource.  |
| `title`       | Yes      | Title of the resource and file name (e.g. `messages` → `messages.msg.js`). |

| Flag        | Short | Description                              |
|------------|-------|------------------------------------------|
| `--force`  | `-f`  | Overwrite an existing resource file.     |
| `--edit`   | `-e`  | Open the file for editing after creation.|
| `--help`   | `-h`  | Show help for create resource.           |

**Examples:**

```bash
# Create resource messages for project myProject
msg create resource myProject messages

# Overwrite existing resource
msg create resource myProject messages --force

# Create and open in editor
msg create resource myProject messages --edit
```

**Behavior:**

- Writes the file to `i18n/resources/<title>.msg.js` (always `.js`, including TypeScript projects).
- Uses ES module or CommonJS syntax based on `package.json` `"type"` or presence of `tsconfig.json`.
- Imports the project via the `#i18n/projects/<projectName>.js` alias (added by `msg init`).
- Sets `lang` from the project's `sourceLocale` and `dir` to `rtl` for Arabic/Hebrew, `ltr` otherwise.
- Exports a named `resource` plus an async `getMessages()` helper that returns `resource.getTranslation(getLang())`, so the resource can be pre-translated for the runtime locale.
- Declares sample messages in `MsgResource.create({ messages })`, wrapped in a JSDoc const assertion (`/** @type {const} */ (…)`, the `.js` form of `as const`), so TypeScript and editors infer the resource's message keys. Validates that the generated file is importable.
- Writes the sample parameter in the syntax of the project's format: `{$name}` for `MF2` (the default), `{name}` for `MF1` and `NONE`. `NONE` messages aren't formatted, so the parameter stays as written.
- Errors if i18n/projects or i18n/resources does not exist, the project is not found, or the resource file already exists (unless `--force`).

**Generated file (ESM excerpt, `MF2` project):**

```javascript
import { MsgResource, getLang } from '@worldware/msg';
import project from '#i18n/projects/myProject.js';

export const resource = MsgResource.create({
  /* title, attributes, notes */
  messages: /** @type {const} */ ([
    { key: 'sampleKey', value: 'Sample value.', notes: [/* … */] },
    { key: 'sampleKey2', value: 'Hi, {$name}', attributes: { dnt: true }, notes: [/* … */] }
  ])
}, project);

export async function getMessages() {
  return await resource.getTranslation(getLang());
}
```

**Usage:**

```javascript
import { getMessages } from '#i18n/resources/messages.msg.js';

const messages = await getMessages();
```

**Typed message keys:** with `@worldware/msg` 0.13+, the const assertion makes `resource` a `MsgResource<'sampleKey' | 'sampleKey2'>`. In a TypeScript project, or a JS project with `checkJs` / `// @ts-check`, a misspelled key is a compile error:

```javascript
resource.get('sampleKey');  // ok
resource.get('sampleKye');  // error: not assignable to 'sampleKey' | 'sampleKey2'
```

Add your own messages to the `messages` array to keep them typed. Messages added later with the chainable `resource.add(key, value, attributes, notes)` still work at runtime, but their keys are not part of the inferred type. Remove the `/** @type {const} */` cast to opt out of typed keys.

### export

Serialize all MsgResource files in `i18n/resources` to XLIFF 2.2 files in `l10n/xliff`, one file per project. Does not send files for translation; use your own translation workflow with the generated XLIFF. Requires `package.json` with `directories.i18n` and `directories.l10n` (run `msg init` first).

```bash
msg export [-p <projectName>]
```

| Flag         | Short | Description                                |
|-------------|-------|--------------------------------------------|
| `--project` | `-p`  | Export only the named project.             |
| `--help`    | `-h`  | Show help for the export command.          |

**Examples:**

```bash
# Export all projects to l10n/xliff
msg export

# Export only project "myApp"
msg export --project myApp
msg export -p myApp
```

**Behavior:**

- Recursively finds all `.msg.js` and `.msg.ts` files under `i18n/resources`.
- Imports each file as a MsgResource (default export, or named `resource` / `MsgResource`, including CJS `module.exports = { resource }`); errors if any file is invalid.
- Groups resources by project name and writes one XLIFF 2.2 file per project to `l10n/xliff` (e.g. `myApp.xliff`).
- With `--project`, only that project is exported; existing other files in `l10n/xliff` are not removed.
- If no MsgResource files are found, exits with an informational message (no error).
- Logs each major step (finding files, importing, grouping, writing).

**What is preserved in XLIFF 2.2:**

- **Message keys** — Stored as unit `id` (sanitized for XML) and `name` (original key).
- **Resource notes** — Emitted as file-level `<notes>` with category (e.g. `description`, `comment`).
- **Resource attributes** — `dir` → file `srcDir` when it is not the default `"auto"`; `dnt` → file `translate="no"`.
- **Message notes** — Emitted as unit-level `<notes>` with category (e.g. `description`, `context`, `parameters`).
- **Message attributes** — `dnt` → unit `translate="no"`; message `dir` is serialized as the unit’s `srcDir` unless it is `"auto"`.
- **Message format** — Resolved `format` (`NONE` / `MF1` / `MF2`, including inheritance from resource/project) is written as the unit `type` attribute using the XLIFF custom form `msg:NONE`, `msg:MF1`, or `msg:MF2`.
- **Significant whitespace** — A unit gets `xml:space="preserve"` when its source text has leading or trailing whitespace, a tab or line break, or a run of spaces. This tells translation tools, and `msg import`, to keep whitespace exactly (e.g. `"Total: "`). For PGS units the case bodies are checked, not the multi-line MF2 message. Carriage returns are written as `&#13;`, because XML parsing would otherwise turn them into line feeds.

**Plural, gender, select (PGS):** Classifiable plural/select messages are exported to the [XLIFF 2.2 Plural, Gender, and Select module](https://docs.oasis-open.org/xliff/xliff-core/v2.2/xliff-extended-v2.2-part2.html) (`xmlns:pgs="urn:oasis:names:tc:xliff:pgs:1.0"`): `pgs:switch` on the `<unit>`, and one `<segment>` per variant with `pgs:case`.

- **MF2** — Unicode MessageFormat 2 `.match` messages (see `pgs-mf2`). Segment bodies keep MF2 pattern text. Unsupported `.match` shapes fall back to a single segment with the full string in `<source>`.
- **MF1** — ICU MessageFormat 1 `plural` / `selectordinal` / `select` messages (see `pgs-mf1`). Segment bodies use ICU-friendly text (`#` for the plural/ordinal variable, or the innermost one if there are several; `{name}` for others). Typed placeholders keep their format, e.g. `{d, date, short}`.
- **NONE** — Always a single segment with the raw string (no PGS).

### import

Import translations from bilingual XLIFF 2.0 or 2.2 files in `l10n/xliff` to JSON files in `l10n/translations`. Expects XLIFF files with `trgLang` (target language) and translated content in `<target>` elements. Writes JSON files without notes for minimal size. Requires `package.json` with `directories.i18n` and `directories.l10n` (run `msg init` first).

**Format and PGS on import:**

- Unit `type` of `msg:NONE` / `msg:MF1` / `msg:MF2` (or bare `NONE` / `MF1` / `MF2`) is restored as the message `attributes.format`.
- Units with `pgs:switch` are reassembled from segment bodies (`<target>` when present): **MF1** → nested ICU MessageFormat 1; otherwise (including missing type) → MessageFormat 2 `.match`. Single-segment units are unchanged.
- MF1 segment bodies are read as MF1 and kept as written: `#`, `{name}`, `{d, date, short}`, and quoted text such as `'{'`. MF2-style `{$name}` is also accepted and becomes `{name}`; in MF2 segments it stays `{$name}`. A segment that is not valid MF1 is imported as literal text, with a warning that names the file, message, and case.

**Inline elements on import:** segment text is rebuilt in document order, keeping the text and spacing around inline elements (e.g. `Hello <pc id="1">bold</pc>!` → `Hello bold!`).

- `<pc>`, `<mrk>`, and unrecognized elements contribute their content (nested elements included).
- `<ph>`, `<sc>`, `<ec>` contribute their `equiv` attribute, else `disp`, else nothing (e.g. `<ph id="1" equiv="{name}"/>` → `{name}`).
- `<cp hex="…"/>` becomes that character, or U+FFFD if the hex value is not a valid code point.
- `<sm>` and `<em>` contribute nothing.
- CDATA text is kept in place.

**Whitespace on import:**

- `xml:space` is inherited per XLIFF 2: `<xliff>` → `<file>` → `<group>` → `<unit>` → `<source>`/`<target>`, defaulting to `default`. Invalid values are ignored.
- `preserve` — segment text is kept exactly, including leading/trailing whitespace and whitespace-only values.
- `default` — leading and trailing XML whitespace (space, tab, CR, LF) is trimmed; non-breaking and other Unicode spaces are kept.
- Character references such as `&#13;` and `&#160;` are decoded.
- Notes are not affected: import writes translation files without notes.

```bash
msg import [-p <projectName>] [-l <locale>]
```

| Flag         | Short | Description                                |
|-------------|-------|--------------------------------------------|
| `--project` | `-p`  | Import only the named project.             |
| `--language`| `-l`  | Import only the specified locale.          |
| `--help`    | `-h`  | Show help for the import command.          |

**Examples:**

```bash
# Import all XLIFF files
msg import

# Import only project "myApp"
msg import --project myApp
msg import -p myApp

# Import only locale "zh"
msg import --language zh
msg import -l zh
```

**Behavior:**

- Recursively finds all `.xliff` and `.xlf` files under `l10n/xliff` and processes them in sorted path order.
- The project is taken from the filename (`myApp.zh.xliff` or `myApp.xliff` → `myApp`).
- The target locale is the file's `trgLang`, wherever the file sits under `l10n/xliff` (e.g. `l10n/xliff/zh/myApp.xliff`, `l10n/xliff/vendor/zh/myApp.xliff`, or `l10n/xliff/myApp.xliff`).
- A locale in the filename must match `trgLang` (case-insensitive). Otherwise the file is skipped with a warning, e.g. `Skipping …/myApp.fr.xliff: file name locale 'fr' does not match trgLang 'de'`. Directory names are not checked against `trgLang`.
- **Dotted project names:** `my.app.xliff` can mean project `my.app`, or project `my` with locale `app`. When `app` isn't the file's `trgLang` and `i18n/projects` has a `my.app` project, the file imports as project `my.app` (locale from `trgLang`). Otherwise the mismatch warning above applies. `my.app.zh.xliff` is always project `my.app`, locale `zh`.
- `--project` keeps files whose filename names exactly that project (`app.xliff`, `app.zh.xliff`, in any directory), the project import will load. `--project app` does not select `application.zh.xliff`, nor `l10n/xliff/app/zh/file.xliff` (project `file`). For a dotted name, either reading counts: `--project my.app` selects `my.app.xliff`. A file that then resolves to another project is not imported.
- `--language` keeps files whose `trgLang` is that locale (case-insensitive), wherever they sit; the path is not consulted. `--language zh` selects a bilingual `l10n/xliff/app.xliff` with `trgLang="zh"`, and does not select `l10n/xliff/zh/app.xliff` whose `trgLang` is `de`. Monolingual files are not selected. A malformed file is kept, so the import fails on it as an unfiltered `msg import` would.
- Skips (with a warning) monolingual files (no `trgLang`), such as the `myApp.xliff` written by `msg export`.
- Dynamically imports `MsgProject` from `i18n/projects` to validate target locales.
- Skips files whose `trgLang` is not in the project's `targetLocales`.
- Skips files when the matching project file does not exist or cannot be loaded.
- Writes JSON to `l10n/translations/<project>/<trgLang>/<title>.json`.
- When two sources write the same translation file (e.g. `test.zh.xliff` and `zh/test.xliff`, or two `<file>` elements with the same `original` in one XLIFF), the later one in sorted order wins, with a warning: `test/zh/Example.json from …/zh/test.xliff overwrites the one from …/test.zh.xliff`, or `… appears more than once in …; the last one is kept`. The summary counts distinct files written.
- Preserves existing translation files for other projects or locales when filtering.
- Errors on malformed XLIFF and logs each step.

### Example: plural messages (XLIFF 2.2 PGS)

Plural (and other classifiable select) messages use the [XLIFF 2.2 PGS module](https://docs.oasis-open.org/xliff/xliff-core/v2.2/xliff-extended-v2.2-part2.html): export splits them into one `<segment>` per variant (`pgs:case`), and import merges `<target>` text back into a single message string per key. The unit `type` (`msg:MF1` or `msg:MF2`) selects ICU MessageFormat 1 vs MessageFormat 2 reconstruction.

**1. Message in the MsgResource** (MF2 `.match`, or MF1 `{count, plural, ...}` with `format: "MF1"`):

```js
// i18n/resources/messages.msg.js — excerpt
itemsCount: `.input {$n :number}
.match $n
one {{One item}}
* {{{$n} items}}`,
```

**2. Export** — writes monolingual XLIFF 2.2 to `l10n/xliff/<project>.xliff` (here `l10n/xliff/myApp.xliff`):

```bash
msg export
# or: msg export --project myApp
```

The plural becomes a `pgs:switch` unit with one segment per case (abbreviated):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<xliff xmlns="urn:oasis:names:tc:xliff:document:2.2" xmlns:pgs="urn:oasis:names:tc:xliff:pgs:1.0" version="2.2" srcLang="en">
  <file id="f1" original="messages.json" srcDir="ltr">
    <unit id="itemsCount" name="itemsCount" type="msg:MF2" pgs:switch="plural:n">
      <segment id="itemsCount_s1" pgs:case="one">
        <source>One item</source>
      </segment>
      <segment id="itemsCount_s2" pgs:case="other">
        <source>{$n} items</source>
      </segment>
    </unit>
  </file>
</xliff>
```

**3. Bilingual file for translation** — `msg import` needs `trgLang` and `<target>` elements. Typical workflow: copy the export to a locale-specific name such as `myApp.fr.xliff`, set `trgLang="fr"` on the root `<xliff>`, and add a `<target>` under **each** `<segment>` (preserving `pgs:switch` / `pgs:case`). The project’s `MsgProject` must list `fr` in `targetLocales`.

```xml
<xliff xmlns="urn:oasis:names:tc:xliff:document:2.2" xmlns:pgs="urn:oasis:names:tc:xliff:pgs:1.0" version="2.2" srcLang="en" trgLang="fr">
  <file id="f1" original="messages.json" srcDir="ltr">
    <unit id="itemsCount" name="itemsCount" type="msg:MF2" pgs:switch="plural:n">
      <segment id="itemsCount_s1" pgs:case="one">
        <source>One item</source>
        <target>Un élément</target>
      </segment>
      <segment id="itemsCount_s2" pgs:case="other">
        <source>{$n} items</source>
        <target>{$n} éléments</target>
      </segment>
    </unit>
  </file>
</xliff>
```

**4. Import** — writes minimal JSON under `l10n/translations/<project>/<locale>/<resource>.json`, with one message per key rebuilt from the PGS segments (MF2 `.match` when `type` is `msg:MF2` or omitted; ICU MF1 when `type` is `msg:MF1`):

```bash
msg import
# or: msg import --project myApp --language fr
```

**5. Resulting French translation file** — `l10n/translations/myApp/fr/messages.json` (notes omitted; `attributes.dir` is `"auto"` unless the XLIFF `<file>` carries `trgDir`):

```json
{
  "title": "messages",
  "attributes": {
    "lang": "fr",
    "dir": "auto",
    "dnt": false
  },
  "messages": [
    {
      "key": "itemsCount",
      "value": ".input {$n :number}\n.match $n\none {{Un élément}}\n* {{{$n} éléments}}"
    }
  ]
}
```

## API Reference

The CLI does not expose a programmatic API. For library usage, see [@worldware/msg](https://github.com/worldware-studios/msg).

## Development

- **Repository:** [github.com/worldware-studios/msg-cli](https://github.com/worldware-studios/msg-cli)
- **Setup:** `npm install`
- **Build:** `npm run build`
- **Tests:** `npm run test`
- **Type-check:** `npm run typecheck` (source and tests)
- **Coverage:** `npm run coverage` (fails below 90% lines, branches, functions, or statements)

Source layout:

- `src/commands/` — CLI commands (init, export, import, create/project, create/resource).
- `src/lib/` — Shared utilities: init-helpers, export-helpers, import-helpers, create-project-helpers, create-resource-helpers, msg-format, pgs-mf1, pgs-mf2.
- `src/tests/` — Vitest tests and fixtures.

## License

MIT. See [LICENSE](LICENSE).

## Keywords

i18n, l10n, internationalization, localization, xliff, msg, cli
