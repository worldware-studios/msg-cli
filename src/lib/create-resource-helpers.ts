import { existsSync, mkdirSync, writeFileSync } from "fs";
import { createRequire } from "module";
import { dirname, join } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { loadPackageJsonForMsg } from "./init-helpers.js";
import { resolveMessageFormat, type MsgFormat } from "./msg-format.js";

/**
 * Dynamically import a module from a file URL.
 * Tries native import() first; on VM/runner errors (e.g. Vitest "dynamic import
 * callback was not specified") falls back to require() so CJS files load.
 */
export async function dynamicImportFromUrl(
  url: string
): Promise<Record<string, unknown>> {
  try {
    return (await import(/* @vite-ignore */ url)) as Promise<
      Record<string, unknown>
    >;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const useRequire =
      msg.includes("dynamic import callback") || msg.includes("ERR_VM_DYNAMIC_IMPORT");
    if (useRequire) {
      try {
        const path = url.startsWith("file:") ? fileURLToPath(url) : url;
        const base = pathToFileURL(process.cwd()).href;
        const req = createRequire(base);
        const mod = req(path) as Record<string, unknown>;
        return Promise.resolve(mod ?? {});
      } catch {
        // fall through to rethrow original
      }
    }
    throw err;
  }
}

/** Result of reading package.json for create-resource (i18n dir, module type). */
export interface PackageJsonForCreateResource {
  i18nDir: string;
  isEsm: boolean;
  useTypeScript: boolean;
}

/** Minimal type for MsgProject-like data we read to get sourceLocale, dir and format. */
export interface MsgProjectForResource {
  project?: { format?: MsgFormat };
  /** Resolved format getter on MsgProject instances. */
  format?: MsgFormat;
  locales?: { sourceLocale?: string };
}

/** What create-resource needs to know about the project. */
export interface ProjectInfoForResource {
  sourceLocale: string;
  dir: "ltr" | "rtl";
  format: MsgFormat;
}

/**
 * Reads package.json and returns i18n directory and module type info.
 * @param cwd - Directory to start from (e.g. process.cwd())
 * @returns Object with i18nDir, isEsm, useTypeScript
 * @throws Error if package.json not found or missing directories.i18n
 */
export function readPackageJsonForCreateResource(
  cwd: string
): PackageJsonForCreateResource {
  const ctx = loadPackageJsonForMsg(cwd);
  return {
    i18nDir: ctx.i18nDir,
    isEsm: ctx.isEsm,
    useTypeScript: ctx.useTypeScript,
  };
}

/**
 * Derives dir (ltr/rtl) from a locale string based on language subtag.
 * @param sourceLocale - Full locale (e.g. "en", "ar-SA", "he-IL")
 * @returns "rtl" for ar/he, "ltr" otherwise
 */
function dirFromSourceLocale(sourceLocale: string): "ltr" | "rtl" {
  const lang = sourceLocale.split("-")[0]?.toLowerCase() ?? "";
  return lang === "ar" || lang === "he" ? "rtl" : "ltr";
}

/**
 * Imports the MsgProject module and returns sourceLocale, dir (ltr/rtl) and format.
 * @param projectsDir - Absolute path to i18n/projects
 * @param projectName - Name of the project file (without extension)
 * @returns Object with sourceLocale, dir and format, or undefined if project not found
 */
export async function importMsgProjectForResource(
  projectsDir: string,
  projectName: string
): Promise<ProjectInfoForResource | undefined> {
  const basePath = join(projectsDir, projectName);
  const exts = [".ts", ".js"];
  for (const ext of exts) {
    const p = `${basePath}${ext}`;
    if (existsSync(p)) {
      try {
        const url = pathToFileURL(p).href;
        const mod = await dynamicImportFromUrl(url);
        const data = (mod?.default ?? mod) as MsgProjectForResource;
        const sourceLocale = data?.locales?.sourceLocale;
        if (!sourceLocale || typeof sourceLocale !== "string") {
          throw new Error(
            `Project file must export a default with locales.sourceLocale (got ${typeof data?.locales?.sourceLocale}).`
          );
        }
        return {
          sourceLocale,
          dir: dirFromSourceLocale(sourceLocale),
          format: resolveMessageFormat(
            undefined,
            undefined,
            data.project?.format ?? data.format
          ),
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(
          `Project file '${projectName}${ext}' could not be loaded: ${message}`
        );
      }
    }
  }
  return undefined;
}

/**
 * Escapes a string for use inside a single-quoted JS literal.
 */
function escapeSingleQuoted(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/**
 * Generates the MsgResource file content as a string.
 * Emits ESM or CJS boilerplate that creates a MsgResource with sample
 * messages passed to `create()` inside a JSDoc `@type {const}` assertion
 * (the `.js` form of `as const`), so TypeScript infers the message key union for
 * `.msg.js` files. Exports `resource` plus an async `getMessages` loader that
 * calls `resource.getTranslation(getLang())`.
 * Project import uses the `#i18n/projects/<name>.js` alias from `msg init`.
 * The sample parameter uses the syntax of the project format.
 * @param params - Title, projectName, sourceLocale, dir, format, and isEsm
 * @returns The generated file content
 */
export function generateMsgResourceContent(params: {
  title: string;
  projectName: string;
  sourceLocale: string;
  dir: "ltr" | "rtl";
  format: MsgFormat;
  isEsm: boolean;
}): string {
  const { title, projectName, sourceLocale, dir, format, isEsm } = params;
  const titleStr = `'${escapeSingleQuoted(title)}'`;
  const langStr = `'${escapeSingleQuoted(sourceLocale)}'`;
  const dirStr = `'${dir}'`;
  const resourceNote = `This is the ${escapeSingleQuoted(title)} resource.`;
  // In MF2 a variable needs `$`; `{name}` would be literal text. Project files
  // aren't validated, and @worldware/msg treats unrecognized formats as MF2.
  const nameParam = format === "MF1" || format === "NONE" ? "{name}" : "{$name}";
  const projectImport = `#i18n/projects/${escapeSingleQuoted(projectName)}.js`;

  const createWithMessages = `MsgResource.create({
    title: ${titleStr},
    attributes: {
      lang: ${langStr},
      dir: ${dirStr}
    },
    notes: [
      {type: 'DESCRIPTION', content: '${resourceNote}'}
    ],
    /**
     * The JSDoc const assertion lets TypeScript infer the message keys, so
     * resource.get('unknownKey') is a compile error. Remove it to opt out.
     */
    messages: /** @type {const} */ ([
      {
        key: 'sampleKey',
        value: 'Sample value.',
        notes: [
          { type: 'DESCRIPTION', content: 'This is first message.' }
        ]
      },
      {
        key: 'sampleKey2',
        value: 'Hi, ${nameParam}',
        attributes: { dnt: true },
        notes: [
          { type: 'DESCRIPTION', content: 'This is the second message.' },
          { type: 'PARAMETERS', content: 'The ${nameParam} parameter holds the user name.' }
        ]
      }
    ])
  }, project);

/**
 * More messages can be added with the chainable add(key, value, attributes, notes),
 * but keys added that way are not part of the inferred key type.
 */`;

  if (isEsm) {
    return `/** ESM module **/

import { MsgResource, getLang } from '@worldware/msg';
import project from '${projectImport}';

/** Create a MsgResource object */

export const resource = ${createWithMessages}

/** 
 * An async function to get a translated version of the resource 
 * If the runtime language has not been set using \`setLang()\`, 
 * it will return the original resource
 */
export async function getMessages() {
  return await resource.getTranslation(getLang());
}
`;
  }

  return `/** CJS implementation **/

const { MsgResource, getLang } = require('@worldware/msg');
const project = require('${projectImport}');

const resource = ${createWithMessages}

/** 
 * An async function to get a translated version of the resource 
 * If a runtime language has not been set using \`setLang()\`, 
 * it will return the original resource
 */
async function getMessages() {
  return await resource.getTranslation(getLang());
}

module.exports = {
  resource,
  getMessages
}
`;
}

/**
 * Writes the MsgResource content to file.
 * @param filePath - Absolute path of the file to write (including extension)
 * @param content - Full file content string
 */
export function writeMsgResourceFile(filePath: string, content: string): void {
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(filePath, content, "utf-8");
}
