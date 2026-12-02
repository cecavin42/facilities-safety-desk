// Starts a throw-away PostgreSQL for the storage tests (test:db) and returns how
// to stop it. Two things the old inline set-up got wrong (finding robustness-306,
// backlog row plat-15):
// - Each run made a fresh folder under .test-db and never removed it, so every
//   run left a full database folder behind. stop() now removes it, and so does
//   a start that fails.
// - The port is found by opening and closing a socket and only later handed to
//   PostgreSQL, so another program can take it in between. A start that fails is
//   now retried on a newly chosen port.
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

export type TestPostgres = {
  port: number;
  url: string;
  directory: string;
  stop: () => Promise<void>;
};

export type TestPostgresOptions = {
  // Folder the database folder is made in (default: .test-db in the working folder).
  root?: string;
  // How a port is chosen; tests replace it to force a taken port.
  pickPort?: () => Promise<number>;
  // Start attempts, each on a newly chosen port (default 3).
  attempts?: number;
};

const password = "test-only";

export async function freePort(): Promise<number> {
  const socket = createServer();
  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", resolve);
  });
  const address = socket.address();
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  if (!address || typeof address === "string") throw new Error("No local port");
  return address.port;
}

function removeFolder(directory: string) {
  // Windows can hold the files for a moment after the server ends.
  return rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

export async function startTestPostgres(options: TestPostgresOptions = {}): Promise<TestPostgres> {
  const directory = path.resolve(options.root ?? ".test-db", `test-${randomUUID()}`);
  const pickPort = options.pickPort ?? freePort;
  const attempts = Math.max(1, options.attempts ?? 3);
  const make = (port: number) =>
    new EmbeddedPostgres({
      databaseDir: directory, user: "postgres", password, port, persistent: true,
      postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {}, onError: () => {},
    });

  let port = await pickPort();
  let server = make(port);
  try {
    await server.initialise();
    for (let attempt = 1; ; attempt++) {
      try {
        await server.start();
        break;
      } catch (error) {
        if (attempt >= attempts) throw error ?? new Error(`PostgreSQL did not start on port ${port}`);
        // The folder is initialised already; a new instance starts it on another port.
        port = await pickPort();
        server = make(port);
      }
    }
  } catch (error) {
    await removeFolder(directory);
    throw error ?? new Error(`PostgreSQL did not start on port ${port}`);
  }

  let stopped = false;
  return {
    port,
    url: `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`,
    directory,
    stop: async () => {
      if (stopped) return;
      stopped = true;
      try {
        await server.stop();
      } finally {
        await removeFolder(directory);
      }
    },
  };
}
