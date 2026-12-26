import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createEvalUser, issueToken, profileSchema } from "@/lib/commerce/auth";
import { handleMcp } from "@/lib/mcp/handler";

export async function newUser(profile: Record<string, unknown> = {}) {
  const user = await createEvalUser(profileSchema.parse({ diet: "nonveg", allergens: [], city: "Bengaluru", ...profile }));
  return { user, token: await issueToken(user.id, "mcp", 60_000) };
}

/** The official MCP client talking to the real handler, minus the network. */
export async function connect(token: string) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://test.local/mcp"), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: (url, init) => handleMcp(new Request(url, init)),
    }),
  );
  return {
    client,
    async call(name: string, args: Record<string, unknown> = {}) {
      const r = await client.callTool({ name, arguments: args });
      const text = (r.content as { text: string }[])[0]!.text;
      const data = r.isError && !text.startsWith("{") ? { error: { code: "protocol", message: text } } : JSON.parse(text);
      return { ok: !r.isError, data, code: data.error?.code as string | undefined, text };
    },
  };
}
