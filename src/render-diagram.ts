// Standalone offline renderer for sourced process, cycle and binary decision diagrams.
// Usage: node --require ts-node/register src/render-diagram.ts INPUT.json OUTPUT_DIR
import { closeSync, existsSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from "node:fs";
import { join } from "node:path";
import { diagramSvg, researchDiagram } from "./vendor/research-diagram";

const SOURCE_REF_MAX = 160;
const OUTPUT_NAMES = ["diagram.json", "diagram.svg", "metadata.json", "diagram.txt"] as const;

type ProcessSpec = { sourceRef: string; steps: string[]; cycle?: boolean };
type DecisionSpec = { sourceRef: string; steps: { question: string; no: string }[]; yes: string };
export type DiagramSpec = ProcessSpec | DecisionSpec;

export interface RenderedDiagram {
  spec: DiagramSpec;
  sourceRef: string;
  label: string;
  alt: string;
  svg: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireExactKeys(value: Record<string, unknown>, required: string[], optional: string[], where: string): void {
  const allowed = new Set([...required, ...optional]);
  const unexpected = Object.keys(value).filter(key => !allowed.has(key));
  if (unexpected.length) throw new Error(`${where}: unexpected key(s) ${unexpected.join(", ")}`);
  const missing = required.filter(key => !Object.prototype.hasOwnProperty.call(value, key));
  if (missing.length) throw new Error(`${where}: missing key(s) ${missing.join(", ")}`);
}

// Mirrors the vendor label rule with its own length bound.
function plainText(value: unknown, max: number, where: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[<>\x00-\x1f]/.test(value)) {
    throw new Error(`${where} must be nonblank plain text of at most ${max} characters without angle brackets or control characters`);
  }
  return value.trim().replace(/\s+/g, " ");
}

export function validateSpec(value: unknown): DiagramSpec {
  if (!isPlainObject(value)) throw new Error("Diagram spec must be a JSON object");
  plainText(value.sourceRef, SOURCE_REF_MAX, "sourceRef");
  const { steps } = value;
  if (!Array.isArray(steps) || steps.length < 2 || steps.length > 6) throw new Error("steps must be a list of 2–6 entries");

  if (steps.every(step => typeof step === "string")) {
    requireExactKeys(value, ["sourceRef", "steps"], ["cycle"], "Process spec");
    if (value.cycle !== undefined && typeof value.cycle !== "boolean") throw new Error("cycle must be a boolean");
    return value as ProcessSpec;
  }
  if (steps.every(isPlainObject)) {
    requireExactKeys(value, ["sourceRef", "steps", "yes"], [], "Decision spec");
    steps.forEach((step, i) => requireExactKeys(step, ["question", "no"], [], `Decision step ${i + 1}`));
    if (typeof value.yes !== "string") throw new Error("yes must be a string");
    return value as DecisionSpec;
  }
  throw new Error("steps must be all strings (process) or all {question, no} objects (decision tree)");
}

function assertSelfContainedSvg(svg: string): void {
  const markup = svg.replace(/>[^<]*</g, "><");
  if (/<(script|image|foreignObject|use|style)\b|\bhref\s*=|\bon\w+\s*=|url\s*\(/i.test(markup)) {
    throw new Error("Rendered SVG contains active content or external references");
  }
}

export function renderDiagram(value: unknown): RenderedDiagram {
  const spec = validateSpec(value);
  const sourceRef = plainText(spec.sourceRef, SOURCE_REF_MAX, "sourceRef");
  const { sourceRef: _omitted, ...drawing } = spec;
  const diagram = researchDiagram(JSON.stringify(drawing));
  let svg: string;
  try {
    svg = diagramSvg(diagram.dot);
  } catch (error) {
    const reason = (error as NodeJS.ErrnoException).code === "ENOENT"
      ? "Graphviz dot was not found on PATH"
      : (error as Error).message;
    throw new Error(`Graphviz rendering failed: ${reason}`);
  }
  assertSelfContainedSvg(svg);
  return { spec, sourceRef, label: "Generated: " + diagram.caption, alt: diagram.alt, svg };
}

function readSpec(inputPath: string): unknown {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(inputPath));
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Input is not valid JSON: ${(error as Error).message}`);
  }
}

function checkDestination(outputDir: string): void {
  if (!existsSync(outputDir) || !statSync(outputDir).isDirectory()) {
    throw new Error(`Output directory does not exist: ${outputDir}`);
  }
  const existing = OUTPUT_NAMES.filter(name => existsSync(join(outputDir, name)));
  if (existing.length) throw new Error(`Output directory already holds diagram output: ${existing.join(", ")}`);
}

function writeOutputs(outputDir: string, files: Record<(typeof OUTPUT_NAMES)[number], string>): void {
  const written: string[] = [];
  try {
    for (const name of OUTPUT_NAMES) {
      const path = join(outputDir, name);
      const fd = openSync(path, "wx");
      written.push(path);
      try {
        writeSync(fd, files[name]);
      } finally {
        closeSync(fd);
      }
    }
  } catch (error) {
    for (const path of written) {
      try { unlinkSync(path); } catch { /* best-effort rollback */ }
    }
    throw error;
  }
}

export function main(args: string[]): number {
  try {
    if (args.length !== 2) throw new Error("Usage: render-diagram INPUT.json OUTPUT_DIR");
    const [inputPath, outputDir] = args;
    checkDestination(outputDir);
    const rendered = renderDiagram(readSpec(inputPath));
    const { spec, sourceRef, label, alt, svg } = rendered;
    writeOutputs(outputDir, {
      "diagram.json": JSON.stringify(spec, null, 2) + "\n",
      "diagram.svg": svg + "\n",
      "metadata.json": JSON.stringify({ sourceRef, label, alt }, null, 2) + "\n",
      "diagram.txt": [label, sourceRef, alt].join("\n") + "\n",
    });
    return 0;
  } catch (error) {
    process.stderr.write(`render-diagram: ${(error as Error).message}\n`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
