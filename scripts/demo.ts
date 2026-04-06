/**
 * scripts/demo.ts
 *
 * End-to-end demo: spins up a DevOps Agent sandbox, lists all available
 * MCP tools, then calls the GitHub tool to fetch recent PRs.
 *
 * Run: npm run demo
 *
 * This is your sales demo script — record it as a Loom to show E2B.
 */

import 'dotenv/config';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createDevOpsSandbox } from '../src/devops-sandbox.js';

async function main() {
  console.log('🚀 DevOps Agent MCP — Live Demo\n');
  console.log('──────────────────────────────────────────────────────');
  console.log('Creating sandbox from devops-agent-v1 template...');

  const t0 = Date.now();

  const { sandbox, mcpUrl, mcpToken, cleanup } = await createDevOpsSandbox({
    githubToken:    process.env.GITHUB_PERSONAL_ACCESS_TOKEN!,
    circleciToken:  process.env.CIRCLECI_TOKEN!,
    circleciUrl:    process.env.CIRCLECI_URL,
    grafanaApiKey:  process.env.GRAFANA_API_KEY!,
    grafanaUrl:     process.env.GRAFANA_URL!,
    slackBotToken:  process.env.SLACK_BOT_TOKEN,
    slackTeamId:    process.env.SLACK_TEAM_ID!,
    slackChannelIds: process.env.SLACK_CHANNEL_IDS,
    kubeconfigPath: '/root/.kube/config',
    templateId:     'devops-agent-dev', // use dev template for demo
  });

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`✅ Sandbox ready in ${elapsed}s (all MCP images pre-loaded)\n`);
  console.log(`   MCP URL: ${mcpUrl}`);
  console.log(`   Sandbox ID: ${sandbox.sandboxId}\n`);

  // Connect an MCP client to the gateway
  const client = new Client({ name: 'devops-demo-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: { Authorization: `Bearer ${mcpToken}` },
    },
  });
  await client.connect(transport);

  // 1. List all available tools across all 5 servers
  console.log('──────────────────────────────────────────────────────');
  console.log('📋 Available MCP tools (all servers):');
  const { tools } = await client.listTools();
  const byPrefix: Record<string, string[]> = {};
  for (const tool of tools) {
    const prefix = tool.name.split('_')[0];
    (byPrefix[prefix] ??= []).push(tool.name);
  }
  for (const [prefix, names] of Object.entries(byPrefix)) {
    console.log(`\n   [${prefix}] — ${names.length} tools`);
    for (const name of names.slice(0, 5)) {
      console.log(`     • ${name}`);
    }
    if (names.length > 5) console.log(`     ... and ${names.length - 5} more`);
  }
  console.log(`\n   Total: ${tools.length} tools from 5 MCP servers\n`);

  // 2. Demo: Search GitHub for open PRs
  console.log('──────────────────────────────────────────────────────');
  console.log('🔍 Demo: Listing your GitHub repositories...');
  try {
    const result = await client.callTool({
      name: 'list_repositories',
      arguments: {
        visibility: 'private',
        sort: 'updated',
        per_page: 5,
      },
    });
    const raw = (result.content as Array<{ type: string; text: string }>)[0]?.text;
    const repos = JSON.parse(raw ?? '[]');
    console.log(`\n   Recently updated repos:`);
    for (const repo of (repos as Array<{full_name: string; open_issues_count: number}>).slice(0, 5)) {
      console.log(`   • ${repo.full_name} (${repo.open_issues_count} open issues)`);
    }
  } catch (err) {
    // In demo mode without real tokens, tool calls will fail gracefully
    console.log('   (Skipped — add real GITHUB_PERSONAL_ACCESS_TOKEN to see live data)');
  }

  // 3. Show the MCP URL for use with AI frameworks
  console.log('\n──────────────────────────────────────────────────────');
  console.log('🤖 Connect your AI agent to ALL tools with 3 lines:\n');
  console.log(`   const mcpUrl   = "${mcpUrl}";`);
  console.log(`   const mcpToken = "${mcpToken.slice(0, 16)}...";`);
  console.log(`   // Pass to Claude, OpenAI Agents, LangGraph, CrewAI, etc.\n`);

  console.log('🧹 Cleaning up sandbox...');
  await client.close();
  await cleanup();
  console.log('✅ Demo complete.\n');
}

main().catch((err) => {
  console.error('Demo failed:', err);
  process.exit(1);
});
