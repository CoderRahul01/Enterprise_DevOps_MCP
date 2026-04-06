/**
 * scripts/build.dev.ts
 *
 * Builds the DevOps Agent MCP Template into a development sandbox template.
 * Run: npm run build:dev
 *
 * This takes ~3-5 minutes on first run (Docker images are pulled and cached).
 * Subsequent builds for the same tag are much faster.
 */

import 'dotenv/config';
import { Template, defaultBuildLogger } from 'e2b';
import { devopsAgentTemplate } from '../src/devops-agent-template.js';

async function main() {
  console.log('🔨 Building DevOps Agent MCP Template (dev)...\n');

  await Template.build(devopsAgentTemplate, 'devops-agent-dev', {
    cpuCount: 4,
    memoryMB: 4096,
    onBuildLogs: defaultBuildLogger(),
  });

  console.log('\n✅ Template built: devops-agent-dev');
  console.log('   Use this template ID in Sandbox.create() to test locally.');
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
