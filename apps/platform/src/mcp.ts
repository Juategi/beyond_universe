import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { files, newProposal, UNIVERSE_VERSION } from "@universe/shared";
import { z } from "zod";

export function agentServer(origin: string, token: string) {
  const url = new URL(origin);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname))
    throw new Error("HTTPS is required outside the local computer.");
  const server = new McpServer({ name: "universe", version: UNIVERSE_VERSION });
  async function request(path: string, method = "GET", input?: unknown) {
    const response = await fetch(url.origin + path, {
      method,
      headers: { authorization: "Bearer " + token, ...(input ? { "content-type": "application/json" } : {}) },
      ...(input ? { body: JSON.stringify(input) } : {}),
      redirect: "error",
    });
    const text = await response.text();
    return { isError: !response.ok, content: [{ type: "text" as const, text }] };
  }
  const identifier = z.object({ id: z.uuid() });
  const base = "/api/proposals";
  server.registerTool("openapi", { description: "Reads the REST contract." }, () => request("/docs/json"));
  server.registerTool(
    "source",
    {
      description: "Lists the official tree or reads a file, for example docs/PLUGINS.md.",
      inputSchema: z.object({ path: z.string().optional() }),
    },
    ({ path }) => request("/api/source" + (path ? "?path=" + encodeURIComponent(path) : "")),
  );
  server.registerTool("community", { description: "Reads proposals and results." }, () =>
    request("/api/community"),
  );
  server.registerTool(
    "create_proposal",
    { description: "Opens a draft and its branch.", inputSchema: newProposal },
    (input) => request(base, "POST", input),
  );
  server.registerTool(
    "write_files",
    { description: "Submits a commit and runs CI.", inputSchema: files.extend(identifier.shape) },
    ({ id, files }) => request(base + "/" + id + "/files", "POST", { files }),
  );
  for (const [name, op, method, description] of [
    ["proposal", "", "GET", "Reads status, checks and revision."],
    ["diff", "/diff", "GET", "Shows the changes."],
    ["run_checks", "/checks", "POST", "Runs CI again and generates the preview."],
    ["request_integration", "/integration", "POST", "Requests a vote after validation."],
  ] as const)
    server.registerTool(name, { inputSchema: identifier, description }, ({ id }) =>
      request(base + "/" + id + op, method),
    );
  return server;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const token = process.env.UNIVERSE_AGENT_TOKEN;
  if (!token) throw new Error("UNIVERSE_AGENT_TOKEN is missing.");
  await agentServer(process.env.UNIVERSE_URL ?? "http://127.0.0.1:3000", token).connect(
    new StdioServerTransport(),
  );
}
