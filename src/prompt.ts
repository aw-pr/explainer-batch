import fs from 'fs';
import path from 'path';

const SKILL_FILE = path.join(__dirname, '..', 'skill.md');

/**
 * Strips YAML frontmatter (--- ... ---) from a markdown string
 * and returns the body.
 */
function stripFrontmatter(content: string): string {
  const lines = content.split('\n');
  if (lines[0].trim() !== '---') return content;
  const closeIdx = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (closeIdx === -1) return content;
  return lines.slice(closeIdx + 1).join('\n').trimStart();
}

export type SystemPromptStyle = 'relaxed';

const EDITORIAL_BOUNDARY = '## Headline rules';

const RELAXED_EDITORIAL_BRIEF = `## Editorial brief

State only what the paper supports. No invented statistics, quotes, metaphors or conclusions. Match the paper's own confidence and hedges. Headlines and pills claim no more than the body. Every number in them appears in the body. Make no claims about other researchers' motives or the whole field.

Write for an intelligent reader from outside the field. Gloss each technical or statistical term on first use, including in pills. Keep the tone calm and neutral.

Within the format, schema, figure and chart rules above, which stay authoritative, vary the structure, rhythm and order of the prose to fit the paper; nothing here prescribes how a section opens or closes.

Use British English throughout, with no em dashes.`;

function loadSkillPrompt(): string {
  return stripFrontmatter(fs.readFileSync(SKILL_FILE, 'utf8')).trimEnd()
    .replace(/^<!-- CONTRACT-V2-(?:BEGIN|END) -->\r?\n/gm, '');
}

export function buildSystemPrompt(style?: SystemPromptStyle): string {
  const prompt = loadSkillPrompt();
  if (style !== 'relaxed') return prompt;
  const boundary = prompt.indexOf(EDITORIAL_BOUNDARY);
  if (boundary === -1) throw new Error(`skill.md has no "${EDITORIAL_BOUNDARY}" section to relax`);
  return prompt.slice(0, boundary) + RELAXED_EDITORIAL_BRIEF;
}

export function buildUserInstruction(expectedDate: string, focusHint?: string, pinnedFigure?: string, citationKnown = false): string {
  const base = [
    'Create a JSON explainer for this paper following the skill instructions.',
    'Use the figures to understand the paper, but take every number from its text and tables. Put value grids (metric × system breakdowns) in `table` blocks; draw a chart only when every value in it is stated in the text or a table, per skill.md, and prefer a table when in doubt. Name the lead figure in `figure_request` (its label as the paper prints it and a one-sentence why), or set it to null. Never emit an `image` block: the figure pipeline locates and attaches the figure. Never invent figure content.',
    'When a visual detail is unclear, state the uncertainty or omit it rather than guessing.',
    citationKnown
      ? "The paper's citation is already known: set `citation` to null."
      : "Fill `citation` from the paper's front matter: the authors in order, the year, the full title, the venue and a URL.",
    'Return only a valid JSON object. The first character must be { and the last must be }. No code fences, no explanation.',
    ...(pinnedFigure !== undefined ? [`A sidecar pins ${pinnedFigure} as the lead figure; set \`figure_request.label\` to it and write \`why\` for it.`] : []),
  ].join(' ');

  const hint = focusHint?.trim();
  if (!hint) return base;

  const emphasis = [
    '',
    '',
    'READER EMPHASIS FOR THIS PAPER',
    hint,
    'Weight the pills, sections, and charts toward this angle where the paper supports it. If the paper does not cover it, do not invent content; stay faithful to the source.',
  ].join('\n');

  return base + emphasis;
}
