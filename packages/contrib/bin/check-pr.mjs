// Checks the title and description of a pull request. No dependencies need to be installed.
//   node packages/contrib/bin/check-pr.mjs "Title" description.md
// In GitHub Actions, with no arguments, it reads the pull request event.
import { readFile } from "node:fs/promises";
import { reviewPull } from "./pull-request.mjs";

const [title, file] = process.argv.slice(2);
const event = process.env.GITHUB_EVENT_PATH;
let pull;
if (title && file) pull = { title, body: await readFile(file, "utf8") };
else if (event) pull = JSON.parse(await readFile(event, "utf8")).pull_request;
if (!pull) {
  console.error('Usage: node packages/contrib/bin/check-pr.mjs "Title" description.md');
  process.exit(2);
}
const problems = reviewPull(pull);
if (problems.length) {
  console.error("The proposal is not clear enough from the game yet:\n- " + problems.join("\n- "));
  process.exit(1);
}
console.log("The title and description are ready for the board.");
