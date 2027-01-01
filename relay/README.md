# Claude relay

Lets Claude read and change the smoking log. The app's data lives on the phone, where nothing can call it, so this
small Cloudflare Worker sits in between: the open app sends a copy of the log and collects edits every 20 seconds;
Claude reads the copy and leaves edits through MCP tools.

## Set up (once)

1. Cloudflare dashboard > **Workers & Pages > Create > Import a repository**, pick this repo.
   - Project name: `jibi-relay` (must match `wrangler.jsonc`)
   - Advanced settings > Path / root directory: `relay`
   - Build command: empty. Deploy command: `npx wrangler deploy`

   Or from a computer: `cd relay && npm install && npx wrangler deploy`.
2. In the app: **Settings > Claude**, type the Worker's address (`jibi-relay.<account>.workers.dev`), **Connect**,
   then copy what the next step needs.
3. Give Claude access, either way:
   - **Connector:** Customize > Connectors > Add custom connector, paste the **connector address**, no sign-in.
   - **API** (e.g. a Claude Code session): save the **key** as a bearer credential for the Worker's host, then POST
     JSON-RPC to `/mcp`, e.g. `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_smoking_log","arguments":{}}}`.

## What it holds

- The last 90 days of smokes, brands, packs left, the time zone, waiting edits and the last 30 results. No payments or people.
- Disconnecting in the app erases it. Otherwise it erases itself 90 days after the app's last visit.

## Security

- The connector address contains Claude's key: whoever has it can read and change the smoking log. To replace it, disconnect and
  connect again. Request logs are off for that reason.
- That key is a one-way hash of the app's own key, so it can't be used to pose as the app.
- Anyone who knows the Worker's address could open their own, separate mailbox on it. They can't see yours.

## Adding more than cigarettes

Tools are in `src/mcp.js`; the app applies edits in `src/lib/claude-sync.ts` (`buildSnapshot` and `applyEdit`).
