/**
 * src/devops-sandbox.ts
 *
 * Creates and manages a DevOps Agent sandbox with all 5 MCP tools
 * available at a single URL. This is the file your enterprise customers
 * (or your own agent wrapper) will import.
 *
 * Usage:
 *   const { sandbox, mcpUrl, mcpToken } = await createDevOpsSandbox(config);
 *   // Pass mcpUrl + mcpToken to any MCP-compatible LLM framework
 */

import { Sandbox, type McpServer } from 'e2b';

export interface DevOpsSandboxConfig {
  // GitHub
  githubToken: string;

  // CircleCI
  circleciToken: string;
  circleciUrl?: string; // defaults to https://circleci.com

  // Grafana
  grafanaApiKey: string;
  grafanaUrl: string; // e.g. https://your-org.grafana.net

  // Slack
  slackBotToken?: string;
  slackTeamId: string;
  slackChannelIds?: string; // comma-separated

  // Kubernetes — path to kubeconfig inside the sandbox filesystem
  kubeconfigPath?: string;

  // Optional: your custom internal-API MCP server (GitHub repo path)
  // e.g. "github/your-org/internal-devops-mcp"
  internalMcpRepo?: `github/${string}`;
  internalMcpRunCmd?: string;
  internalMcpInstallCmd?: string;
  internalMcpEnvs?: Record<string, string>;

  // Template to use (default: production)
  templateId?: string;

  // Sandbox timeout in milliseconds (default: 5 minutes)
  timeoutMs?: number;
}

export interface DevOpsSandboxResult {
  sandbox: Sandbox;
  /** Single URL that exposes ALL MCP tools — pass this to your AI framework */
  mcpUrl: string;
  /** Bearer token for authenticating MCP requests */
  mcpToken: string;
  /** Convenience: kill the sandbox */
  cleanup: () => Promise<void>;
}

/**
 * Creates a pre-configured DevOps Agent sandbox.
 *
 * All 5 MCP servers are available immediately (images pre-pulled at build time).
 * Returns a single mcpUrl that exposes every tool through the MCP gateway.
 *
 * Uses Sandbox.betaCreate() which supports the `mcp` option directly.
 */
export async function createDevOpsSandbox(
  config: DevOpsSandboxConfig
): Promise<DevOpsSandboxResult> {
  const templateId = config.templateId ?? 'devops-agent-v1';
  const timeoutMs  = config.timeoutMs  ?? 5 * 60 * 1000;

  // Build the McpServer config using the SDK's typed interface.
  // Keys are the camelCase McpServerName values from the E2B SDK.
  const mcp: McpServer = {
    githubOfficial: {
      githubPersonalAccessToken: config.githubToken,
    },
    circleci: {
      token: config.circleciToken,
      url:   config.circleciUrl ?? 'https://circleci.com',
    },
    grafana: {
      apiKey: config.grafanaApiKey,
      url:    config.grafanaUrl,
    },
    slack: {
      botToken:   config.slackBotToken,
      teamId:     config.slackTeamId,
      channelIds: config.slackChannelIds,
    },
    kubernetes: {
      configPath: config.kubeconfigPath ?? '/root/.kube/config',
    },
  };

  // Merge in the custom GitHub-hosted internal MCP server if configured.
  // GitHubMcpServer uses the key pattern `github/${owner}/${repo}`.
  const mcpWithCustom: McpServer = config.internalMcpRepo
    ? {
        ...mcp,
        [config.internalMcpRepo]: {
          runCmd:     config.internalMcpRunCmd ?? 'node dist/index.js',
          installCmd: config.internalMcpInstallCmd ?? 'npm install && npm run build',
          envs:       config.internalMcpEnvs ?? {},
        },
      }
    : mcp;

  // betaCreate accepts the `mcp` option directly alongside the template name
  const sandbox = await Sandbox.betaCreate(templateId, {
    timeoutMs,
    mcp: mcpWithCustom,
  });

  const mcpUrl   = sandbox.getMcpUrl();
  const mcpToken = await sandbox.getMcpToken() ?? '';

  return {
    sandbox,
    mcpUrl,
    mcpToken,
    cleanup: () => sandbox.kill(),
  };
}
