import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import config from '../playwright.config';
import { isListening, productionPort, resolveE2ePort } from './e2e-port';

const ROOT = '/repo/worktrees/a';

const listen = async (host: string): Promise<{ server: Server; port: number }> => {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  return { server, port: (server.address() as AddressInfo).port };
};

const close = async (server: Server): Promise<void> => {
  server.close();
  await once(server, 'close');
};

const preflight = (port: number): Promise<{ stdout: string; stderr: string }> =>
  promisify(execFile)('pnpm', ['exec', 'jiti', 'scripts/e2e-preflight.ts', String(port)], {
    cwd: `${import.meta.dirname}/..`,
  });

describe('e2e port', () => {
  it('gives the same worktree the same port in 20000-29999', () => {
    const port = resolveE2ePort({}, ROOT);
    expect(resolveE2ePort({}, ROOT)).toBe(port);
    expect(port).toBeGreaterThanOrEqual(20000);
    expect(port).toBeLessThan(30000);
  });

  it('gives different worktrees different ports', () => {
    expect(resolveE2ePort({}, ROOT)).not.toBe(resolveE2ePort({}, '/repo/worktrees/b'));
  });

  it('lets E2E_PORT win over CI and the worktree', () => {
    expect(resolveE2ePort({ E2E_PORT: '5000', CI: 'true' }, ROOT)).toBe(5000);
  });

  it('treats an empty E2E_PORT as unset', () => {
    expect(resolveE2ePort({ E2E_PORT: '', CI: 'true' }, ROOT)).toBe(4173);
  });

  it.each(['1024', '65535'])('accepts E2E_PORT "%s"', (value) => {
    expect(resolveE2ePort({ E2E_PORT: value }, ROOT)).toBe(Number(value));
  });

  it.each(['abc', '80', '1023', '65536', '5000.5', '1e4', ' 5000'])('rejects E2E_PORT "%s"', (value) => {
    expect(() => resolveE2ePort({ E2E_PORT: value }, ROOT)).toThrow(/E2E_PORT must be an integer/);
  });

  it('uses 4173 on CI', () => {
    expect(resolveE2ePort({ CI: 'true' }, ROOT)).toBe(4173);
  });
});

describe('e2e preflight', () => {
  it.each(['127.0.0.1', '::1'])('detects a server listening on %s until it closes', async (host) => {
    const { server, port } = await listen(host);

    expect(await isListening(host, port)).toBe(true);

    await close(server);
    expect(await isListening(host, port)).toBe(false);
  });

  it.each(['127.0.0.1', '::1'])('fails the run naming the port held on %s', async (host) => {
    const { server, port } = await listen(host);
    try {
      await expect(preflight(port)).rejects.toMatchObject({
        code: 1,
        stderr: expect.stringContaining(`port ${String(port)} is already in use on ${host}`) as string,
      });
    } finally {
      await close(server);
    }
  });

  it('lets the run continue when the port is free', async () => {
    const { server, port } = await listen('127.0.0.1');
    await close(server);

    await expect(preflight(port)).resolves.toMatchObject({ stderr: '' });
  });
});

describe('e2e web server config', () => {
  const servers = (): readonly object[] => (Array.isArray(config.webServer) ? config.webServer : []);

  it('never reuses a server and takes readiness only from the ones it starts', () => {
    expect(servers()).toHaveLength(2);
    for (const server of servers()) {
      expect(server).toMatchObject({ reuseExistingServer: false, wait: { stdout: expect.any(RegExp) as unknown } });
      expect(server).not.toHaveProperty('url');
      expect(server).not.toHaveProperty('port');
    }
  });

  it('builds the production server in its own folder and not in e2e mode', () => {
    const [e2e, production] = servers() as { command: string }[];
    expect(e2e?.command).toContain('--mode e2e');
    expect(production?.command).not.toContain('--mode');
    expect(production?.command).toContain('--outDir dist-production');
  });
});

describe('production port', () => {
  it('is the next port, or the one below at the top of the range', () => {
    expect(productionPort(4173)).toBe(4174);
    expect(productionPort(65535)).toBe(65534);
  });
});
