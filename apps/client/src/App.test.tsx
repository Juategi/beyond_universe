import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App, PlayMenu } from "./App";
import { SettingsScreen } from "./menu/SettingsScreen";
import { DEFAULT_SETTINGS } from "./settings";

const noop = () => {};

describe("App", () => {
  it("muestra el menú con PLAY y SETTINGS activos; COMMUNITY y CONTRIBUTE pendientes", () => {
    const html = renderToString(<App />);
    for (const label of ["PLAY", "COMMUNITY", "CONTRIBUTE", "SETTINGS"]) expect(html).toContain(label);
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    expect(html).toContain("pendiente · fase 6");
    expect(html).toContain("pendiente · fase 8");
    expect(html).toContain("Fase 5");
  });

  it("PLAY ofrece mundos locales; conectar y explorar servidores están pendientes", () => {
    const html = renderToString(<PlayMenu onLocal={noop} onBack={noop} />);
    expect(html).toContain("MUNDOS LOCALES");
    expect(html).toContain("CONECTAR A SERVIDOR");
    expect(html).toContain("EXPLORAR SERVIDORES");
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    expect(html.match(/pendiente · fase 9/g)).toHaveLength(2);
  });

  it("SETTINGS muestra los ajustes y marca como pendiente lo que no existe", () => {
    const html = renderToString(<SettingsScreen settings={DEFAULT_SETTINGS} onChange={noop} onBack={noop} />);
    for (const label of ["Renderizado", "Resolución", "Sensibilidad", "Invertir el eje vertical", "AUDIO"])
      expect(html).toContain(label);
    expect(html.match(/class="pending"/g)).toHaveLength(2);
  });
});
