import { NextResponse } from "next/server";
import { isAgentConnected, listAgents } from "../../../../server/wsRelay";

/**
 * GET /api/bridge/status
 *
 * Returns the connection status of the local agent.
 * The frontend polls this to show the green/red connection indicator.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");

  if (token) {
    return NextResponse.json({
      connected: isAgentConnected(token),
    });
  }

  // Admin: list all connected agents (no token filter)
  return NextResponse.json({
    agents: listAgents(),
  });
}
