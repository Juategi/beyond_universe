import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App, PlayMenu } from "./App";
import { SettingsScreen } from "./menu/SettingsScreen";
import { DEFAULT_SETTINGS } from "./settings";

const noop = () => {};

describe("App", () => {
  it("muestra las cuatro secciones activas", () => {
    const html = renderToString(<App />);
    for (const label of ["PLAY", "COMMUNITY", "CONTRIBUTE", "SETTINGS"]) expect(html).toContain(label);
    expect(html).not.toContain('disabled=""');
    expect(html).toContain("propuestas y votaciones");
  });

  it("PLAY ofrece mundos locales; conectar y explorar servidores están activos", () => {
    const html = renderToString(<PlayMenu onServers={noop} onLocal={noop} onBack={noop} />);
    expect(html).toContain("MUNDOS LOCALES");
    expect(html).toContain("CONECTAR A SERVIDOR");
    expect(html).toContain("EXPLORAR SERVIDORES");
    expect(html).not.toContain('disabled=""');
  });

  it("SETTINGS muestra los ajustes y marca como pendiente lo que no existe", () => {
    const html = renderToString(<SettingsScreen settings={DEFAULT_SETTINGS} onChange={noop} onBack={noop} />);
    for (const label of ["Renderizado", "Resolución", "Sensibilidad", "Invertir el eje vertical", "AUDIO"])
      expect(html).toContain(label);
    expect(html.match(/class="pending"/g)).toHaveLength(2);
  });
});
