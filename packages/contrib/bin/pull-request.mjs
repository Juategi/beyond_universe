/** Longitudes del título y del resumen que se leen de un vistazo en el tablón del juego. */
export const TITLE = { min: 15, max: 90 };
export const SUMMARY = { min: 40, max: 280 };
export const SECTIONS = ["En pocas palabras", "Qué cambia al jugar", "Cómo probarlo"];

/** Texto de una sección de Markdown, sin los comentarios de la plantilla. `null` si no existe. */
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
 * Comprueba que una propuesta se entienda desde el tablón del juego. Devuelve los problemas encontrados.
 * @param {{ title: string, body: string | null }} pull
 * @returns {string[]}
 */
export function reviewPull({ title, body }) {
  const problems = [];
  const name = title.trim();
  if (name.length < TITLE.min || name.length > TITLE.max)
    problems.push(`El título debe tener entre ${TITLE.min} y ${TITLE.max} caracteres. Tiene ${name.length}.`);
  if (/^\w+(\([^)]*\))?!?:/.test(name))
    problems.push("El título no lleva prefijos técnicos como «feat:». Di qué notará quien juegue.");
  if (name.split(/\s+/).length < 3) problems.push("El título debe ser una frase, no un nombre suelto.");
  for (const heading of SECTIONS) {
    const text = section(body ?? "", heading);
    if (!text) problems.push(`Falta rellenar la sección «## ${heading}».`);
    else if (heading === SECTIONS[0] && (text.length < SUMMARY.min || text.length > SUMMARY.max))
      problems.push(
        `«${heading}» debe tener entre ${SUMMARY.min} y ${SUMMARY.max} caracteres. Tiene ${text.length}.`,
      );
  }
  return problems;
}
