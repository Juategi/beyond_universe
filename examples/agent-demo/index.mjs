import { pathToFileURL } from "node:url";

export async function demo(origin, token) {
  if (!token) throw new Error("UNIVERSE_AGENT_TOKEN is missing.");
  async function post(path, data) {
    const res = await fetch(origin + "/api/proposals" + path, {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify(data),
      redirect: "error",
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }
  const target = "beacon-" + crypto.randomUUID().slice(0, 8);
  const draft = await post("", {
    title: "Orientation beacon",
    description: "Adds a turquoise beacon to the editor palette.",
    category: "system",
    target,
  });
  const file = (path, content) => ({ path: "plugins/" + target + "/" + path, content });
  const result = await post("/" + draft.id + "/files", {
    files: [
      file(
        "plugin.json",
        JSON.stringify({
          id: target,
          version: "1.0.0",
          kind: "system",
          engine: "^0.1.0",
          entry: "dist/index.js",
          permissions: [],
        }),
      ),
      file(
        "src/index.ts",
        `import {CORE,definePlugin} from "@universe/plugin-sdk";
export default definePlugin({prefabs:{beacon:{label:"Turquoise beacon",components:{
 [CORE.Transform]:{position:[0,1.5,0]},
 [CORE.Renderable]:{shape:{kind:"cylinder",height:3,diameter:0.25},material:{color:"#7cf3d0"}}
}}}});`,
      ),
      file(
        "src/index.test.ts",
        `import {expect,it} from "vitest";
import plugin from "./index.js";
it("rests the beacon on the ground",()=>{
 const data=plugin.prefabs.beacon.components;
 expect(data["core:Transform"].position[1]).toBe(data["core:Renderable"].shape.height/2);
});`,
      ),
    ],
  });
  if (result.status !== "preview_ready") throw new Error(draft.id + " · " + result.report);
  console.log(origin + "/api/proposals/" + draft.id + "/artifact/preview");
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await demo(process.env.UNIVERSE_URL ?? "http://127.0.0.1:3000", process.env.UNIVERSE_AGENT_TOKEN);
