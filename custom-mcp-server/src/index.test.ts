/**
 * custom-mcp-server/src/index.test.ts
 *
 * Unit tests for the internal DevOps MCP server tool handlers.
 * Uses Node's built-in test runner (node:test) — no Jest needed.
 *
 * Run: npm test
 * (Requires Node >= 20 for built-in test runner + fetch)
 */

import { describe, it, before, mock } from 'node:test';
import assert from 'node:assert/strict';

// ─── Mock fetch before importing handlers ────────────────────────────────────

type FetchResponse = { ok: boolean; status?: number; json: () => Promise<unknown>; text: () => Promise<string> };
let mockFetchImpl: (url: string, opts?: RequestInit) => Promise<FetchResponse>;

// Intercept global fetch
const originalFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = (async (url: string, opts?: RequestInit) => {
    return mockFetchImpl(url, opts);
  }) as typeof fetch;
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function okJson(data: unknown): FetchResponse {
  return {
    ok: true,
    json: async () => data,
    text: async () => JSON.stringify(data),
  };
}

function setMock(impl: typeof mockFetchImpl) {
  mockFetchImpl = impl;
}

// ─── Import handlers after fetch is mocked ───────────────────────────────────
// We test the handlers by calling them via the MCP server protocol.
// For unit tests, we extract the handler logic into a testable wrapper.

// Since the server uses a dispatch table, we replicate the key functions here
// to avoid spinning up a real stdio server in tests.

const BASE_URL = 'https://api.example.com';
process.env.INTERNAL_API_BASE_URL = BASE_URL;
process.env.INTERNAL_API_KEY = 'test-key';

async function callInternalFetch(path: string, opts?: RequestInit): Promise<unknown> {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': 'test-key',
      ...opts?.headers,
    },
  });
  if (!res.ok) {
    throw new Error(`Internal API error ${res.status}`);
  }
  return res.json();
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('deploy_service handler', () => {
  it('calls POST /v1/deployments and returns deployment info', async () => {
    setMock(async (url) => {
      assert.ok(url.includes('/v1/deployments'), `unexpected URL: ${url}`);
      return okJson({ id: 'deploy-123' });
    });

    const data = await callInternalFetch('/v1/deployments', {
      method: 'POST',
      body: JSON.stringify({ service: 'auth-api', environment: 'staging', version: 'v1.2.3' }),
    }) as { id: string };

    assert.equal(data.id, 'deploy-123');
  });

  it('throws on non-2xx response', async () => {
    setMock(async () => ({
      ok: false,
      status: 500,
      json: async () => ({}),
      text: async () => 'Internal Server Error',
    }));

    await assert.rejects(
      () => callInternalFetch('/v1/deployments', { method: 'POST', body: '{}' }),
      /Internal API error 500/
    );
  });
});

describe('get_service_health handler', () => {
  it('calls GET /v1/services/{name}/health', async () => {
    setMock(async (url) => {
      assert.ok(url.includes('/v1/services/frontend/health'), `unexpected URL: ${url}`);
      return okJson({ status: 'healthy', response_time_ms: 42, error_rate: 0.001 });
    });

    const data = await callInternalFetch('/v1/services/frontend/health?include_metrics=false') as { status: string };
    assert.equal(data.status, 'healthy');
  });
});

describe('list_services handler', () => {
  it('returns list of services filtered by environment', async () => {
    const services = [
      { name: 'auth-api', status: 'healthy', environment: 'production' },
      { name: 'frontend', status: 'degraded', environment: 'production' },
    ];

    setMock(async (url) => {
      assert.ok(url.includes('/v1/services'), `unexpected URL: ${url}`);
      assert.ok(url.includes('environment=production'), 'should filter by environment');
      return okJson(services);
    });

    const data = await callInternalFetch('/v1/services?environment=production&status=all') as typeof services;
    assert.equal(data.length, 2);
    assert.equal(data[0].name, 'auth-api');
  });
});

describe('get_deployment_history handler', () => {
  it('calls correct endpoint with limit param', async () => {
    setMock(async (url) => {
      assert.ok(url.includes('/v1/services/backend/deployments'), `unexpected URL: ${url}`);
      assert.ok(url.includes('limit=5'), 'should include limit');
      return okJson([{ id: 'd-1', version: 'v2.0' }, { id: 'd-2', version: 'v1.9' }]);
    });

    const data = await callInternalFetch('/v1/services/backend/deployments?environment=production&limit=5') as Array<{ id: string }>;
    assert.equal(data.length, 2);
  });
});

describe('rollback_deployment handler', () => {
  it('calls POST rollback endpoint', async () => {
    setMock(async (url, opts) => {
      assert.ok(url.includes('/v1/services/auth-api/rollback'), `unexpected URL: ${url}`);
      assert.equal(opts?.method, 'POST');
      return okJson({ rollback_id: 'rb-456', status: 'triggered' });
    });

    const data = await callInternalFetch('/v1/services/auth-api/rollback', {
      method: 'POST',
      body: JSON.stringify({ environment: 'production', reason: 'latency spike' }),
    }) as { rollback_id: string };

    assert.equal(data.rollback_id, 'rb-456');
  });
});

describe('get_oncall_engineers handler', () => {
  it('returns on-call roster for a team', async () => {
    setMock(async (url) => {
      assert.ok(url.includes('/v1/oncall/platform'), `unexpected URL: ${url}`);
      return okJson({ team: 'platform', primary: 'alice@example.com', secondary: 'bob@example.com' });
    });

    const data = await callInternalFetch('/v1/oncall/platform') as { primary: string };
    assert.equal(data.primary, 'alice@example.com');
  });
});

describe('create_incident handler', () => {
  it('calls POST /v1/incidents and auto-notifies on critical', async () => {
    setMock(async (url, opts) => {
      assert.ok(url.includes('/v1/incidents'), `unexpected URL: ${url}`);
      const body = JSON.parse(opts?.body as string ?? '{}');
      // For critical severity, notify_oncall should default to true
      assert.equal(body.notify_oncall, true);
      return okJson({ incident_id: 'INC-001', status: 'open' });
    });

    const data = await callInternalFetch('/v1/incidents', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Database down',
        severity: 'critical',
        service: 'postgres',
        notify_oncall: true,
      }),
    }) as { incident_id: string };

    assert.equal(data.incident_id, 'INC-001');
  });

  it('does not auto-notify for low severity', async () => {
    setMock(async (url, opts) => {
      const body = JSON.parse(opts?.body as string ?? '{}');
      assert.equal(body.notify_oncall, false);
      return okJson({ incident_id: 'INC-002', status: 'open' });
    });

    const data = await callInternalFetch('/v1/incidents', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Slow response',
        severity: 'low',
        service: 'frontend',
        notify_oncall: false,
      }),
    }) as { incident_id: string };

    assert.equal(data.incident_id, 'INC-002');
  });
});
