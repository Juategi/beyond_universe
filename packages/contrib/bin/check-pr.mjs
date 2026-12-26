// Comprueba el título y la descripción de una pull request. No necesita instalar dependencias.
//   node packages/contrib/bin/check-pr.mjs "Título" descripcion.md
// En GitHub Actions, sin argumentos, lee el evento de la pull request.
import { readFile } from "node:fs/promises";
import { reviewPull } from "./pull-request.mjs";

const [title, file] = process.argv.slice(2);
const event = process.env.GITHUB_EVENT_PATH;
let pull;
if (title && file) pull = { title, body: await readFile(file, "utf8") };
else if (event) pull = JSON.parse(await readFile(event, "utf8")).pull_request;
if (!pull) {
  console.error('Uso: node packages/contrib/bin/check-pr.mjs "Título" descripcion.md');
  process.exit(2);
}
const problems = reviewPull(pull);
if (problems.length) {
  console.error("La propuesta aún no se entiende bien desde el juego:\n- " + problems.join("\n- "));
  process.exit(1);
}
console.log("El título y la descripción están listos para el tablón.");
