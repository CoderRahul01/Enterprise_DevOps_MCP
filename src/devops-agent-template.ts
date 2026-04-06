/**
 * devops-agent-template.ts
 *
 * Defines the DevOps Agent MCP Template for E2B.
 *
 * This pre-pulls 5 MCP server Docker images at BUILD time so that when
 * a customer creates a sandbox from this template, all tools are available
 * immediately — no Docker pull delay at sandbox creation.
 *
 * Pre-bundled MCP servers (camelCase keys = McpServerName):
 *   - githubOfficial  → GitHub API (repos, PRs, issues, actions)
 *   - circleci        → CI/CD pipelines, builds, test results
 *   - grafana         → Metrics, dashboards, alerts, annotations
 *   - slack           → Team messaging and notifications
 *   - kubernetes      → K8s cluster management via kubectl
 */

import { Template, type McpServerName } from 'e2b';

// Explicitly typed so TypeScript validates every key at compile time
const MCP_SERVERS: McpServerName[] = [
  'githubOfficial',
  'circleci',
  'grafana',
  'slack',
  'kubernetes',
];

export const devopsAgentTemplate = Template()
  // REQUIRED: must extend mcp-gateway to use addMcpServer()
  .fromTemplate('mcp-gateway')
  // Pre-pull all 5 MCP server Docker images during template build.
  // At sandbox creation they are already cached — cold-start < 2s.
  .addMcpServer(MCP_SERVERS);
