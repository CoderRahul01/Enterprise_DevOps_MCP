/**
 * scripts/build.prod.ts
 *
 * Builds the production DevOps Agent MCP Template.
 * Run: npm run build:prod
 *
 * Production uses more CPU/memory for better sandbox performance.
 * Share the template ID 'devops-agent-v1' with enterprise customers.
 */

import 'dotenv/config';
import { Template, defaultBuildLogger } from 'e2b';
import { devopsAgentTemplate } from '../src/devops-agent-template.js';

async function main() {
  console.log('🚀 Building DevOps Agent MCP Template (production)...\n');

  await Template.build(devopsAgentTemplate, 'devops-agent-v1', {
    cpuCount: 8,
    memoryMB: 8192,
    onBuildLogs: defaultBuildLogger(),
  });

  console.log('\n✅ Template built: devops-agent-v1');
  console.log('   Enterprise customers can use this ID immediately.');
  console.log('   Share your E2B org to allow them access to this template.');
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
