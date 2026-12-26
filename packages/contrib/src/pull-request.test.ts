import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { reviewPull, SECTIONS } from "../bin/pull-request.mjs";

const title = "Lluvia suave que oscurece el suelo al empezar a caer";
const body = `## En pocas palabras

Cada pocos minutos llueve durante un rato y el suelo se ve mojado.

## Qué cambia al jugar

Se ven gotas alrededor del personaje.

## Cómo probarlo

Abre el juego y espera un minuto.
`;

describe("Texto de una pull request", () => {
  it("acepta una propuesta que se entiende desde el tablón", () => {
    expect(reviewPull({ title, body })).toEqual([]);
    expect(reviewPull({ title, body: body.replaceAll("\n", "\r\n") })).toEqual([]);
  });
  it.each([
    "feat: lluvia en el suelo del mundo",
    "fix(engine)!: corrige la lluvia",
    "Lluvia",
    "x ".repeat(60),
  ])("rechaza el título «%s»", (bad) => expect(reviewPull({ title: bad, body })).not.toEqual([]));
  it("exige las secciones rellenas y un resumen breve", () => {
    expect(reviewPull({ title, body: null })).toHaveLength(SECTIONS.length);
    expect(
      reviewPull({ title, body: body.replace("Abre el juego y espera un minuto.", "<!-- pasos -->") }),
    ).toEqual(["Falta rellenar la sección «## Cómo probarlo»."]);
    expect(reviewPull({ title, body: body.replace("Cada pocos", "Cada pocos ".repeat(40)) })[0]).toContain(
      "280",
    );
  });
  it("la plantilla incluye todas las secciones y no pasa sin rellenar", async () => {
    const template = await readFile(
      new URL("../../../.github/pull_request_template.md", import.meta.url),
      "utf8",
    );
    for (const heading of SECTIONS) expect(template).toContain("## " + heading);
    expect(reviewPull({ title, body: template })).toHaveLength(SECTIONS.length);
  });
});
