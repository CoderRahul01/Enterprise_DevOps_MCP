/**
 * src/agent-claude.ts
 *
 * Example: DevOps Agent powered by Claude claude-sonnet-4-20250514 + the MCP sandbox.
 *
 * Install the Anthropic SDK first:
 *   npm install @anthropic-ai/sdk
 *
 * Run: npx tsx src/agent-claude.ts
 */

// @ts-expect-error — install with: npm install @anthropic-ai/sdk
import Anthropic from '@anthropic-ai/sdk';
import 'dotenv/config';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createDevOpsSandbox } from './devops-sandbox.js';

async function runDevOpsAgent(userQuery: string) {
  console.log(`\n🤖 Query: "${userQuery}"\n`);

  // 1. Boot the sandbox (fast — images pre-loaded from template)
  const { sandbox, mcpUrl, mcpToken, cleanup } = await createDevOpsSandbox({
    githubToken:    process.env.GITHUB_PERSONAL_ACCESS_TOKEN!,
    circleciToken:  process.env.CIRCLECI_TOKEN!,
    grafanaApiKey:  process.env.GRAFANA_API_KEY!,
    grafanaUrl:     process.env.GRAFANA_URL!,
    slackBotToken:  process.env.SLACK_BOT_TOKEN,
    slackTeamId:    process.env.SLACK_TEAM_ID!,
    slackChannelIds: process.env.SLACK_CHANNEL_IDS,
    // Include custom internal-API MCP if configured
    ...(process.env.INTERNAL_API_BASE_URL
      ? {
          internalMcpRepo:       'github/your-org/internal-devops-mcp' as `github/${string}`,
          internalMcpRunCmd:     'node dist/index.js',
          internalMcpInstallCmd: 'npm install && npm run build',
          internalMcpEnvs: {
            INTERNAL_API_BASE_URL: process.env.INTERNAL_API_BASE_URL!,
            INTERNAL_API_KEY:      process.env.INTERNAL_API_KEY!,
          },
        }
      : {}),
    templateId: 'devops-agent-dev', // swap to 'devops-agent-v1' for prod
  });

  // 2. Fetch available tools from the MCP gateway
  const mcpClient = new Client({ name: 'claude-devops-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: { Authorization: `Bearer ${mcpToken}` } },
  });
  await mcpClient.connect(transport);

  const { tools: mcpTools } = await mcpClient.listTools();

  // 3. Convert MCP tool definitions to Anthropic tool format
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const anthropicTools: any[] = mcpTools.map((tool) => ({
    name:         tool.name,
    description:  tool.description ?? '',
    input_schema: tool.inputSchema,
  }));

  // 4. Agentic loop — Claude picks tools, we execute them in the sandbox
  const anthropic = new Anthropic();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const messages: any[] = [
    { role: 'user', content: userQuery },
  ];

  while (true) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const response: any = await anthropic.messages.create({
      model:      'claude-sonnet-4-20250514',
      max_tokens: 4096,
      tools:      anthropicTools,
      messages,
      system: `You are a DevOps Agent with access to GitHub, CircleCI, Grafana, Slack, Kubernetes, and internal deployment tools.
Be concise and action-oriented. When asked to check something, check it. When asked to deploy, deploy.
Always confirm destructive actions (deployments to production, rollbacks) before executing.`,
    });

    // Collect any text Claude produced
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const block of response.content as any[]) {
      if (block.type === 'text' && block.text.trim()) {
        console.log(`Claude: ${block.text}\n`);
      }
    }

    // Stop if Claude is done
    if (response.stop_reason === 'end_turn') break;

    // Execute tool calls
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const toolUseBlocks = (response.content as any[]).filter((b) => b.type === 'tool_use');
    if (toolUseBlocks.length === 0) break;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const toolResults: any[] = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const block of toolUseBlocks as any[]) {
      console.log(`  🔧 Calling ${block.name}(${JSON.stringify(block.input)})`);

      try {
        const result = await mcpClient.callTool({
          name:      block.name,
          arguments: block.input as Record<string, unknown>,
        });

        const text = (result.content as Array<{ text: string }>)
          .map((c) => c.text)
          .join('\n');

        console.log(`  ✅ Result: ${text.slice(0, 120)}${text.length > 120 ? '...' : ''}\n`);

        toolResults.push({
          type:        'tool_result',
          tool_use_id: block.id,
          content:     text,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        toolResults.push({
          type:        'tool_result',
          tool_use_id: block.id,
          content:     `Error: ${errMsg}`,
          is_error:    true,
        });
      }
    }

    // Feed results back to Claude
    messages.push({ role: 'assistant', content: response.content });
    messages.push({ role: 'user',      content: toolResults });
  }

  await mcpClient.close();
  await cleanup();
}

// Example queries — swap in your own
const DEMO_QUERIES = [
  'Check the health of the auth-api service in production and alert the platform team on Slack if it is degraded.',
  'Show me the last 5 deployments to production for the frontend service.',
  'List all failing CircleCI pipelines in the last hour and create GitHub issues for each one.',
  'Check Grafana for any alerts firing right now, then check the on-call rota for the backend team.',
];

runDevOpsAgent(DEMO_QUERIES[0]).catch(console.error);
