import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { userForToken } from "../commerce/auth";
import { createMcpServer } from "./server";

const rpcError = (status: number, message: string, headers: Record<string, string> = {}) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status, headers });

/** Stateless Streamable HTTP: any instance can serve any request, and the token is checked every time. */
export async function handleMcp(req: Request): Promise<Response> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const user = await userForToken(token, ["mcp", "genie"]);
  if (!user) return rpcError(401, "Unauthorized: send Authorization: Bearer <token>.", { "WWW-Authenticate": 'Bearer realm="twiggy"' });
  if (req.method !== "POST") return rpcError(405, "Method not allowed. This server is stateless; use POST.", { Allow: "POST" });

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await createMcpServer(user).connect(transport);
  return transport.handleRequest(req);
}
