# DevOps Agent MCP Template for E2B

An enterprise-grade E2B sandbox template that pre-bundles 5 DevOps MCP servers
into a single, instantly-ready environment — plus a custom MCP server for your
internal APIs.

---

## What's inside

| Layer | What it does |
|---|---|
| **E2B template** | Pre-pulls 5 MCP Docker images at build time → instant cold-start |
| **5 pre-built MCPs** | GitHub, CircleCI, Grafana, Slack, Kubernetes (from Docker catalog) |
| **Custom MCP server** | Wraps your internal APIs: deploy, rollback, health-check, incidents |
| **Agent example** | Claude claude-sonnet-4-20250514 agentic loop wired to all tools |

---

## Quick start

### 1. Install dependencies

```bash
npm install
cp .env.example .env
# Edit .env with your credentials
```

### 2. Build the E2B template (one-time, ~5 min)

```bash
npm run build:dev    # creates 'devops-agent-dev' template
npm run build:prod   # creates 'devops-agent-v1' template (8 CPU, 8GB RAM)
```

This pre-pulls all 5 MCP Docker images into the template snapshot.
After this, sandbox creation takes **< 2 seconds**.

### 3. Run the demo

```bash
npm run demo
```

This creates a sandbox, connects an MCP client, lists all available tools,
and makes a sample GitHub API call.

### 4. Run the AI agent

```bash
npm install @anthropic-ai/sdk
npx tsx src/agent-claude.ts
```

---

## Project structure

```
devops-mcp-agent/
├── src/
│   ├── devops-agent-template.ts   # E2B template definition (the "product")
│   ├── devops-sandbox.ts          # Sandbox factory (what customers import)
│   └── agent-claude.ts            # Claude agent example
├── scripts/
│   ├── build.dev.ts               # Build dev template
│   ├── build.prod.ts              # Build prod template
│   └── demo.ts                    # Live demo script
├── custom-mcp-server/             # Your custom internal-API MCP server
│   ├── src/
│   │   └── index.ts               # 7 tools: deploy, health, history, rollback, incidents
│   ├── package.json
│   └── tsconfig.json
├── .env.example
└── README.md
```

---

## Pre-built MCP servers

| Server | Key capabilities |
|---|---|
| `github-official` | Repos, PRs, issues, Actions, code search |
| `circleci` | Pipelines, builds, test results, workflow triggers |
| `grafana` | Dashboards, alerts, annotations, metrics queries |
| `slack` | Send messages, create channels, search messages |
| `kubernetes` | Pods, deployments, logs, kubectl operations |

---

## Custom MCP server tools

The `custom-mcp-server` adds 7 tools for internal systems:

| Tool | Description |
|---|---|
| `deploy_service` | Trigger a deployment for any service |
| `get_service_health` | Check health, error rate, response time |
| `list_services` | Service catalog with current status |
| `get_deployment_history` | Audit trail of recent deployments |
| `rollback_deployment` | Revert to previous stable deploy |
| `get_oncall_engineers` | Who is on-call for a given team |
| `create_incident` | Open an incident and page on-call |

Customize these in `custom-mcp-server/src/index.ts` to match your customer's API.

---

## Using with E2B (customer integration)

```typescript
import { createDevOpsSandbox } from 'devops-agent-mcp';

const { mcpUrl, mcpToken, cleanup } = await createDevOpsSandbox({
  githubToken:   process.env.GITHUB_TOKEN!,
  circleciToken: process.env.CIRCLECI_TOKEN!,
  grafanaApiKey: process.env.GRAFANA_API_KEY!,
  grafanaUrl:    process.env.GRAFANA_URL!,
  slackBotToken: process.env.SLACK_BOT_TOKEN!,
  slackTeamId:   process.env.SLACK_TEAM_ID!,
});

// One URL, one token — pass to ANY MCP-compatible AI framework
console.log(mcpUrl);   // https://sandbox-xyz.e2b.dev/mcp
console.log(mcpToken); // eyJhbGci...

// Works with: Claude, OpenAI Agents, LangGraph, CrewAI, LlamaIndex, etc.
await cleanup(); // kill sandbox when done
```

---

## Pricing this service to customers

| Package | What's included | Price |
|---|---|---|
| **Starter** | Template build + docs | $5,000 one-time |
| **Business** | + Custom MCP server for 1 internal API | $15,000 one-time |
| **Enterprise** | + Maintenance, SLA, 2 new MCPs/quarter | $2,000/month |

---

## Selling to E2B

1. Build and deploy this template to your E2B account
2. Record a Loom showing < 2s cold-start and the tool listing
3. DM `@e2b_dev` on Twitter or post in their Discord: `discord.gg/e2b`
4. Propose: "Official DevOps Agent template partner — rev share on enterprise referrals"

---

## License

MIT
