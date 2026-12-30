import { isListening } from './e2e-port';

const port = Number(process.argv[2]);

// --strictPort does not trip on a holder of only ::1 or of a wildcard address
for (const host of ['127.0.0.1', '::1']) {
  if (await isListening(host, port)) {
    process.stderr.write(
      `e2e: port ${String(port)} is already in use on ${host}; stop that server or set E2E_PORT to a free port\n`,
    );
    process.exit(1);
  }
}
