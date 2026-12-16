// Shared with Promo Flow. Keep this module self-contained for offline imports.
import { execFileSync } from "node:child_process";

export const diagramVersion = "v1";

function label(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 80 || /[<>\x00-\x1f]/.test(value)) {
    throw new Error("Diagram labels must be short plain text");
  }
  return value.trim().replace(/\s+/g, " ");
}

function quote(text: string): string {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length < 21) lines[lines.length - 1] += " " + word;
    else lines.push(word);
  }
  return JSON.stringify(lines.join("\n"));
}

// Only quoted labels enter DOT. The model cannot supply directives or asset paths.
export function researchDiagram(json: string) {
  const { steps, cycle, yes } = JSON.parse(json);
  if (!Array.isArray(steps) || steps.length < 2 || steps.length > 6) throw new Error("Expected 2–6 diagram steps");
  const decisions = typeof steps[0] !== "string";
  if (decisions ? cycle !== undefined : yes !== undefined || (cycle !== undefined && typeof cycle !== "boolean")) {
    throw new Error("Expected either a decision tree or a process");
  }
  const questions = steps.map(step => label(decisions ? step?.question : step));
  const stops = decisions ? steps.map(step => label(step?.no)) : [];
  const outcome = decisions ? label(yes) : undefined;
  const spec = decisions
    ? { steps: questions.map((question, i) => ({ question, no: stops[i] })), yes: outcome }
    : { steps: questions, cycle: cycle === true };
  const token = diagramVersion + "." + Buffer.from(JSON.stringify(spec)).toString("base64url");
  const caption = decisions ? "Decision tree" : cycle ? "Process cycle" : "Process steps";
  const alt = decisions
    ? questions.map((q, i) => q + " No: " + stops[i] + ". Yes: ").join("") + outcome
    : [...questions, ...(cycle ? [questions[0]] : [])].join(" → ");
  const navy = 'fillcolor="#253453", fontcolor="#FFFFFF"';
  const dot = [
    'digraph report {',
    'graph [bgcolor="transparent", ranksep=.36, nodesep=.10, pad=.04, outputorder=edgesfirst]',
    'node [shape=box, style="filled", fontname="Arial", fontsize=16, fontcolor="#1E3047", color="#253453", fillcolor="#FFFFFF", margin=".09,.09"]',
    'edge [fontname="Arial", fontsize=14, fontcolor="#1E3047", color="#6B7A90", arrowsize=.65, penwidth=1.2]',
  ];
  questions.forEach((question, i) => {
    dot.push(`n${i} [label=${quote(question)}${decisions || i === 0 ? ", " + navy : ""}]`);
    if (decisions) {
      dot.push(`{rank=same; n${i}; r${i} [label=${quote(stops[i])}]}`);
      dot.push(`n${i} -> r${i} [label="  No  "]`);
      if (i) dot.push(`r${i - 1} -> r${i} [style=invis, weight=20]`);
    }
    if (i) dot.push(`n${i - 1} -> n${i} [weight=20,label="${decisions ? "  Yes" : ""}"]`);
  });
  const last = "n" + (steps.length - 1);
  if (outcome) dot.push(`outcome [label=${quote(outcome)}, penwidth=2.2]`, last + ' -> outcome [weight=20,label="  Yes"]');
  else if (cycle) dot.push(last + ':e -> n0:e [constraint=false]');
  return { token, caption, alt, dot: dot.join("\n") + "\n}" };
}

export function diagramFromToken(token: string) {
  const [version, encoded] = token.split(".");
  if (version !== diagramVersion || !encoded) throw new Error("Unsupported research diagram version");
  const diagram = researchDiagram(Buffer.from(encoded, "base64url").toString("utf8"));
  if (diagram.token !== token) throw new Error("Invalid research diagram specification");
  return diagram;
}

export function diagramSvg(dot: string): string {
  const run = (format: string, args: string[] = []) => execFileSync("dot", ["-T" + format, ...args], {
    input: dot, encoding: "utf8", timeout: 5000, maxBuffer: 200000, stdio: ["pipe", "pipe", "pipe"],
  });
  // Measure with the installed Graphviz font before aligning every box to the widest label.
  const nodes = run("plain").split("\n").filter(line => line.startsWith("node ")).map(line => line.split(" "));
  if (!nodes.length) throw new Error("Graphviz returned no nodes");
  const maximum = (column: number) => Math.max(column === 4 ? 2.15 : 0, ...nodes.map(node => Number(node[column]))) + 0.02;
  const svg = run("svg", ["-Nwidth=" + maximum(4), "-Nheight=" + maximum(5)]);
  const body = svg.slice(svg.indexOf("<svg ")).replace(/<!--[\s\S]*?-->/g, "").replace(/>\s+</g, "><").trim();
  if (!body.startsWith("<svg ") || !body.endsWith("</svg>")) throw new Error("Missing SVG");
  return body;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function diagramFigure(diagram: ReturnType<typeof researchDiagram>, svg: string, src?: string): string {
  const alt = escapeHtml(diagram.alt);
  const image = src
    ? `<a href="${src}"><img src="${src}" alt="${alt}"></a>`
    : svg ? svg.replace("<svg ", `<svg role="img" aria-label="${alt}" style="display:block;width:100%;max-width:20rem;height:auto;margin:auto" `) : alt;
  return `<figure class="delegation-figure" data-research-diagram="${diagram.token}">${image}<figcaption>${diagram.caption}</figcaption></figure>`;
}
