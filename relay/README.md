# Claude relay

Lets Claude read and change the parts of the app you switch on: smoking, money, people, gym, food, prayer. The app's data lives on the phone, where nothing can call it, so this
small Cloudflare Worker sits in between: the open app sends a copy of what changed and collects edits every 20 seconds;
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
     JSON-RPC to `/mcp`, e.g. `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_smoking","arguments":{}}}`.

## What it holds

- Only the areas switched on in Settings > Claude: smoking (90 days), money (1 year), people, gym (6 months), food (2 months), prayer
  (4 months). Switching one off erases its copy.
- The time zone, waiting edits and the last 200 results.
- Disconnecting in the app erases it. Otherwise it erases itself 90 days after the app's last visit.

## Security

- The connector address contains Claude's key: whoever has it can read and change what you share. To replace it, disconnect and
  connect again. Request logs are off for that reason.
- That key is a one-way hash of the app's own key, so it can't be used to pose as the app.
- Anyone who knows the Worker's address could open their own, separate mailbox on it. They can't see yours.

## Adding more

- `src/tools.js`: the tools. Reading answers from the copy; changing checks the arguments and queues an edit.
- In the app, `src/lib/claude/snapshot.ts` builds the copy and `src/lib/claude/apply.ts` applies edits (same tool names),
  each in one transaction and at most once.
- An app that hasn't been reopened since an update refuses tools it doesn't know, so add to the app first.
