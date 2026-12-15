import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("App", () => {
  it("muestra el menú con PLAY activo y el resto marcado como pendiente", () => {
    const html = renderToString(<App />);
    for (const label of ["PLAY", "COMMUNITY", "CONTRIBUTE", "SETTINGS"]) expect(html).toContain(label);
    expect(html.match(/disabled=""/g)).toHaveLength(3);
    expect(html).toContain("pendiente · fase 6");
  });
});
