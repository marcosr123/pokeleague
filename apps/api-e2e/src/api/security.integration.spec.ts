import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import {
  PaymentStatus,
  PrismaClient,
  RegistrationStatus,
  StoreRole,
  TournamentStatus,
} from '../../../api/src/generated/prisma/client.js';
import { validateEnvironment } from '../../../api/src/config/environment.js';
import { RegistrationExpiryService } from '../../../api/src/tournaments/registration-expiry.service.js';
import { RegistrationsService } from '../../../api/src/tournaments/registrations.service.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { Client } from 'pg';

const databaseUrl = process.env.DATABASE_URL;
const expectedDatabase = process.env.POKELEAGUE_EXPECTED_TEST_DATABASE;
if (!databaseUrl || !expectedDatabase) {
  throw new Error('Integration tests require the isolated test database runner.');
}
const databaseName = decodeURIComponent(
  new URL(databaseUrl).pathname.replace(/^\/+/, ''),
);
if (
  !/^pokeleague_it_[a-z0-9_]+$/.test(databaseName) ||
  databaseName !== expectedDatabase
) {
  throw new Error(
    'Refusing integration tests: DATABASE_URL is not the expected test database.',
  );
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const apiBaseUrl = process.env.API_BASE_URL;
const storageDirectory = process.env.PRIVATE_STORAGE_DIR;
if (!apiBaseUrl || !storageDirectory) {
  throw new Error('Integration API and isolated storage must be configured.');
}

interface ApiReply {
  response: Response;
  data: unknown;
}

interface Account {
  id: string;
  email: string;
  password: string;
  token: string;
  refreshToken: string;
}

interface StoreReply {
  id: string;
  pixKey?: string;
}

interface AuthReply {
  accessToken: string;
  tokenType: string;
  user: { id: string };
}

async function request(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
): Promise<ApiReply> {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${apiBaseUrl}/api${path}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });
  const content = await response.text();
  let data: unknown;
  try {
    data = content ? JSON.parse(content) : null;
  } catch {
    data = content;
  }
  return { response, data };
}

async function uploadFile(
  path: string,
  token: string,
  name: string,
  mimeType: string,
  contents: Buffer,
): Promise<ApiReply> {
  const form = new FormData();
  form.append(
    'file',
    new Blob([Uint8Array.from(contents)], { type: mimeType }),
    name,
  );
  const response = await fetch(`${apiBaseUrl}/api${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const content = await response.text();
  let data: unknown;
  try {
    data = content ? JSON.parse(content) : null;
  } catch {
    data = content;
  }
  return { response, data };
}

function authReply(data: unknown): AuthReply {
  return data as AuthReply;
}

async function registerAccount(label: string): Promise<Account> {
  const unique = randomUUID();
  const email = `${label}-${unique}@example.test`;
  const password = `Test-${unique}-Password`;
  const { response, data } = await request('/auth/register', {
    method: 'POST',
    body: {
      email,
      password,
      name: `Integration ${label}`,
      birthDate: '1990-04-12',
      pokemonPlayerId: `it-${unique}`,
    },
  });
  expect(response.status).toBe(201);
  const auth = authReply(data);
  const refreshCookie = response.headers.get('set-cookie') || '';
  const refreshToken = refreshCookie.match(/refresh_token=([^;]+)/)?.[1];
  if (!auth.accessToken || !auth.user?.id || !refreshToken) {
    throw new Error('Registration did not return the expected auth credentials.');
  }
  return {
    id: auth.user.id,
    email,
    password,
    token: auth.accessToken,
    refreshToken,
  };
}

async function seedAccount(label: string): Promise<Account> {
  const unique = randomUUID();
  const email = `${label}-${unique}@example.test`;
  const password = `Test-${unique}-Password`;
  const user = await prisma.user.create({
    data: {
      email,
      name: `Integration ${label}`,
      passwordHash: await bcrypt.hash(password, 4),
    },
  });
  const [firstName, ...lastName] = user.name.split(/\s+/);
  await prisma.player.create({
    data: {
      userId: user.id,
      firstName,
      lastName: lastName.join(' '),
      birthYear: 1990,
      playId: `it-${unique}`,
    },
  });

  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('Test JWT_SECRET is required.');
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
  ).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: user.id, iat: now, exp: now + 3600 }),
  ).toString('base64url');
  const unsignedToken = `${header}.${payload}`;
  const token = `${unsignedToken}.${createHmac('sha256', secret)
    .update(unsignedToken)
    .digest('base64url')}`;

  return { id: user.id, email, password, token, refreshToken: '' };
}

async function createStore(
  owner: Account,
  label: string,
): Promise<StoreReply> {
  const slug = `${label}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const { response, data } = await request('/stores', {
    method: 'POST',
    token: owner.token,
    body: {
      name: `Integration ${label}`,
      slug,
      pixKey: `pix-${slug}@example.test`,
      pixInstructions: `Test instructions ${slug}`,
    },
  });
  expect(response.status).toBe(201);
  return data as StoreReply;
}

async function addStoreMember(
  owner: Account,
  storeId: string,
  member: Account,
  role: StoreRole,
) {
  const { response } = await request(`/stores/${storeId}/members`, {
    method: 'POST',
    token: owner.token,
    body: { userId: member.id, role },
  });
  expect(response.status).toBe(201);
}

async function createTournament(
  storeId: string,
  options: {
    maxParticipants?: number;
    entryFeeCents?: number;
    paymentDeadlineHours?: number;
  } = {},
) {
  return prisma.tournament.create({
    data: {
      storeId,
      name: `Integration tournament ${randomUUID()}`,
      startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      maxParticipants: options.maxParticipants ?? 64,
      entryFeeCents: options.entryFeeCents ?? 2500,
      paymentDeadlineHours: options.paymentDeadlineHours ?? 24,
      format: 'Standard',
      status: TournamentStatus.PUBLISHED,
    },
  });
}

async function registerForTournament(account: Account, tournamentId: string) {
  return request(`/tournaments/${tournamentId}/registrations`, {
    method: 'POST',
    token: account.token,
  });
}

async function createDeckListFixture(
  account: Account,
  storeId: string,
) {
  const tournament = await createTournament(storeId, {
    maxParticipants: 8,
    entryFeeCents: 0,
  });
  await prisma.tournament.update({
    where: { id: tournament.id },
    data: {
      requiresDeckList: true,
      deckListDeadline: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000),
    },
  });
  const result = await registerForTournament(account, tournament.id);
  expect(result.response.status).toBe(201);
  const registration = await prisma.tournamentRegistration.findFirstOrThrow({
    where: {
      tournamentId: tournament.id,
      player: { userId: account.id },
    },
  });
  return { tournament, registration };
}

async function createPaymentFixture(
  storeId: string,
  playerUserId: string,
) {
  const player = await prisma.player.findUnique({
    where: { userId: playerUserId },
  });
  if (!player) throw new Error('Expected test player profile was not created.');
  const tournament = await createTournament(storeId);
  const registration = await prisma.tournamentRegistration.create({
    data: {
      tournamentId: tournament.id,
      playerId: player.id,
      firstNameSnapshot: 'Integration',
      lastNameSnapshot: 'Player',
      birthYearSnapshot: 1990,
      status: RegistrationStatus.PENDING_PAYMENT,
      entryFeeCents: 2500,
      reservationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      paymentDeadline: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  const paymentId = randomUUID();
  const proofKey = `payments/${paymentId}.pdf`;
  const proof = Buffer.from('%PDF-1.4\nPokéLeague integration fixture\n');
  await mkdir(join(storageDirectory, 'payments'), { recursive: true });
  await writeFile(join(storageDirectory, proofKey), proof);
  const payment = await prisma.payment.create({
    data: {
      id: paymentId,
      registrationId: registration.id,
      amountCents: registration.entryFeeCents,
      status: PaymentStatus.UNDER_REVIEW,
      proofKey,
      proofOriginalName: 'integration-proof.pdf',
      proofMimeType: 'application/pdf',
      proofSize: proof.length,
    },
  });
  return { tournament, registration, payment, proof };
}

describe('PokéLeague security integration (PostgreSQL + HTTP)', () => {
  let ownerA: Account;
  let ownerB: Account;
  let organizerA: Account;
  let financeA: Account;
  let judgeA: Account;
  let playerA: Account;
  let playerB: Account;
  let unlinked: Account;
  let storeA: StoreReply;
  let storeB: StoreReply;

  beforeAll(async () => {
    await prisma.$connect();
    ownerA = await seedAccount('owner-a');
    ownerB = await seedAccount('owner-b');
    organizerA = await seedAccount('organizer-a');
    financeA = await seedAccount('finance-a');
    judgeA = await seedAccount('judge-a');
    playerA = await seedAccount('player-a');
    playerB = await seedAccount('player-b');
    unlinked = await seedAccount('unlinked');

    storeA = await createStore(ownerA, 'store-a');
    storeB = await createStore(ownerB, 'store-b');
    await addStoreMember(
      ownerA,
      storeA.id,
      organizerA,
      StoreRole.STORE_ORGANIZER,
    );
    await addStoreMember(
      ownerA,
      storeA.id,
      financeA,
      StoreRole.STORE_FINANCE,
    );
    await addStoreMember(
      ownerA,
      storeA.id,
      judgeA,
      StoreRole.STORE_JUDGE,
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each([
    ['csv', 'PARTICIPANTS_CSV', 'text/csv'],
    ['xlsx', 'PARTICIPANTS_XLSX', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ])('audits a %s export with the correct actor, store, resource and format', async (format, action, contentType) => {
    const tournament = await createTournament(storeA.id);
    const response = await fetch(
      `${apiBaseUrl}/api/tournaments/${tournament.id}/participants/export?format=${format}&status=CONFIRMED&paymentStatus=APPROVED`,
      { headers: { Authorization: `Bearer ${financeA.token}` } },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain(contentType);
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);

    const events = await prisma.auditLog.findMany({
      where: { entityType: 'TOURNAMENT', entityId: tournament.id },
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      storeId: storeA.id,
      actorId: financeA.id,
      action,
      entityType: 'TOURNAMENT',
      entityId: tournament.id,
      metadata: { registrationStatus: 'CONFIRMED', paymentStatus: 'APPROVED' },
    });
  });

  it('returns a store-scoped financial queue without exposing files or draft tournaments to finance', async () => {
    const first = await createPaymentFixture(storeA.id, playerA.id);
    const draft = await createPaymentFixture(storeA.id, playerB.id);
    const foreign = await createPaymentFixture(storeB.id, playerA.id);
    await prisma.tournament.update({ where: { id: draft.tournament.id }, data: { status: TournamentStatus.DRAFT } });
    const finance = await request(`/stores/${storeA.id}/payments`, { token: financeA.token });
    expect(finance.response.status).toBe(200);
    const rows = finance.data as Array<{ tournament: { id: string }; payment: { id: string } }>;
    expect(rows.some((row) => row.payment.id === first.payment.id)).toBe(true);
    expect(rows.some((row) => row.payment.id === draft.payment.id || row.payment.id === foreign.payment.id)).toBe(false);
    expect(JSON.stringify(rows)).not.toContain('proofKey');
    const owner = await request(`/stores/${storeA.id}/payments`, { token: ownerA.token });
    expect(owner.response.status).toBe(200);
    expect((owner.data as Array<{ payment: { id: string } }>).some((row) => row.payment.id === draft.payment.id)).toBe(true);
    for (const token of [organizerA.token, judgeA.token, ownerB.token]) {
      const forbidden = await request(`/stores/${storeA.id}/payments`, { token });
      expect(forbidden.response.status).toBe(403);
    }
    const ownerDashboard = await request(`/stores/${storeA.id}/dashboard`, { token: ownerA.token });
    const financeDashboard = await request(`/stores/${storeA.id}/dashboard`, { token: financeA.token });
    const judgeDashboard = await request(`/stores/${storeA.id}/dashboard`, { token: judgeA.token });
    expect(ownerDashboard.response.status).toBe(200);
    expect(financeDashboard.response.status).toBe(200);
    expect(judgeDashboard.response.status).toBe(200);
    expect(ownerDashboard.data).toMatchObject({ participantCount: 2, pendingPayments: 2, deckListCount: 0 });
    expect(financeDashboard.data).toMatchObject({ participantCount: 1, pendingPayments: 1 });
    expect(financeDashboard.data).not.toHaveProperty('deckListCount');
    expect(judgeDashboard.data).toMatchObject({ participantCount: 1, deckListCount: 0 });
    expect(judgeDashboard.data).not.toHaveProperty('pendingPayments');
    expect((await request(`/stores/${storeA.id}/dashboard`, { token: ownerB.token })).response.status).toBe(403);
  });

  it('backfills legacy deck lists as version one without losing their author', async () => {
    const activeDatabase = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT current_database() AS name
    `;
    expect(activeDatabase[0]?.name).toBe(databaseName);
    expect(databaseName).toMatch(/^pokeleague_it_[a-z0-9_]+$/);

    const { registration } = await createDeckListFixture(playerA, storeA.id);
    const migrationClient = new Client({ connectionString: databaseUrl });
    await migrationClient.connect();
    let transactionStarted = false;
    const deckListId = randomUUID();
    const submittedAt = new Date(Date.now() - 60_000);
    try {
      const currentDatabase = await migrationClient.query(
        'SELECT current_database() AS name',
      );
      expect(currentDatabase.rows[0]?.name).toBe(databaseName);
      const versionCount = await migrationClient.query(
        'SELECT COUNT(*)::integer AS count FROM "DeckListVersion"',
      );
      expect(versionCount.rows[0]?.count).toBe(0);

      await migrationClient.query('BEGIN');
      transactionStarted = true;
      await migrationClient.query('DROP TABLE "DeckListVersion"');
      await migrationClient.query(
        `INSERT INTO "DeckList" (
          "id", "registrationId", "fileKey", "originalName", "mimeType",
          "fileSize", "status", "submittedAt", "updatedAt"
        ) VALUES ($1, $2, $3, $4, $5, $6, 'SUBMITTED', $7, $7)`,
        [
          deckListId,
          registration.id,
          'deck-lists/legacy.txt',
          'legacy.txt',
          'text/plain',
          12,
          submittedAt,
        ],
      );
      await migrationClient.query(
        `INSERT INTO "AuditLog" (
          "id", "storeId", "actorId", "action", "entityType", "entityId"
        ) VALUES ($1, $2, $3, 'DECK_LIST_UPLOADED', 'DECK_LIST', $4)`,
        [randomUUID(), storeA.id, playerA.id, deckListId],
      );
      const migration = await readFile(
        join(
          process.cwd(),
          'prisma',
          'migrations',
          '20261215170000_add_deck_list_versions',
          'migration.sql',
        ),
        'utf8',
      );
      await migrationClient.query(migration);

      const backfilled = await migrationClient.query(
        `SELECT version, "fileKey", "originalName", "mimeType", "fileSize",
                "sha256", "uploadedById", "createdAt"
         FROM "DeckListVersion"
         WHERE "deckListId" = $1`,
        [deckListId],
      );
      expect(backfilled.rows).toHaveLength(1);
      expect(backfilled.rows[0]).toMatchObject({
        version: 1,
        fileKey: 'deck-lists/legacy.txt',
        originalName: 'legacy.txt',
        mimeType: 'text/plain',
        fileSize: 12,
        sha256: null,
        uploadedById: playerA.id,
      });
      expect(backfilled.rows[0].createdAt).toEqual(submittedAt);
    } finally {
      if (transactionStarted) await migrationClient.query('ROLLBACK');
      await migrationClient.end();
    }

    expect(
      await prisma.deckList.count({ where: { id: deckListId } }),
    ).toBe(0);
    expect(
      await prisma.deckListVersion.count({
        where: { deckList: { registrationId: registration.id } },
      }),
    ).toBe(0);
  });

  it('backfills expired payment states and records an audit event', async () => {
    const fixture = await createPaymentFixture(storeA.id, playerA.id);
    const migrationClient = new Client({ connectionString: databaseUrl });
    await migrationClient.connect();
    let transactionStarted = false;
    try {
      const currentDatabase = await migrationClient.query(
        'SELECT current_database() AS name',
      );
      expect(currentDatabase.rows[0]?.name).toBe(databaseName);

      await migrationClient.query('BEGIN');
      transactionStarted = true;
      await migrationClient.query(
        `UPDATE "TournamentRegistration"
         SET "status" = 'EXPIRED'
         WHERE "id" = $1`,
        [fixture.registration.id],
      );
      const migration = await readFile(
        join(
          process.cwd(),
          'prisma',
          'migrations',
          '20261215172000_backfill_expired_payments',
          'migration.sql',
        ),
        'utf8',
      );
      await migrationClient.query(migration);

      const backfilled = await migrationClient.query(
        `SELECT "status" FROM "Payment" WHERE "id" = $1`,
        [fixture.payment.id],
      );
      expect(backfilled.rows).toEqual([{ status: PaymentStatus.EXPIRED }]);
      const audit = await migrationClient.query(
        `SELECT "action", "entityType", "entityId", "metadata"
         FROM "AuditLog"
         WHERE "entityId" = $1 AND "action" = 'PAYMENT_EXPIRED'`,
        [fixture.payment.id],
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0]).toMatchObject({
        action: 'PAYMENT_EXPIRED',
        entityType: 'PAYMENT',
        entityId: fixture.payment.id,
        metadata: {
          registrationId: fixture.registration.id,
          from: PaymentStatus.UNDER_REVIEW,
          to: PaymentStatus.EXPIRED,
        },
      });
    } finally {
      if (transactionStarted) await migrationClient.query('ROLLBACK');
      await migrationClient.end();
    }

    expect(
      await prisma.payment.findUniqueOrThrow({
        where: { id: fixture.payment.id },
      }),
    ).toMatchObject({ status: PaymentStatus.UNDER_REVIEW });
  });

  it('registers, logs in, rejects invalid credentials, and protects auth routes', async () => {
    const account = await registerAccount('auth-flow');
    const login = await request('/auth/login', {
      method: 'POST',
      body: { email: account.email, password: account.password },
    });
    expect(login.response.status).toBe(201);
    expect(authReply(login.data).accessToken).toBeTruthy();

    const invalidLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: account.email, password: 'wrong-password' },
    });
    expect(invalidLogin.response.status).toBe(401);

    const withoutToken = await request('/auth/me');
    expect(withoutToken.response.status).toBe(401);
    const invalidToken = await request('/auth/me', { token: 'invalid.jwt.token' });
    expect(invalidToken.response.status).toBe(401);

    const authenticated = await request('/auth/me', { token: account.token });
    expect(authenticated.response.status).toBe(200);
  });

  it('requires JWT_SECRET during configuration initialization', async () => {
    const previous = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    try {
      await expect(
        Test.createTestingModule({
          imports: [
            ConfigModule.forRoot({
              ignoreEnvFile: true,
              validate: validateEnvironment,
            }),
          ],
        }).compile(),
      ).rejects.toThrow('JWT_SECRET must be configured');
    } finally {
      if (previous === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previous;
    }
  });

  it('refuses to start the API process without JWT_SECRET', () => {
    const result = spawnSync(
      process.execPath,
      [join(process.cwd(), 'dist', 'apps', 'api', 'main.js')],
      {
        cwd: process.cwd(),
        env: { ...process.env, JWT_SECRET: '' },
        encoding: 'utf8',
        timeout: 10000,
        windowsHide: true,
      },
    );
    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toContain(
      'JWT_SECRET must be configured',
    );
  });

  it('isolates store reads and writes and filters PIX by role', async () => {
    const ownStore = await request(`/stores/${storeA.id}`, {
      token: ownerA.token,
    });
    expect(ownStore.response.status).toBe(200);
    expect((ownStore.data as StoreReply).pixKey).toContain('@example.test');

    const otherOwnerStore = await request(`/stores/${storeB.id}`, {
      token: ownerB.token,
    });
    expect(otherOwnerStore.response.status).toBe(200);
    const crossStoreRead = await request(`/stores/${storeB.id}`, {
      token: ownerA.token,
    });
    expect(crossStoreRead.response.status).toBe(403);
    const employeeCrossStoreRead = await request(`/stores/${storeB.id}`, {
      token: organizerA.token,
    });
    expect(employeeCrossStoreRead.response.status).toBe(403);

    const staffStores = await request('/stores', { token: organizerA.token });
    expect(staffStores.response.status).toBe(200);
    expect(staffStores.data).toHaveLength(1);
    expect(staffStores.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: storeA.id,
          memberRole: StoreRole.STORE_ORGANIZER,
        }),
      ]),
    );
    expect(staffStores.data).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: storeB.id })]),
    );
    expect(staffStores.data[0]).not.toHaveProperty('pixKey');
    const ownerStores = await request('/stores', { token: ownerA.token });
    expect(ownerStores.response.status).toBe(200);
    expect(ownerStores.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: storeA.id,
          memberRole: StoreRole.STORE_OWNER,
        }),
      ]),
    );

    const memberCandidate = await request(
      `/stores/${storeA.id}/members/candidate?email=${encodeURIComponent(playerA.email)}`,
      { token: ownerA.token },
    );
    expect(memberCandidate.response.status).toBe(200);
    expect(memberCandidate.data).toMatchObject({
      id: playerA.id,
      email: playerA.email,
      alreadyMember: false,
    });
    const unauthorizedCandidate = await request(
      `/stores/${storeA.id}/members/candidate?email=${encodeURIComponent(playerA.email)}`,
      { token: organizerA.token },
    );
    expect(unauthorizedCandidate.response.status).toBe(403);

    const financeStore = await request(`/stores/${storeA.id}`, {
      token: financeA.token,
    });
    expect(financeStore.response.status).toBe(200);
    expect(financeStore.data).toHaveProperty('pixKey');

    const draft = await createTournament(storeA.id);
    await prisma.tournament.update({
      where: { id: draft.id },
      data: { status: TournamentStatus.DRAFT },
    });
    const otherDraft = await createTournament(storeB.id);
    await prisma.tournament.update({
      where: { id: otherDraft.id },
      data: { status: TournamentStatus.DRAFT },
    });
    const managerTournaments = await request(
      `/tournaments/store/${storeA.id}`,
      { token: organizerA.token },
    );
    expect(managerTournaments.response.status).toBe(200);
    expect(managerTournaments.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: draft.id })]),
    );
    expect(managerTournaments.data).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: otherDraft.id })]),
    );
    const financeTournaments = await request(
      `/tournaments/store/${storeA.id}`,
      { token: financeA.token },
    );
    expect(financeTournaments.response.status).toBe(200);
    expect(financeTournaments.data).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: draft.id })]),
    );
    const crossStoreTournaments = await request(
      `/tournaments/store/${storeB.id}`,
      { token: organizerA.token },
    );
    expect(crossStoreTournaments.response.status).toBe(403);
  });

  it('shares one player across stores while isolating registrations and administration', async () => {
    const player = await seedAccount('multi-store-player');
    const tournamentA = await createTournament(storeA.id);
    const tournamentB = await createTournament(storeB.id);

    expect((await registerForTournament(player, tournamentA.id)).response.status).toBe(201);
    expect((await registerForTournament(player, tournamentB.id)).response.status).toBe(201);
    expect((await registerForTournament(player, tournamentA.id)).response.status).toBe(409);

    const registrations = await prisma.tournamentRegistration.findMany({
      where: { player: { userId: player.id }, tournamentId: { in: [tournamentA.id, tournamentB.id] } },
      include: { tournament: true },
    });
    expect(registrations).toHaveLength(2);
    expect(new Set(registrations.map((registration) => registration.playerId)).size).toBe(1);
    expect(registrations.map((registration) => registration.tournament.storeId).sort())
      .toEqual([storeA.id, storeB.id].sort());

    const ownParticipants = await request(`/tournaments/${tournamentA.id}/participants`, {
      token: ownerA.token,
    });
    expect(ownParticipants.response.status).toBe(200);
    const crossParticipants = await request(`/tournaments/${tournamentB.id}/participants`, {
      token: ownerA.token,
    });
    expect(crossParticipants.response.status).toBe(403);
    const crossExport = await request(`/tournaments/${tournamentB.id}/participants/export?format=csv`, {
      token: financeA.token,
    });
    expect(crossExport.response.status).toBe(403);
    const crossEdit = await request(`/tournaments/${tournamentB.id}`, {
      method: 'PATCH',
      token: ownerA.token,
      body: { name: 'Unauthorized cross-store edit' },
    });
    expect(crossEdit.response.status).toBe(403);
    expect((await prisma.tournament.findUniqueOrThrow({ where: { id: tournamentB.id } })).name)
      .toBe(tournamentB.name);
  });

  it('returns an aggregate of confirmed and valid reserved seats only', async () => {
    const firstPlayer = await seedAccount('public-occupancy-first');
    const waitlistedPlayer = await seedAccount('public-occupancy-waitlist');
    const tournament = await createTournament(storeA.id, {
      maxParticipants: 1,
    });
    expect(
      (await registerForTournament(firstPlayer, tournament.id)).response.status,
    ).toBe(201);
    expect(
      (await registerForTournament(waitlistedPlayer, tournament.id)).response
        .status,
    ).toBe(201);

    const publicTournament = await request(
      `/public/tournaments/${tournament.id}`,
    );
    expect(publicTournament.response.status).toBe(200);
    expect(publicTournament.data).toMatchObject({
      id: tournament.id,
      maxParticipants: 1,
      occupiedParticipants: 1,
    });

    const pendingRegistration =
      await prisma.tournamentRegistration.findFirstOrThrow({
        where: {
          tournamentId: tournament.id,
          player: { userId: firstPlayer.id },
        },
      });
    const expiredAt = new Date(Date.now() - 60_000);
    await prisma.tournamentRegistration.update({
      where: { id: pendingRegistration.id },
      data: {
        reservationExpiresAt: expiredAt,
        paymentDeadline: expiredAt,
      },
    });
    const afterExpiry = await request(
      `/public/tournaments/${tournament.id}`,
    );
    expect(afterExpiry.data).toMatchObject({ occupiedParticipants: 0 });

    const judgeStore = await request(`/stores/${storeA.id}`, {
      token: judgeA.token,
    });
    expect(judgeStore.response.status).toBe(200);
    expect(judgeStore.data).not.toHaveProperty('pixKey');
    expect(judgeStore.data).not.toHaveProperty('pixInstructions');

    const noMembership = await request(`/stores/${storeA.id}`, {
      token: unlinked.token,
    });
    expect(noMembership.response.status).toBe(403);
    const noStoreList = await request('/stores', { token: unlinked.token });
    expect(noStoreList.response.status).toBe(200);
    expect(noStoreList.data).toEqual([]);

    const crossStoreUpdate = await request(`/stores/${storeB.id}`, {
      method: 'PATCH',
      token: organizerA.token,
      body: { name: 'Unauthorized change' },
    });
    expect(crossStoreUpdate.response.status).toBe(403);
    const nonOwnerUpdate = await request(`/stores/${storeA.id}`, {
      method: 'PATCH',
      token: organizerA.token,
      body: { pixKey: 'unauthorized@example.test' },
    });
    expect(nonOwnerUpdate.response.status).toBe(403);

    const privateMembers = await request(`/stores/${storeA.id}/members`, {
      token: unlinked.token,
    });
    expect(privateMembers.response.status).toBe(403);
  });

  it('keeps PIX out of public tournament responses', async () => {
    const tournament = await createTournament(storeA.id);
    const result = await request(`/public/tournaments/${tournament.id}`);
    expect(result.response.status).toBe(200);
    expect(result.data).not.toHaveProperty('pixKey');
    expect(result.data).not.toHaveProperty('pixInstructions');
    expect(result.data).toHaveProperty('store');
    expect((result.data as { store: object }).store).not.toHaveProperty(
      'pixKey',
    );
  });

  it.each([
    ['owner', 'owner'],
    ['finance', 'finance'],
    ['organizer', 'organizer'],
    ['judge', 'judge'],
  ])(
    'restricts proof downloads to the player, owner, or finance role (%s)',
    async (_label, actorRole) => {
      const fixture = await createPaymentFixture(storeA.id, playerA.id);
      const actor =
        actorRole === 'owner'
          ? ownerA
          : actorRole === 'finance'
            ? financeA
            : actorRole === 'organizer'
              ? organizerA
              : judgeA;
      const expectedStatus =
        actorRole === 'organizer' || actorRole === 'judge' ? 403 : 200;
      const response = await request(`/payments/${fixture.payment.id}/proof`, {
        token: actor.token,
      });
      expect(response.response.status).toBe(expectedStatus);
      if (expectedStatus === 200) {
        expect(response.response.headers.get('content-type')).toContain(
          'application/pdf',
        );
        expect(response.data).toContain('PokéLeague integration fixture');
      }
    },
  );

  it('allows players to read only their own proof', async () => {
    const fixture = await createPaymentFixture(storeA.id, playerA.id);
    const ownProof = await request(`/payments/${fixture.payment.id}/proof`, {
      token: playerA.token,
    });
    expect(ownProof.response.status).toBe(200);
    const anotherPlayerProof = await request(
      `/payments/${fixture.payment.id}/proof`,
      { token: playerB.token },
    );
    expect(anotherPlayerProof.response.status).toBe(403);
  });

  it('shows financial participant fields only to owner and finance', async () => {
    const fixture = await createPaymentFixture(storeA.id, playerA.id);
    const authorized = await request(
      `/tournaments/${fixture.tournament.id}/participants`,
      { token: financeA.token },
    );
    expect(authorized.response.status).toBe(200);
    expect(authorized.data[0]).toHaveProperty('paymentDeadline');
    expect(authorized.data[0]).toHaveProperty('payments');

    const owner = await request(
      `/tournaments/${fixture.tournament.id}/participants`,
      { token: ownerA.token },
    );
    expect(owner.response.status).toBe(200);
    expect(owner.data[0]).toHaveProperty('payments');

    for (const staff of [organizerA, judgeA]) {
      const restricted = await request(
        `/tournaments/${fixture.tournament.id}/participants`,
        { token: staff.token },
      );
      expect(restricted.response.status).toBe(200);
      expect(restricted.data[0]).not.toHaveProperty('payments');
      expect(restricted.data[0]).not.toHaveProperty('paymentDeadline');
    }
  });

  it('allows owner/finance payment review and rejects organizer/judge', async () => {
    for (const [actor, allowed] of [
      [ownerA, true],
      [financeA, true],
      [organizerA, false],
      [judgeA, false],
    ] as const) {
      const fixture = await createPaymentFixture(storeA.id, playerA.id);
      const result = await request(
        `/payments/${fixture.payment.id}/approve`,
        { method: 'POST', token: actor.token },
      );
      expect(result.response.status).toBe(allowed ? 201 : 403);
      const storedPayment = await prisma.payment.findUniqueOrThrow({
        where: { id: fixture.payment.id },
      });
      expect(storedPayment.status).toBe(
        allowed ? PaymentStatus.APPROVED : PaymentStatus.UNDER_REVIEW,
      );
    }
  });

  it('preserves history while anonymizing and invalidates login, access, and refresh', async () => {
    const account = await registerAccount('anonymize-history');
    const fixture = await createPaymentFixture(storeA.id, account.id);
    await prisma.tournamentRegistration.update({
      where: { id: fixture.registration.id },
      data: { status: RegistrationStatus.CANCELLED },
    });
    await prisma.payment.update({
      where: { id: fixture.payment.id },
      data: { status: PaymentStatus.APPROVED },
    });
    const originalReview = await prisma.paymentReview.create({
      data: {
        paymentId: fixture.payment.id,
        reviewerId: financeA.id,
        status: PaymentStatus.APPROVED,
        reason: 'integration history',
      },
    });
    const originalAudit = await prisma.auditLog.create({
      data: {
        storeId: storeA.id,
        actorId: account.id,
        action: 'INTEGRATION_HISTORY',
        entityType: 'TEST',
        entityId: fixture.registration.id,
      },
    });

    const deleted = await request('/players/me', {
      method: 'DELETE',
      token: account.token,
    });
    expect(deleted.response.status).toBe(200);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: account.id },
      include: { player: true },
    });
    expect(user.deletedAt).toBeInstanceOf(Date);
    expect(user.name).toMatch(/^Conta removida/);
    expect(user.player?.firstName).toBe('Jogador');
    expect(user.player?.lastName).toBe('Anonimizado');
    expect(user.player?.playId).toBeNull();

    const storedRegistration =
      await prisma.tournamentRegistration.findUniqueOrThrow({
        where: { id: fixture.registration.id },
      });
    expect(storedRegistration.status).toBe(RegistrationStatus.CANCELLED);
    expect(storedRegistration.firstNameSnapshot).toBe('Jogador');
    expect(storedRegistration.lastNameSnapshot).toBe('Anonimizado');
    const preservedRelations =
      await prisma.tournamentRegistration.findUniqueOrThrow({
        where: { id: fixture.registration.id },
        include: {
          player: true,
          tournament: true,
          payments: { include: { reviews: true } },
        },
      });
    expect(preservedRelations.player.userId).toBe(account.id);
    expect(preservedRelations.tournament.storeId).toBe(storeA.id);
    expect(preservedRelations.payments).toHaveLength(1);
    expect(preservedRelations.payments[0].reviews).toHaveLength(1);
    await expect(
      prisma.tournamentRegistration.create({
        data: {
          tournamentId: fixture.tournament.id,
          playerId: preservedRelations.player.id,
          status: RegistrationStatus.CANCELLED,
          entryFeeCents: fixture.registration.entryFeeCents,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.payment.create({
        data: {
          registrationId: randomUUID(),
          amountCents: 100,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
    expect(
      await prisma.payment.findUnique({ where: { id: fixture.payment.id } }),
    ).toMatchObject({
      id: fixture.payment.id,
      registrationId: fixture.registration.id,
      status: PaymentStatus.APPROVED,
    });
    expect(
      await prisma.paymentReview.findUnique({
        where: { id: originalReview.id },
      }),
    ).not.toBeNull();
    expect(
      await prisma.auditLog.findUnique({
        where: { id: originalAudit.id },
      }),
    ).not.toBeNull();
    expect(
      await prisma.auditLog.findFirst({
        where: { actorId: account.id, action: 'ACCOUNT_ANONYMIZED' },
      }),
    ).not.toBeNull();

    const oldAccessToken = await request('/auth/me', { token: account.token });
    expect(oldAccessToken.response.status).toBe(401);
    const login = await request('/auth/login', {
      method: 'POST',
      body: { email: account.email, password: account.password },
    });
    expect(login.response.status).toBe(401);
    const refresh = await request('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: account.refreshToken },
    });
    expect(refresh.response.status).toBe(401);
  });

  it('blocks anonymization while active tournament registrations remain', async () => {
    const account = await seedAccount('active-registration');
    const fixture = await createPaymentFixture(storeA.id, account.id);
    const result = await request('/players/me', {
      method: 'DELETE',
      token: account.token,
    });
    expect(result.response.status).toBe(409);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: account.id } }))
        .deletedAt,
    ).toBeNull();
    expect(
      await prisma.tournamentRegistration.findUnique({
        where: { id: fixture.registration.id },
      }),
    ).not.toBeNull();
  });

  it('blocks anonymization for the sole owner of a store', async () => {
    const account = await seedAccount('sole-store-owner');
    const store = await createStore(account, 'sole-owner-store');
    const result = await request('/players/me', {
      method: 'DELETE',
      token: account.token,
    });
    expect(result.response.status).toBe(409);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: account.id } }))
        .deletedAt,
    ).toBeNull();
    expect(
      await prisma.storeMember.count({
        where: { storeId: store.id, userId: account.id },
      }),
    ).toBe(1);
  });

  it('creates a valid pending registration with a payment-matched reservation', async () => {
    const account = await seedAccount('registration-valid');
    const tournament = await createTournament(storeA.id, {
      maxParticipants: 1,
      paymentDeadlineHours: 2,
    });

    const result = await registerForTournament(account, tournament.id);

    expect(result.response.status).toBe(201);
    const registration = await prisma.tournamentRegistration.findFirstOrThrow({
      where: { tournamentId: tournament.id },
    });
    expect(registration.status).toBe(RegistrationStatus.PENDING_PAYMENT);
    expect(registration.reservationExpiresAt).toEqual(
      registration.paymentDeadline,
    );
    expect(registration.paymentDeadline!.getTime()).toBeGreaterThan(Date.now());
  });

  it('rejects registration when the tournament is not open', async () => {
    const account = await seedAccount('registration-ineligible');
    const tournament = await createTournament(storeA.id);
    await prisma.tournament.update({
      where: { id: tournament.id },
      data: { status: TournamentStatus.DRAFT },
    });

    const result = await registerForTournament(account, tournament.id);

    expect(result.response.status).toBe(409);
    expect(
      await prisma.tournamentRegistration.count({
        where: { tournamentId: tournament.id },
      }),
    ).toBe(0);
  });

  it('rejects duplicate registrations and keeps one database record', async () => {
    const account = await seedAccount('registration-duplicate');
    const tournament = await createTournament(storeA.id);

    const first = await registerForTournament(account, tournament.id);
    const duplicate = await registerForTournament(account, tournament.id);

    expect(first.response.status).toBe(201);
    expect(duplicate.response.status).toBe(409);
    expect(
      await prisma.tournamentRegistration.count({
        where: { tournamentId: tournament.id },
      }),
    ).toBe(1);
  });

  it('places additional players on the waitlist when no seats remain', async () => {
    const firstPlayer = await seedAccount('registration-seat-owner');
    const waitingPlayer = await seedAccount('registration-waiting');
    const tournament = await createTournament(storeA.id, {
      maxParticipants: 1,
    });

    const first = await registerForTournament(firstPlayer, tournament.id);
    const waiting = await registerForTournament(waitingPlayer, tournament.id);

    expect(first.response.status).toBe(201);
    expect(waiting.response.status).toBe(201);
    const registrations = await prisma.tournamentRegistration.findMany({
      where: { tournamentId: tournament.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(registrations.map(({ status }) => status)).toEqual([
      RegistrationStatus.PENDING_PAYMENT,
      RegistrationStatus.WAITLIST,
    ]);
    expect(registrations[1].reservationExpiresAt).toBeNull();
    expect(registrations[1].paymentDeadline).toBeNull();
  });

  it('serializes concurrent registrations for the last available seat', async () => {
    const players = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        seedAccount(`registration-concurrent-${index}`),
      ),
    );
    const tournament = await createTournament(storeA.id, {
      maxParticipants: 1,
    });

    const responses = await Promise.all(
      players.map((player) => registerForTournament(player, tournament.id)),
    );

    expect(responses.map(({ response }) => response.status)).toEqual(
      Array(6).fill(201),
    );
    const registrations = await prisma.tournamentRegistration.findMany({
      where: { tournamentId: tournament.id },
    });
    expect(registrations).toHaveLength(6);
    expect(
      registrations.filter(
        ({ status }) => status === RegistrationStatus.PENDING_PAYMENT,
      ),
    ).toHaveLength(1);
    expect(
      registrations.filter(
        ({ status }) => status === RegistrationStatus.WAITLIST,
      ),
    ).toHaveLength(5);
    expect(
      await prisma.tournamentRegistration.count({
        where: {
          tournamentId: tournament.id,
          status: {
            in: [
              RegistrationStatus.CONFIRMED,
              RegistrationStatus.PENDING_PAYMENT,
            ],
          },
          reservationExpiresAt: { gt: new Date() },
        },
      }),
    ).toBe(1);
  });

  it('expires stale reservations and releases their seats to the waitlist', async () => {
    const players = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        seedAccount(`registration-expiry-${index}`),
      ),
    );
    const tournament = await createTournament(storeA.id, {
      maxParticipants: 3,
    });
    const created: Array<{ id: string }> = [];
    for (const player of players) {
      const result = await registerForTournament(player, tournament.id);
      expect(result.response.status).toBe(201);
      created.push(
        await prisma.tournamentRegistration.findFirstOrThrow({
          where: {
            tournamentId: tournament.id,
            player: { userId: player.id },
          },
        }),
      );
    }

    const baseline = Date.now() - 10_000;
    await Promise.all(
      created.map((registration, index) =>
        prisma.tournamentRegistration.update({
          where: { id: registration.id },
          data: { createdAt: new Date(baseline + index * 1000) },
        }),
      ),
    );
    const expiredAt = new Date(Date.now() - 60_000);
    await prisma.tournamentRegistration.updateMany({
      where: {
        id: { in: created.slice(0, 3).map(({ id }) => id) },
      },
      data: {
        reservationExpiresAt: expiredAt,
        paymentDeadline: expiredAt,
      },
    });

    const stalePendingCount = await prisma.tournamentRegistration.count({
      where: {
        status: RegistrationStatus.PENDING_PAYMENT,
        OR: [
          { reservationExpiresAt: { lte: new Date() } },
          { reservationExpiresAt: null },
          { paymentDeadline: { lte: new Date() } },
          { paymentDeadline: null },
        ],
      },
    });
    const registrationsService = new RegistrationsService(prisma as never);
    const expiryService = new RegistrationExpiryService(
      prisma as never,
      registrationsService,
    );
    await expect(expiryService.expirePendingRegistrations()).resolves.toEqual({
      count: stalePendingCount,
    });

    const refreshed = await prisma.tournamentRegistration.findMany({
      where: { tournamentId: tournament.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(
      refreshed.filter(({ status }) => status === RegistrationStatus.EXPIRED),
    ).toHaveLength(3);
    expect(
      refreshed.filter(
        ({ status }) => status === RegistrationStatus.PENDING_PAYMENT,
      ),
    ).toHaveLength(3);
    expect(
      refreshed.filter(({ status }) => status === RegistrationStatus.WAITLIST),
    ).toHaveLength(2);
    expect(
      refreshed.find(({ id }) => id === created[3].id)?.status,
    ).toBe(RegistrationStatus.PENDING_PAYMENT);
    expect(
      refreshed.find(({ id }) => id === created[4].id)?.status,
    ).toBe(RegistrationStatus.PENDING_PAYMENT);
    expect(
      refreshed.find(({ id }) => id === created[5].id)?.status,
    ).toBe(RegistrationStatus.PENDING_PAYMENT);
    expect(
      refreshed.find(({ id }) => id === created[6].id)?.status,
    ).toBe(RegistrationStatus.WAITLIST);
    expect(
      refreshed.find(({ id }) => id === created[7].id)?.status,
    ).toBe(RegistrationStatus.WAITLIST);
    expect(
      await prisma.auditLog.count({
        where: {
          entityType: 'REGISTRATION',
          entityId: { in: created.slice(0, 3).map(({ id }) => id) },
          action: 'REGISTRATION_EXPIRED',
        },
      }),
    ).toBe(3);
  });

  it('promotes every available place in deterministic waitlist order', async () => {
    const players = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        seedAccount(`registration-promotion-${index}`),
      ),
    );
    const tournament = await createTournament(storeA.id, {
      maxParticipants: 3,
    });
    const created: Array<{ id: string }> = [];
    for (const player of players) {
      const result = await registerForTournament(player, tournament.id);
      expect(result.response.status).toBe(201);
      created.push(
        await prisma.tournamentRegistration.findFirstOrThrow({
          where: {
            tournamentId: tournament.id,
            player: { userId: player.id },
          },
        }),
      );
    }
    const baseline = Date.now() - 10_000;
    await Promise.all(
      created.map((registration, index) =>
        prisma.tournamentRegistration.update({
          where: { id: registration.id },
          data: { createdAt: new Date(baseline + index * 1000) },
        }),
      ),
    );
    await prisma.tournamentRegistration.updateMany({
      where: { id: { in: created.slice(0, 3).map(({ id }) => id) } },
      data: { status: RegistrationStatus.CANCELLED },
    });

    const registrationsService = new RegistrationsService(prisma as never);
    await prisma.$transaction((tx) =>
      registrationsService.promoteNextWaitlisted(tx, tournament.id),
    );

    const refreshed = await prisma.tournamentRegistration.findMany({
      where: { tournamentId: tournament.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(refreshed.slice(3).map(({ status }) => status)).toEqual([
      RegistrationStatus.PENDING_PAYMENT,
      RegistrationStatus.PENDING_PAYMENT,
    ]);
    expect(
      refreshed.find(({ id }) => id === created[3].id)?.status,
    ).toBe(RegistrationStatus.PENDING_PAYMENT);
    expect(
      refreshed.find(({ id }) => id === created[4].id)?.status,
    ).toBe(RegistrationStatus.PENDING_PAYMENT);
    expect(
      await prisma.auditLog.count({
        where: {
          action: 'WAITLIST_PROMOTED',
          entityId: { in: created.slice(3).map(({ id }) => id) },
        },
      }),
    ).toBe(2);
  });

  it('does not double-promote when waitlist processing runs concurrently', async () => {
    const players = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        seedAccount(`registration-promotion-race-${index}`),
      ),
    );
    const tournament = await createTournament(storeA.id, {
      maxParticipants: 2,
    });
    const created: Array<{ id: string }> = [];
    for (const player of players) {
      const result = await registerForTournament(player, tournament.id);
      expect(result.response.status).toBe(201);
      created.push(
        await prisma.tournamentRegistration.findFirstOrThrow({
          where: {
            tournamentId: tournament.id,
            player: { userId: player.id },
          },
        }),
      );
    }
    const baseline = Date.now() - 10_000;
    await Promise.all(
      created.map((registration, index) =>
        prisma.tournamentRegistration.update({
          where: { id: registration.id },
          data: { createdAt: new Date(baseline + index * 1000) },
        }),
      ),
    );
    await prisma.tournamentRegistration.updateMany({
      where: { id: { in: created.slice(0, 2).map(({ id }) => id) } },
      data: { status: RegistrationStatus.CANCELLED },
    });

    const registrationsService = new RegistrationsService(prisma as never);
    const promoted = await Promise.all([
      prisma.$transaction((tx) =>
        registrationsService.promoteNextWaitlisted(tx, tournament.id),
      ),
      prisma.$transaction((tx) =>
        registrationsService.promoteNextWaitlisted(tx, tournament.id),
      ),
    ]);

    expect(promoted.reduce((total, count) => total + count, 0)).toBe(2);
    const refreshed = await prisma.tournamentRegistration.findMany({
      where: { tournamentId: tournament.id },
    });
    expect(
      refreshed.filter(
        ({ status }) => status === RegistrationStatus.PENDING_PAYMENT,
      ),
    ).toHaveLength(2);
    expect(
      refreshed.filter(({ status }) => status === RegistrationStatus.WAITLIST),
    ).toHaveLength(1);
    expect(
      refreshed.find(({ id }) => id === created[2].id)?.status,
    ).toBe(RegistrationStatus.PENDING_PAYMENT);
    expect(
      refreshed.find(({ id }) => id === created[3].id)?.status,
    ).toBe(RegistrationStatus.PENDING_PAYMENT);
    expect(
      refreshed.find(({ id }) => id === created[4].id)?.status,
    ).toBe(RegistrationStatus.WAITLIST);
  });

  it('rejects payment approval after the reservation has expired', async () => {
    const fixture = await createPaymentFixture(storeA.id, playerA.id);
    const expiredAt = new Date(Date.now() - 60_000);
    await prisma.tournamentRegistration.update({
      where: { id: fixture.registration.id },
      data: {
        reservationExpiresAt: expiredAt,
        paymentDeadline: expiredAt,
      },
    });

    const registrationsService = new RegistrationsService(prisma as never);
    const expiryService = new RegistrationExpiryService(
      prisma as never,
      registrationsService,
    );
    await expect(expiryService.expirePendingRegistrations()).resolves.toEqual({
      count: 1,
    });

    const result = await request(
      `/payments/${fixture.payment.id}/approve`,
      { method: 'POST', token: financeA.token },
    );

    expect(result.response.status).toBe(400);
    expect(
      await prisma.payment.findUniqueOrThrow({
        where: { id: fixture.payment.id },
      }),
    ).toMatchObject({ status: PaymentStatus.EXPIRED });
    expect(
      await prisma.tournamentRegistration.findUniqueOrThrow({
        where: { id: fixture.registration.id },
      }),
    ).toMatchObject({ status: RegistrationStatus.EXPIRED });
    expect(
      await prisma.auditLog.count({
        where: {
          action: 'PAYMENT_EXPIRED',
          entityId: fixture.payment.id,
        },
      }),
    ).toBe(1);
  });

  it('confirms the registration atomically when its payment is approved', async () => {
    const fixture = await createPaymentFixture(storeA.id, playerA.id);

    const result = await request(
      `/payments/${fixture.payment.id}/approve`,
      { method: 'POST', token: financeA.token },
    );

    expect(result.response.status).toBe(201);
    const [payment, registration] = await Promise.all([
      prisma.payment.findUniqueOrThrow({
        where: { id: fixture.payment.id },
      }),
      prisma.tournamentRegistration.findUniqueOrThrow({
        where: { id: fixture.registration.id },
      }),
    ]);
    expect(payment.status).toBe(PaymentStatus.APPROVED);
    expect(registration.status).toBe(RegistrationStatus.CONFIRMED);
  });

  it('stores a valid payment proof privately and preserves its bytes', async () => {
    const account = await seedAccount('payment-upload-valid');
    const tournament = await createTournament(storeA.id);
    const registrationResult = await registerForTournament(
      account,
      tournament.id,
    );
    expect(registrationResult.response.status).toBe(201);
    const registration = await prisma.tournamentRegistration.findFirstOrThrow({
      where: {
        tournamentId: tournament.id,
        player: { userId: account.id },
      },
    });
    const proof = Buffer.from('%PDF-1.7\nprivate test receipt\n');

    const result = await uploadFile(
      `/registrations/${registration.id}/payment-proof`,
      account.token,
      'receipt.pdf',
      'application/pdf',
      proof,
    );

    expect(result.response.status).toBe(201);
    const payment = await prisma.payment.findFirstOrThrow({
      where: { registrationId: registration.id },
    });
    expect(payment.status).toBe(PaymentStatus.UNDER_REVIEW);
    expect(payment.proofKey).toMatch(/^payments\//);
    expect(
      await readFile(join(storageDirectory, payment.proofKey!)),
    ).toEqual(proof);
  });

  it('rejects invalid payment file type, extension, and signature', async () => {
    const account = await seedAccount('payment-upload-invalid');
    const tournament = await createTournament(storeA.id);
    const registrationResult = await registerForTournament(
      account,
      tournament.id,
    );
    expect(registrationResult.response.status).toBe(201);
    const registration = await prisma.tournamentRegistration.findFirstOrThrow({
      where: {
        tournamentId: tournament.id,
        player: { userId: account.id },
      },
    });

    const invalidFiles = [
      ['receipt.txt', 'text/plain', Buffer.from('not a receipt')],
      ['receipt.png', 'image/jpeg', Buffer.from([137, 80, 78, 71])],
      ['receipt.pdf', 'application/pdf', Buffer.from('not a PDF')],
    ] as const;
    for (const [name, mimeType, contents] of invalidFiles) {
      const result = await uploadFile(
        `/registrations/${registration.id}/payment-proof`,
        account.token,
        name,
        mimeType,
        contents,
      );
      expect(result.response.status).toBe(400);
    }
    expect(
      await prisma.payment.count({
        where: { registrationId: registration.id },
      }),
    ).toBe(0);
  });

  it('rejects payment proofs that exceed the upload limit', async () => {
    const account = await seedAccount('payment-upload-large');
    const tournament = await createTournament(storeA.id);
    const registrationResult = await registerForTournament(
      account,
      tournament.id,
    );
    expect(registrationResult.response.status).toBe(201);
    const registration = await prisma.tournamentRegistration.findFirstOrThrow({
      where: {
        tournamentId: tournament.id,
        player: { userId: account.id },
      },
    });
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1, 0x41);

    const result = await uploadFile(
      `/registrations/${registration.id}/payment-proof`,
      account.token,
      'large.pdf',
      'application/pdf',
      oversized,
    );

    expect(result.response.status).toBe(413);
    expect(
      await prisma.payment.count({
        where: { registrationId: registration.id },
      }),
    ).toBe(0);
  });

  it('limits payment history and proof access to the owning player', async () => {
    const fixture = await createPaymentFixture(storeA.id, playerA.id);

    const anotherPlayerHistory = await request(
      `/registrations/${fixture.registration.id}/payments`,
      { token: playerB.token },
    );
    const anotherPlayerProof = await request(
      `/payments/${fixture.payment.id}/proof`,
      { token: playerB.token },
    );

    expect(anotherPlayerHistory.response.status).toBe(404);
    expect(anotherPlayerProof.response.status).toBe(403);
  });

  it('requires a rejection reason and records the review and audit event', async () => {
    const fixture = await createPaymentFixture(storeA.id, playerA.id);
    const missingReason = await request(
      `/payments/${fixture.payment.id}/reject`,
      { method: 'POST', token: financeA.token, body: { reason: '   ' } },
    );
    expect(missingReason.response.status).toBe(400);

    const rejection = await request(
      `/payments/${fixture.payment.id}/reject`,
      {
        method: 'POST',
        token: financeA.token,
        body: { reason: 'Transfer value does not match.' },
      },
    );

    expect(rejection.response.status).toBe(201);
    const review = await prisma.paymentReview.findFirstOrThrow({
      where: { paymentId: fixture.payment.id },
    });
    expect(review).toMatchObject({
      reviewerId: financeA.id,
      status: PaymentStatus.REJECTED,
      reason: 'Transfer value does not match.',
    });
    expect(
      await prisma.auditLog.findFirst({
        where: {
          entityId: fixture.payment.id,
          action: 'PAYMENT_REJECTED',
        },
      }),
    ).not.toBeNull();
  });

  it('allows resubmission after rejection without deleting payment history', async () => {
    const account = await seedAccount('payment-resubmission');
    const tournament = await createTournament(storeA.id);
    const registrationResult = await registerForTournament(
      account,
      tournament.id,
    );
    expect(registrationResult.response.status).toBe(201);
    const registration = await prisma.tournamentRegistration.findFirstOrThrow({
      where: {
        tournamentId: tournament.id,
        player: { userId: account.id },
      },
    });
    const firstProof = Buffer.from('%PDF-1.7\nfirst receipt\n');
    const firstUpload = await uploadFile(
      `/registrations/${registration.id}/payment-proof`,
      account.token,
      'first.pdf',
      'application/pdf',
      firstProof,
    );
    expect(firstUpload.response.status).toBe(201);
    const firstPayment = await prisma.payment.findFirstOrThrow({
      where: { registrationId: registration.id },
    });
    await request(`/payments/${firstPayment.id}/reject`, {
      method: 'POST',
      token: financeA.token,
      body: { reason: 'Please upload a clearer receipt.' },
    }).then(({ response }) => expect(response.status).toBe(201));

    const secondProof = Buffer.from('%PDF-1.7\nreplacement receipt\n');
    const secondUpload = await uploadFile(
      `/registrations/${registration.id}/payment-proof`,
      account.token,
      'second.pdf',
      'application/pdf',
      secondProof,
    );

    expect(secondUpload.response.status).toBe(201);
    const payments = await prisma.payment.findMany({
      where: { registrationId: registration.id },
      include: { reviews: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(payments).toHaveLength(2);
    expect(payments[0].status).toBe(PaymentStatus.REJECTED);
    expect(payments[1].status).toBe(PaymentStatus.UNDER_REVIEW);
    expect(payments[0].reviews).toHaveLength(1);
    expect(
      await readFile(join(storageDirectory, payments[0].proofKey!)),
    ).toEqual(firstProof);

    const playerHistory = await request(
      `/registrations/${registration.id}/payments`,
      { token: account.token },
    );
    expect(playerHistory.response.status).toBe(200);
    expect(playerHistory.data).toHaveLength(2);
    expect(playerHistory.data[0]).not.toHaveProperty('proofKey');
    expect(playerHistory.data[0].reviews).toHaveLength(1);
  });

  it('serializes competing approval and rejection requests', async () => {
    const fixture = await createPaymentFixture(storeA.id, playerA.id);

    const results = await Promise.all([
      request(`/payments/${fixture.payment.id}/approve`, {
        method: 'POST',
        token: financeA.token,
      }),
      request(`/payments/${fixture.payment.id}/reject`, {
        method: 'POST',
        token: ownerA.token,
        body: { reason: 'Concurrent review.' },
      }),
    ]);

    expect(results.map(({ response }) => response.status).sort()).toEqual([
      201,
      400,
    ]);
    expect(
      await prisma.paymentReview.count({
        where: { paymentId: fixture.payment.id },
      }),
    ).toBe(1);
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: fixture.payment.id },
    });
    const registration = await prisma.tournamentRegistration.findUniqueOrThrow({
      where: { id: fixture.registration.id },
    });
    expect([PaymentStatus.APPROVED, PaymentStatus.REJECTED]).toContain(
      payment.status,
    );
    expect(registration.status).toBe(
      payment.status === PaymentStatus.APPROVED
        ? RegistrationStatus.CONFIRMED
        : RegistrationStatus.PENDING_PAYMENT,
    );
  });

  it('accepts a valid TXT deck list and records author, hash, and stored bytes', async () => {
    const account = await seedAccount('deck-list-valid');
    const { registration } = await createDeckListFixture(account, storeA.id);
    const content = Buffer.from('4 Pikachu\n4 Pichu\n', 'utf8');

    const result = await uploadFile(
      `/registrations/${registration.id}/deck-list`,
      account.token,
      'deck.txt',
      'text/plain',
      content,
    );

    expect(result.response.status).toBe(201);
    expect(result.data).not.toHaveProperty('fileKey');
    const version = await prisma.deckListVersion.findFirstOrThrow({
      where: { deckList: { registrationId: registration.id } },
    });
    expect(version).toMatchObject({
      version: 1,
      uploadedById: account.id,
      mimeType: 'text/plain',
      sha256: createHash('sha256').update(content).digest('hex'),
    });
    expect(version.createdAt).toBeInstanceOf(Date);
    expect(await readFile(join(storageDirectory, version.fileKey))).toEqual(
      content,
    );
  });

  it('rejects PDFs, images, and mismatched deck-list MIME types', async () => {
    const account = await seedAccount('deck-list-invalid');
    const { registration } = await createDeckListFixture(account, storeA.id);
    const invalidFiles = [
      ['deck.pdf', 'application/pdf', Buffer.from('%PDF-1.7')],
      ['deck.jpg', 'image/jpeg', Buffer.from([255, 216, 255])],
      ['deck.txt', 'application/pdf', Buffer.from('4 Pikachu\n')],
    ] as const;

    for (const [name, mimeType, content] of invalidFiles) {
      const result = await uploadFile(
        `/registrations/${registration.id}/deck-list`,
        account.token,
        name,
        mimeType,
        content,
      );
      expect(result.response.status).toBe(400);
    }
    expect(
      await prisma.deckList.count({
        where: { registrationId: registration.id },
      }),
    ).toBe(0);
  });

  it('rejects deck-list uploads larger than 15 MB', async () => {
    const account = await seedAccount('deck-list-large');
    const { registration } = await createDeckListFixture(account, storeA.id);
    const oversized = Buffer.alloc(15 * 1024 * 1024 + 1, 0x41);

    const result = await uploadFile(
      `/registrations/${registration.id}/deck-list`,
      account.token,
      'large.txt',
      'text/plain',
      oversized,
    );

    expect(result.response.status).toBe(413);
    expect(
      await prisma.deckList.count({
        where: { registrationId: registration.id },
      }),
    ).toBe(0);
  });

  it('creates a new version for each deck-list replacement', async () => {
    const account = await seedAccount('deck-list-versions');
    const { registration } = await createDeckListFixture(account, storeA.id);

    const contents = [
      Buffer.from('4 Pikachu\n'),
      Buffer.from('4 Pichu\n'),
    ];
    for (const content of contents) {
      const result = await uploadFile(
        `/registrations/${registration.id}/deck-list`,
        account.token,
        'deck.txt',
        'text/plain',
        content,
      );
      expect(result.response.status).toBe(201);
    }

    const versions = await prisma.deckListVersion.findMany({
      where: { deckList: { registrationId: registration.id } },
      orderBy: { version: 'asc' },
    });
    expect(versions.map(({ version }) => version)).toEqual([1, 2]);
    expect(versions[1].uploadedById).toBe(account.id);
    const olderVersion = await request(
      `/registrations/${registration.id}/deck-list/versions/1/file`,
      { token: account.token },
    );
    expect(olderVersion.response.status).toBe(200);
    expect(olderVersion.data).toBe(contents[0].toString('utf8'));
    const unrelatedDownload = await request(
      `/registrations/${registration.id}/deck-list/versions/1/file`,
      { token: playerB.token },
    );
    expect(unrelatedDownload.response.status).toBe(403);
    expect(
      await prisma.auditLog.count({
        where: {
          entityType: 'DECK_LIST',
          entityId: versions[0].deckListId,
          action: {
            in: [
              'DECK_LIST_UPLOADED',
              'DECK_LIST_REPLACED',
              'DECK_LIST_VERSION_DOWNLOADED',
            ],
          },
        },
      }),
    ).toBe(3);
  });

  it('preserves older files and allows duplicate-content versions', async () => {
    const account = await seedAccount('deck-list-retention');
    const { registration } = await createDeckListFixture(account, storeA.id);
    const content = Buffer.from('4 Pikachu\n');

    for (let upload = 0; upload < 2; upload += 1) {
      const result = await uploadFile(
        `/registrations/${registration.id}/deck-list`,
        account.token,
        'same-deck.txt',
        'text/plain',
        content,
      );
      expect(result.response.status).toBe(201);
    }

    const versions = await prisma.deckListVersion.findMany({
      where: { deckList: { registrationId: registration.id } },
      orderBy: { version: 'asc' },
    });
    expect(versions).toHaveLength(2);
    expect(versions[0].sha256).toBe(versions[1].sha256);
    expect(versions[0].fileKey).not.toBe(versions[1].fileKey);
    for (const version of versions) {
      expect(await readFile(join(storageDirectory, version.fileKey))).toEqual(
        content,
      );
    }
  });

  it("does not let a player read another player's deck-list metadata", async () => {
    const account = await seedAccount('deck-list-owner');
    const { registration } = await createDeckListFixture(account, storeA.id);
    const uploaded = await uploadFile(
      `/registrations/${registration.id}/deck-list`,
      account.token,
      'deck.txt',
      'text/plain',
      Buffer.from('4 Pikachu\n'),
    );
    expect(uploaded.response.status).toBe(201);

    const otherPlayer = await request(
      `/registrations/${registration.id}/deck-list`,
      { token: playerB.token },
    );

    expect(otherPlayer.response.status).toBe(403);
  });

  it('does not allow store staff to access another store’s deck lists', async () => {
    const { registration, tournament } = await createDeckListFixture(
      playerA,
      storeB.id,
    );
    const uploaded = await uploadFile(
      `/registrations/${registration.id}/deck-list`,
      playerA.token,
      'deck.txt',
      'text/plain',
      Buffer.from('4 Pikachu\n'),
    );
    expect(uploaded.response.status).toBe(201);

    const crossStoreList = await request(
      `/tournaments/${tournament.id}/deck-lists`,
      { token: organizerA.token },
    );
    const crossStoreDownload = await request(
      `/registrations/${registration.id}/deck-list/file`,
      { token: organizerA.token },
    );

    expect(crossStoreList.response.status).toBe(403);
    expect(crossStoreDownload.response.status).toBe(403);
  });

  it('allows authorized players and store staff to download deck lists', async () => {
    const account = await seedAccount('deck-list-download');
    const { registration, tournament } = await createDeckListFixture(
      account,
      storeA.id,
    );
    const content = Buffer.from('4 Pikachu\n4 Pichu\n');
    const uploaded = await uploadFile(
      `/registrations/${registration.id}/deck-list`,
      account.token,
      'deck.txt',
      'text/plain',
      content,
    );
    expect(uploaded.response.status).toBe(201);

    const playerDownload = await request(
      `/registrations/${registration.id}/deck-list/file`,
      { token: account.token },
    );
    const staffDownload = await request(
      `/registrations/${registration.id}/deck-list/file`,
      { token: judgeA.token },
    );
    const staffList = await request(
      `/tournaments/${tournament.id}/deck-lists`,
      { token: organizerA.token },
    );

    expect(playerDownload.response.status).toBe(200);
    expect(playerDownload.data).toBe(content.toString('utf8'));
    expect(
      playerDownload.response.headers.get('content-disposition'),
    ).toContain('attachment;');
    expect(staffDownload.response.status).toBe(200);
    expect(staffDownload.data).toBe(content.toString('utf8'));
    expect(staffList.response.status).toBe(200);
    expect(staffList.data[0]).not.toHaveProperty('fileKey');
    expect(staffList.data[0].versions).toHaveLength(1);
  });

  it('denies deck-list downloads to unrelated players', async () => {
    const account = await seedAccount('deck-list-download-owner');
    const { registration } = await createDeckListFixture(account, storeA.id);
    const uploaded = await uploadFile(
      `/registrations/${registration.id}/deck-list`,
      account.token,
      'deck.txt',
      'text/plain',
      Buffer.from('4 Pikachu\n'),
    );
    expect(uploaded.response.status).toBe(201);

    const result = await request(
      `/registrations/${registration.id}/deck-list/file`,
      { token: playerB.token },
    );

    expect(result.response.status).toBe(403);
  });
});
