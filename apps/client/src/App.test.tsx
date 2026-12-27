import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App, PlayMenu } from "./App";
import { SettingsScreen } from "./menu/SettingsScreen";
import { DEFAULT_SETTINGS } from "./settings";

const noop = () => {};

describe("App", () => {
  it("shows the four active sections", () => {
    const html = renderToString(<App />);
    for (const label of ["PLAY", "COMMUNITY", "CONTRIBUTE", "SETTINGS"]) expect(html).toContain(label);
    expect(html).not.toContain('disabled=""');
    expect(html).toContain("proposals and votes");
  });

  it("PLAY offers local worlds; connecting to and browsing servers are active", () => {
    const html = renderToString(<PlayMenu onServers={noop} onLocal={noop} onBack={noop} />);
    expect(html).toContain("LOCAL WORLDS");
    expect(html).toContain("CONNECT TO SERVER");
    expect(html).toContain("BROWSE SERVERS");
    expect(html).not.toContain('disabled=""');
  });

  it("SETTINGS shows the settings and marks what does not exist as pending", () => {
    const html = renderToString(<SettingsScreen settings={DEFAULT_SETTINGS} onChange={noop} onBack={noop} />);
    for (const label of ["Rendering", "Resolution", "Sensitivity", "Invert vertical axis", "AUDIO"])
      expect(html).toContain(label);
    expect(html.match(/class="pending"/g)).toHaveLength(2);
  });
});
