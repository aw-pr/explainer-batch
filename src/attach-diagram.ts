// Attaches one sourced process, cycle or binary decision diagram spec to one stored v2 article.
// Usage: node --require ts-node/register src/attach-diagram.ts SLUG.json SPEC.json
import { createHash } from "node:crypto";
import {
  closeSync, constants, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, rmdirSync, Stats, unlinkSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { ExplainerV2 } from "../contract/explainer-v2";
import { renderDiagram } from "./render-diagram";

const SIDECAR_NAME = "diagram.json";
const SIDECAR_VERSION = 1;
const ARCHITECTURE_KEYS = ["components", "relationships"];

export interface DiagramAttachment {
  version: typeof SIDECAR_VERSION;
  articleSha256: string;
  spec: unknown;
}

function decodeJson(bytes: Buffer, what: string): unknown {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${what} is not valid UTF-8`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${what} is not valid JSON: ${(error as Error).message}`);
  }
}

function readStoredArticle(articlePath: string): { bytes: Buffer; slug: string } {
  if (!articlePath.endsWith(".json")) throw new Error(`Article path must name a .json file: ${articlePath}`);
  const bytes = readFileSync(articlePath);
  const parsed = ExplainerV2.safeParse(decodeJson(bytes, "Article"));
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map(issue => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
    throw new Error(`Article is not a valid stored v2 explainer: ${issues.join("; ")}`);
  }
  const { slug } = parsed.data.metadata;
  const stem = basename(articlePath, ".json");
  if (stem !== slug) throw new Error(`Article filename stem "${stem}" does not match metadata.slug "${slug}"`);
  return { bytes, slug };
}

function refuseArchitecture(spec: unknown): void {
  if (typeof spec !== "object" || spec === null || Array.isArray(spec)) throw new Error("Diagram spec must be a JSON object");
  const found = ARCHITECTURE_KEYS.filter(key => Object.prototype.hasOwnProperty.call(spec, key));
  if (found.length) {
    throw new Error(`Architecture diagrams cannot be attached to an article (found ${found.join(", ")}); use a process, cycle or decision spec`);
  }
}

function lstatOrNull(path: string): Stats | null {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function checkAssetDir(assetDir: string): Stats | null {
  const stat = lstatOrNull(assetDir);
  if (stat?.isSymbolicLink()) throw new Error(`Refusing symlinked asset directory: ${assetDir}`);
  if (stat && !stat.isDirectory()) throw new Error(`Asset path exists and is not a directory: ${assetDir}`);
  return stat;
}

function checkDestinationFree(destination: string): void {
  const stat = lstatOrNull(destination);
  if (stat) {
    const kind = stat.isSymbolicLink() ? "a symlink" : "an existing entry";
    throw new Error(`Refusing to replace ${destination}: it is ${kind}; remove it first to attach a new diagram`);
  }
}

function sameDirectory(a: Stats, b: Stats): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

function publish(assetDir: string, destination: string, content: string): void {
  const before = checkAssetDir(assetDir);
  checkDestinationFree(destination);
  let createdDir = false;
  let createdFile = false;
  try {
    if (!before) {
      mkdirSync(assetDir);
      createdDir = true;
    }
    const held = checkAssetDir(assetDir);
    if (!held || (before && !sameDirectory(before, held))) throw new Error(`Asset directory changed during attachment: ${assetDir}`);
    const fd = openSync(destination, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644);
    createdFile = true;
    try {
      writeFileSync(fd, content);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    if (createdFile) {
      try { unlinkSync(destination); } catch { /* best-effort rollback of our own file */ }
    }
    if (createdDir) {
      try { rmdirSync(assetDir); } catch { /* best-effort rollback of our own directory */ }
    }
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`Refusing to replace ${destination}: it appeared during attachment`);
    }
    throw error;
  }
}

export function attachDiagram(articlePath: string, specPath: string): string {
  const { bytes, slug } = readStoredArticle(articlePath);
  const spec = decodeJson(readFileSync(specPath), "Diagram spec");
  refuseArchitecture(spec);
  const assetDir = join(dirname(articlePath), slug);
  const destination = join(assetDir, SIDECAR_NAME);
  checkAssetDir(assetDir);
  checkDestinationFree(destination);
  renderDiagram(spec);
  const attachment: DiagramAttachment = {
    version: SIDECAR_VERSION,
    articleSha256: createHash("sha256").update(bytes).digest("hex"),
    spec,
  };
  publish(assetDir, destination, JSON.stringify(attachment, null, 2) + "\n");
  return destination;
}

export function main(args: string[]): number {
  try {
    if (args.length !== 2) throw new Error("Usage: attach-diagram SLUG.json SPEC.json");
    const destination = attachDiagram(args[0], args[1]);
    process.stdout.write(`attach-diagram: wrote ${destination}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`attach-diagram: ${(error as Error).message}\n`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
