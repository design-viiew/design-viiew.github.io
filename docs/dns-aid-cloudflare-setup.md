# Cloudflare Workers & DNS-AID Setup (Reaching ~100% Agent-Ready Score)

All remaining 5 checks that cannot run on static `*.github.io` are implemented and verified in [worker/index.js](../worker/index.js) and [wrangler.json](../wrangler.json):

- `Link` response headers (RFC 8288) on `/`, `/tour.html`, `/projects.html`
- Markdown for Agents (`Accept: text/markdown` -> `text/markdown; charset=utf-8` + `Vary: Accept`)
- MCP Server Card (SEP-2127) at `/mcp/server-card` + live Streamable HTTP MCP server at `POST /mcp`
- A2A Agent Card at `/.well-known/agent-card.json` + live A2A JSON-RPC endpoint at `POST /a2a`
- Proper `application/ai-catalog+json` and `application/linkset+json` headers + CORS

## 1. Deploy the Worker

From the repo root (after connecting a Cloudflare account with `npx wrangler login`):

```powershell
.\stage-site.ps1
npx wrangler deploy
```

## 2. Optional Custom Domain DNS-AID (`SVCB`) Records

Once you attach your own domain (e.g. `designview.example`) to Cloudflare DNS and route it to the Worker, add these DNS records:

```dns
agent.designview.example.           3600 IN SVCB 1 . alpn=h2,h3 proto=a2a well-known=agent-card.json
agent.designview.example.           3600 IN SVCB 2 . alpn=h2,h3 proto=mcp path=/mcp
_a2a._agents.designview.example.    3600 IN SVCB 0 agent.designview.example.
_mcp._agents.designview.example.    3600 IN SVCB 0 agent.designview.example.
_index._agents.designview.example.  3600 IN SVCB 1 designview.example. alpn=h2 well-known=ai-catalog.json
_catalog._agents.designview.example. 3600 IN TXT "url=https://designview.example/.well-known/ai-catalog.json"
```

Human browsers continue receiving the exact same HTML, 3D graphics, animations, and speed with zero visual change.
