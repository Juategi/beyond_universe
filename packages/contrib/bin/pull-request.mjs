/** Title and summary lengths that can be read at a glance on the game's board. */
export const TITLE = { min: 15, max: 90 };
export const SUMMARY = { min: 40, max: 280 };
export const SECTIONS = ["In a few words", "What changes in the game", "How to try it"];

/** Text of a Markdown section, without the template comments. `null` if it does not exist. */
function section(body, name) {
  const lines = body
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .split("\n");
  const title = (line) => /^#{1,6}\s+(.*)$/.exec(line)?.[1]?.trim().toLowerCase();
  const start = lines.findIndex((line) => title(line) === name.toLowerCase());
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => title(line) !== undefined);
  return rest
    .slice(0, end < 0 ? undefined : end)
    .join("\n")
    .trim();
}

/**
 * Checks that a proposal can be understood from the game's board. Returns the problems found.
 * @param {{ title: string, body: string | null }} pull
 * @returns {string[]}
 */
export function reviewPull({ title, body }) {
  const problems = [];
  const name = title.trim();
  if (name.length < TITLE.min || name.length > TITLE.max)
    problems.push(
      `The title must be between ${TITLE.min} and ${TITLE.max} characters. It has ${name.length}.`,
    );
  if (/^\w+(\([^)]*\))?!?:/.test(name))
    problems.push("The title takes no technical prefixes such as “feat:”. Say what players will notice.");
  if (name.split(/\s+/).length < 3) problems.push("The title must be a sentence, not a bare name.");
  for (const heading of SECTIONS) {
    const text = section(body ?? "", heading);
    if (!text) problems.push(`The “## ${heading}” section is not filled in.`);
    else if (heading === SECTIONS[0] && (text.length < SUMMARY.min || text.length > SUMMARY.max))
      problems.push(
        `“${heading}” must be between ${SUMMARY.min} and ${SUMMARY.max} characters. It has ${text.length}.`,
      );
  }
  return problems;
}
