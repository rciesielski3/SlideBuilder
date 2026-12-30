import { createHash } from 'node:crypto';
import { connect } from 'node:net';

const CI_PORT = 4173;
const MIN_PORT = 1024;
const MAX_PORT = 65535;
const DERIVED_BASE = 20000;
const DERIVED_SPAN = 10000;

export const resolveE2ePort = (env: Readonly<Record<string, string | undefined>>, root: string): number => {
  const override = env.E2E_PORT;
  if (override) {
    const port = Number(override);
    if (!/^\d+$/.test(override) || port < MIN_PORT || port > MAX_PORT) {
      throw new Error(`E2E_PORT must be an integer in ${String(MIN_PORT)}-${String(MAX_PORT)}, got "${override}"`);
    }
    return port;
  }
  if (env.CI) return CI_PORT;
  return DERIVED_BASE + (createHash('sha256').update(root).digest().readUInt32BE(0) % DERIVED_SPAN);
};

/** The port of the second server, which serves the production build next to the e2e one. */
export const productionPort = (port: number): number => (port === MAX_PORT ? port - 1 : port + 1);

export const isListening = (host: string, port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host, port });
    const settle = (listening: boolean): void => {
      socket.destroy();
      resolve(listening);
    };
    socket.once('connect', () => {
      settle(true);
    });
    socket.once('error', () => {
      settle(false);
    });
  });
