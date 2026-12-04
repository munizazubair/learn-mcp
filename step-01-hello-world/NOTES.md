# Step 01 notes

Live URL: https://learn-mcp-step-01.munizazubairkhan.workers.dev/mcp

## Goal
Done when: my server is deployed as learn-mcp-step-01 on Cloudflare Workers, answers at /mcp, and both Claude and ChatGPT can call its tools; claude.png and chatgpt.png are saved in this folder.
By the end I want to understand what a remote MCP server is and how a public URL lets Claude and ChatGPT use it.

## What I built and why

I built a remote MCP server using Cloudflare Workers and deployed it with a public URL. The server provides two tools: `greet` and `get_time`. The `greet` tool takes a name as input and returns a personalized greeting, while `get_time` provides the current time for a specified timezone, which I tested using `Asia/Karachi`.

I connected my deployed MCP server to both Claude and ChatGPT as a custom connector and tested the tools successfully. To document the results, I captured screenshots of both integrations and saved them in the project folder as `claude.png` and `chatgpt.png`.

I built this project to understand how remote MCP servers work and how AI applications can connect to external tools through a public URL.

## How to run, test and deploy

- **Run locally:** `npm install`, then `npm run dev` — the MCP endpoint is at `http://127.0.0.1:8788/mcp` (Wrangler prints the port it actually picked; on this machine it was 8788, not the usual 8787). Test it with the MCP Inspector: `npx @modelcontextprotocol/inspector`, transport **Streamable HTTP**, paste the URL, then list and call the tools.
- **Test:** `npm test` — runs the Vitest suite in the Workers runtime: 20 concurrent `greet` calls, each response must carry its own name, proving the server keeps no state between requests.
- **Typecheck:** `npm run typecheck` (regenerates `worker-configuration.d.ts`, then runs `tsc`).
- **Deploy:** `npm run deploy` (Wrangler must be logged in: `npx wrangler whoami`). Live endpoint: `https://learn-mcp-step-01.munizazubairkhan.workers.dev/mcp`

**Troubleshooting: IPv6 TLS failure.** Testing the live URL from this machine with `curl` or Node can fail with `SSL/TLS alert handshake failure` / `SEC_E_ILLEGAL_MESSAGE` — the machine's IPv6 route to that hostname is broken, while IPv4 works fine. Force IPv4: `curl -4 <url>` or `node --dns-result-order=ipv4first ...`. Claude and ChatGPT connect from their own networks, so clients are not affected.



## Practice: 

1. B
2. D
3. A 
4. C
5. A
6. C
7. B
8. D
9. B
10. C

## Reflection

**Learned:** I learned how to build a remote MCP server, deploy it on Cloudflare Workers, use its public URL, and connect it to Claude and ChatGPT as custom connectors.

**Hard:** The Cloudflare deployment setup was a little challenging because my workers.dev subdomain was not registered. I resolved this by checking my Cloudflare account and registering a subdomain for it, then deploying.

**Next on my own:** I want to learn more about building remote MCP servers and explore how to create more useful tools for AI applications.