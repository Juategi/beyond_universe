import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, it, vi } from "vitest";
import { agentServer } from "./mcp.js";

it("MCP expone las operaciones de agente y conserva la autorización de REST", async () => {
  const server = agentServer("http://127.0.0.1:3000", "ua_test");
  const client = new Client({ name: "prueba", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const call = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("denegado", { status: 403 }));
  try {
    await server.connect(a);
    await client.connect(b);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain("create_proposal");
    expect(names).not.toContain("vote");
    expect(names).not.toContain("merge");
    const result = await client.callTool({
      name: "create_proposal",
      arguments: { category: "system", target: "baliza", title: "Baliza", description: "Nueva señal" },
    });
    expect(result.isError).toBe(true);
    expect(call).toHaveBeenCalledWith(
      "http://127.0.0.1:3000/api/proposals",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ authorization: "Bearer ua_test" }),
      }),
    );
  } finally {
    call.mockRestore();
    await client.close();
    await server.close();
  }
});
