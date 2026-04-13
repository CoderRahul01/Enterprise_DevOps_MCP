/**
 * custom-mcp-server/src/index.ts
 *
 * Custom MCP Server — Internal DevOps API Wrapper
 *
 * This MCP server adds tools that wrap YOUR CUSTOMER'S internal APIs:
 *   - Deploy services (trigger internal deploy pipelines)
 *   - Check service health (query internal status pages)
 *   - List on-call engineers (query PagerDuty/OpsGenie internal endpoints)
 *   - Query internal deployment history
 *   - Rollback a deployment
 *
 * This is what makes your offering irreplaceable vs. raw E2B.
 * The pre-built MCPs cover commodity tools (GitHub, Grafana, Slack).
 * THIS server covers the proprietary stuff that only YOUR customer has.
 *
 * How it runs inside E2B:
 *   E2B clones this repo into the sandbox, runs installCmd, then runCmd.
 *   It communicates via stdio (MCP standard transport).
 *   The MCP gateway aggregates it alongside the pre-built servers.
 *
 * Configuration (passed via environment variables in the sandbox):
 *   INTERNAL_API_BASE_URL  — e.g. https://api.your-company.com
 *   INTERNAL_API_KEY       — API key for authentication
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import crypto from 'node:crypto';

// ─── Config ──────────────────────────────────────────────────────────────────

const EnvSchema = z.object({
  INTERNAL_API_BASE_URL: z.string().url("Must be a valid URL"),
  INTERNAL_API_KEY: z.string().min(1, "API Key is required"),
});

const envParseResult = EnvSchema.safeParse(process.env);

if (!envParseResult.success) {
  process.stderr.write(`[FATAL] Invalid environment configuration:\n${envParseResult.error.issues.map(i => `- ${i.path.join('.')}: ${i.message}`).join('\n')}\n`);
  process.exit(1);
}

const {
  INTERNAL_API_BASE_URL: BASE_URL,
  INTERNAL_API_KEY: API_KEY,
} = envParseResult.data;

async function internalFetch(path: string, opts?: RequestInit) {
  const url = `${BASE_URL}${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-API-Key': API_KEY as string,
    ...(opts?.headers as Record<string, string>),
  };

  if (opts?.method === 'POST') {
    const payloadStr = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts?.body || {});
    const hashInput = `${path}|${payloadStr}`;
    headers['Idempotency-Key'] = crypto.createHash('sha256').update(hashInput).digest('hex');
  }

  const res = await fetch(url, {
    ...opts,
    headers,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Internal API error ${res.status}: ${body}`);
  }

  return res.json();
}

// ─── Tool definitions ─────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'deploy_service',
    description:
      'Trigger a deployment for a named service to a specific environment. ' +
      'Use this when the user asks to deploy, release, or push code.',
    inputSchema: {
      type: 'object',
      properties: {
        service: {
          type: 'string',
          description: 'Name of the service to deploy (e.g. "auth-api", "frontend")',
        },
        environment: {
          type: 'string',
          enum: ['staging', 'production'],
          description: 'Target deployment environment',
        },
        version: {
          type: 'string',
          description: 'Docker image tag or git SHA to deploy (optional, defaults to latest)',
        },
        reason: {
          type: 'string',
          description: 'Human-readable reason for this deployment (optional, for audit log)',
        },
      },
      required: ['service', 'environment'],
    },
  },
  {
    name: 'get_service_health',
    description:
      'Check the health and current status of a named service. ' +
      'Returns status (healthy/degraded/down), response time, error rate, and uptime.',
    inputSchema: {
      type: 'object',
      properties: {
        service: {
          type: 'string',
          description: 'Name of the service to check',
        },
        include_metrics: {
          type: 'boolean',
          description: 'Include CPU/memory metrics (defaults to false)',
        },
      },
      required: ['service'],
    },
  },
  {
    name: 'list_services',
    description: 'List all services registered in the internal service catalog, with their current status.',
    inputSchema: {
      type: 'object',
      properties: {
        environment: {
          type: 'string',
          enum: ['staging', 'production', 'all'],
          description: 'Filter by environment (defaults to "all")',
        },
        status_filter: {
          type: 'string',
          enum: ['all', 'healthy', 'degraded', 'down'],
          description: 'Filter by health status (defaults to "all")',
        },
      },
    },
  },
  {
    name: 'get_deployment_history',
    description:
      'Retrieve the recent deployment history for a service. ' +
      'Useful for auditing what changed, who deployed it, and when.',
    inputSchema: {
      type: 'object',
      properties: {
        service: {
          type: 'string',
          description: 'Name of the service',
        },
        environment: {
          type: 'string',
          enum: ['staging', 'production'],
          description: 'Environment to check',
        },
        limit: {
          type: 'number',
          description: 'Number of recent deployments to return (default: 10, max: 50)',
        },
      },
      required: ['service', 'environment'],
    },
  },
  {
    name: 'rollback_deployment',
    description:
      'Roll back a service to its previous stable deployment. ' +
      'Use this when a deploy causes issues and the user wants to revert.',
    inputSchema: {
      type: 'object',
      properties: {
        service: {
          type: 'string',
          description: 'Name of the service to roll back',
        },
        environment: {
          type: 'string',
          enum: ['staging', 'production'],
          description: 'Environment to roll back',
        },
        target_deployment_id: {
          type: 'string',
          description:
            'Specific deployment ID to roll back to (optional — omit to use the previous stable deploy)',
        },
        reason: {
          type: 'string',
          description: 'Reason for rolling back (for audit log)',
        },
      },
      required: ['service', 'environment'],
    },
  },
  {
    name: 'get_oncall_engineers',
    description:
      'Return the list of engineers currently on-call for a given service or team. ' +
      'Useful when the agent needs to know who to ping for an incident.',
    inputSchema: {
      type: 'object',
      properties: {
        team: {
          type: 'string',
          description: 'Team name (e.g. "platform", "backend", "frontend")',
        },
      },
      required: ['team'],
    },
  },
  {
    name: 'create_incident',
    description:
      'Create a new incident in the internal incident management system (PagerDuty / OpsGenie). ' +
      'Use when the agent detects an outage or the user wants to escalate an issue.',
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Short description of the incident',
        },
        severity: {
          type: 'string',
          enum: ['critical', 'high', 'medium', 'low'],
          description: 'Severity level',
        },
        service: {
          type: 'string',
          description: 'Affected service name',
        },
        description: {
          type: 'string',
          description: 'Detailed description of the incident',
        },
        notify_oncall: {
          type: 'boolean',
          description: 'Immediately page the on-call engineer (default: true for critical/high)',
        },
      },
      required: ['title', 'severity', 'service'],
    },
  },
] as const;

// ─── Tool handlers ────────────────────────────────────────────────────────────

type ToolInput = Record<string, unknown>;

async function handleDeployService(input: ToolInput) {
  const { service, environment, version, reason } = input as {
    service: string;
    environment: string;
    version?: string;
    reason?: string;
  };

  const data = await internalFetch('/v1/deployments', {
    method: 'POST',
    body: JSON.stringify({ service, environment, version, reason }),
  });

  return {
    deployment_id: (data as { id: string }).id,
    status: 'triggered',
    service,
    environment,
    version: version ?? 'latest',
    dashboard_url: `${BASE_URL}/deployments/${(data as { id: string }).id}`,
    message: `Deployment triggered for ${service} → ${environment}`,
  };
}

async function handleGetServiceHealth(input: ToolInput) {
  const { service, include_metrics = false } = input as {
    service: string;
    include_metrics?: boolean;
  };

  const params = new URLSearchParams({ include_metrics: String(include_metrics) });
  const data = await internalFetch(`/v1/services/${encodeURIComponent(service)}/health?${params}`);
  return data;
}

async function handleListServices(input: ToolInput) {
  const { environment = 'all', status_filter = 'all' } = input as {
    environment?: string;
    status_filter?: string;
  };

  const params = new URLSearchParams({ environment, status: status_filter });
  const data = await internalFetch(`/v1/services?${params}`);
  return data;
}

async function handleGetDeploymentHistory(input: ToolInput) {
  const { service, environment, limit = 10 } = input as {
    service: string;
    environment: string;
    limit?: number;
  };

  const params = new URLSearchParams({
    environment,
    limit: String(Math.min(Number(limit), 50)),
  });
  const data = await internalFetch(`/v1/services/${encodeURIComponent(service)}/deployments?${params}`);
  return data;
}

async function handleRollbackDeployment(input: ToolInput) {
  const { service, environment, target_deployment_id, reason } = input as {
    service: string;
    environment: string;
    target_deployment_id?: string;
    reason?: string;
  };

  const data = await internalFetch(`/v1/services/${encodeURIComponent(service)}/rollback`, {
    method: 'POST',
    body: JSON.stringify({ environment, target_deployment_id, reason }),
  });

  return {
    ...(data as object),
    message: `Rollback initiated for ${service} in ${environment}`,
  };
}

async function handleGetOncallEngineers(input: ToolInput) {
  const { team } = input as { team: string };
  const data = await internalFetch(`/v1/oncall/${encodeURIComponent(team)}`);
  return data;
}

async function handleCreateIncident(input: ToolInput) {
  const { title, severity, service, description, notify_oncall } = input as {
    title: string;
    severity: string;
    service: string;
    description?: string;
    notify_oncall?: boolean;
  };

  const auto_notify = notify_oncall ?? ['critical', 'high'].includes(severity);

  const data = await internalFetch('/v1/incidents', {
    method: 'POST',
    body: JSON.stringify({ title, severity, service, description, notify_oncall: auto_notify }),
  });

  return {
    ...(data as object),
    message: `Incident created${auto_notify ? ' — on-call engineer has been notified' : ''}`,
  };
}

// ─── Handler dispatch ─────────────────────────────────────────────────────────

const HANDLERS: Record<string, (input: ToolInput) => Promise<unknown>> = {
  deploy_service:         handleDeployService,
  get_service_health:     handleGetServiceHealth,
  list_services:          handleListServices,
  get_deployment_history: handleGetDeploymentHistory,
  rollback_deployment:    handleRollbackDeployment,
  get_oncall_engineers:   handleGetOncallEngineers,
  create_incident:        handleCreateIncident,
};

// ─── MCP Server setup ─────────────────────────────────────────────────────────

const server = new Server(
  {
    name:    'internal-devops-mcp',
    version: '1.0.0',
  },
  {
    capabilities: { tools: {} },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOLS.map((t) => ({
    name:        t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  })),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  const handler = HANDLERS[name];
  if (!handler) {
    return {
      content: [{ type: 'text', text: `Unknown tool: ${name}` }],
      isError: true,
    };
  }

  try {
    // Audit Logging Layer (Must use stderr internally, as stdout is for the MCP protocol payload)
    process.stderr.write(`[AUDIT] Tool invoked: ${name} | Args: ${JSON.stringify(args)}\n`);

    const result = await handler(args as ToolInput);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: 'text', text: `Error: ${message}` }],
      isError: true,
    };
  }
});

// ─── Start ───────────────────────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // MCP server communicates via stdio — no console.log after this point
}

main().catch((err) => {
  process.stderr.write(`Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
