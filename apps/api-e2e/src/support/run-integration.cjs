const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { mkdtemp, rm } = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { Client } = require('pg');
const dotenv = require('dotenv');

const root = path.resolve(__dirname, '../../../..');
dotenv.config({ path: path.join(root, '.env') });

const testDatabasePrefix = 'pokeleague_it_';
let databaseName;
let testDatabaseUrl;
let storageDirectory;
let databaseCreated = false;
let apiProcess;

function databaseNameFromUrl(value) {
  const parsed = new URL(value);
  return decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
}

function assertTestDatabase(value, expectedName) {
  const name = databaseNameFromUrl(value);
  if (
    !/^pokeleague_it_[a-z0-9_]+$/.test(name) ||
    name !== expectedName
  ) {
    throw new Error(
      'Refusing integration operation: DATABASE_URL does not identify the expected isolated test database.',
    );
  }
  return name;
}

function runNode(script, args, env) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${path.basename(script)} failed with exit code ${result.status}.`);
  }
}

async function findFreePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Could not allocate a local API test port.');
  }
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

async function waitForApi(url) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (apiProcess.exitCode !== null) {
      throw new Error(`Test API exited early with code ${apiProcess.exitCode}.`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The server may not have bound its port yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Timed out waiting for the test API and PostgreSQL connection.');
}

async function stopApi() {
  if (!apiProcess || apiProcess.exitCode !== null) return;
  apiProcess.kill();
  const exited = await Promise.race([
    once(apiProcess, 'exit').then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), 10000)),
  ]);
  if (!exited) {
    throw new Error('Test API did not stop; refusing to clean up its database.');
  }
}

async function createTestDatabase(adminUrl, name) {
  const adminDatabaseName = databaseNameFromUrl(adminUrl);
  if (adminDatabaseName.startsWith(testDatabasePrefix)) {
    throw new Error(
      'DATABASE_URL must point to the normal local connection, not an integration database.',
    );
  }
  if (!/^[a-z0-9_]+$/.test(name) || !name.startsWith(testDatabasePrefix)) {
    throw new Error('Generated integration database name failed its safety check.');
  }

  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    const current = await admin.query('SELECT current_database() AS name');
    if (current.rows[0]?.name !== adminDatabaseName) {
      throw new Error('Admin connection database did not match its URL.');
    }
    const exists = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [name],
    );
    if (exists.rowCount) {
      throw new Error('Generated integration database already exists; refusing reuse.');
    }
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
}

async function verifyTestDatabase(url, expectedName) {
  const verifiedName = assertTestDatabase(url, expectedName);
  const verification = new Client({ connectionString: url });
  await verification.connect();
  try {
    const current = await verification.query('SELECT current_database() AS name');
    if (
      current.rows[0]?.name !== verifiedName ||
      !verifiedName.startsWith(testDatabasePrefix)
    ) {
      throw new Error(
        'Database cleanup blocked: active connection is not the isolated test database.',
      );
    }
  } finally {
    await verification.end();
  }
  return verifiedName;
}

async function dropTestDatabase(adminUrl, url, expectedName) {
  const verifiedName = await verifyTestDatabase(url, expectedName);
  console.log(`[integration] cleanup target verified: ${verifiedName}`);
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    const current = await admin.query('SELECT current_database() AS name');
    if (current.rows[0]?.name === verifiedName) {
      throw new Error('Cleanup blocked because the admin connection targets the test database.');
    }
    await admin.query(`DROP DATABASE "${verifiedName}"`);
  } finally {
    await admin.end();
  }
}

async function main() {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) {
    throw new Error('Set DATABASE_URL in the local environment for test database provisioning.');
  }
  const sourceName = databaseNameFromUrl(adminUrl);
  if (sourceName.startsWith(testDatabasePrefix)) {
    throw new Error('Refusing to use an integration database as the provisioning connection.');
  }

  databaseName = `${testDatabasePrefix}${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
  testDatabaseUrl = new URL(adminUrl);
  testDatabaseUrl.pathname = `/${databaseName}`;
  testDatabaseUrl = testDatabaseUrl.toString();
  assertTestDatabase(testDatabaseUrl, databaseName);

  await createTestDatabase(adminUrl, databaseName);
  databaseCreated = true;
  console.log(`[integration] created isolated database ${databaseName}`);
  const migrationTarget = await verifyTestDatabase(
    testDatabaseUrl,
    databaseName,
  );
  console.log(`[integration] migration target verified: ${migrationTarget}`);

  const testEnv = {
    ...process.env,
    DATABASE_URL: testDatabaseUrl,
    POKELEAGUE_EXPECTED_TEST_DATABASE: databaseName,
    NODE_ENV: 'test',
    NODE_OPTIONS: '--experimental-vm-modules',
    JWT_SECRET: randomBytes(32).toString('hex'),
  };
  storageDirectory = await mkdtemp(
    path.join(os.tmpdir(), 'pokeleague-it-storage-'),
  );
  testEnv.PRIVATE_STORAGE_DIR = storageDirectory;
  for (const key of [
    'S3_BUCKET',
    'S3_REGION',
    'S3_ENDPOINT',
    'S3_FORCE_PATH_STYLE',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
  ]) {
    delete testEnv[key];
  }

  const prismaCli = require.resolve('prisma/build/index.js', { paths: [root] });
  runNode(prismaCli, ['migrate', 'deploy'], testEnv);

  const port = await findFreePort();
  testEnv.PORT = String(port);
  const apiEntry = path.join(root, 'dist', 'apps', 'api', 'main.js');
  apiProcess = spawn(process.execPath, [apiEntry], {
    cwd: root,
    env: testEnv,
    stdio: 'inherit',
    windowsHide: true,
  });
  const apiUrl = `http://127.0.0.1:${port}`;
  testEnv.API_BASE_URL = apiUrl;
  await waitForApi(`${apiUrl}/api/health/database`);

  const jestCli = require.resolve('jest/bin/jest', { paths: [root] });
  runNode(
    jestCli,
    [
      '--config',
      'apps/api-e2e/jest.integration.config.cts',
      '--runInBand',
    ],
    testEnv,
  );
}

main()
  .catch((error) => {
    console.error(`[integration] ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await stopApi();
      if (databaseCreated) {
        await dropTestDatabase(
          process.env.DATABASE_URL,
          testDatabaseUrl,
          databaseName,
        );
      }
      if (
        storageDirectory &&
        path.basename(storageDirectory).startsWith('pokeleague-it-storage-')
      ) {
        await rm(storageDirectory, { recursive: true, force: true });
      }
    } catch (error) {
      console.error(`[integration cleanup] ${error.message}`);
      process.exitCode = 1;
    }
  });
