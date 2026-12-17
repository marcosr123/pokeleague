import { mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  const envKeys = [
    'PRIVATE_STORAGE_DIR',
    'S3_BUCKET',
    'S3_REGION',
    'S3_ENDPOINT',
    'S3_FORCE_PATH_STYLE',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
  ] as const;
  let originalEnv: Partial<Record<(typeof envKeys)[number], string>>;
  let storageDirectory: string;
  let send: jest.SpyInstance;

  beforeEach(async () => {
    originalEnv = {};
    for (const key of envKeys) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
    storageDirectory = await mkdtemp(join(tmpdir(), 'pokeleague-storage-'));
    process.env.PRIVATE_STORAGE_DIR = storageDirectory;
    send = jest
      .spyOn(S3Client.prototype, 'send')
      .mockImplementation(async () => ({ $metadata: {} }) as never);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    for (const key of envKeys) {
      const value = originalEnv[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await rm(storageDirectory, { recursive: true, force: true });
  });

  it('stores, reads, and removes local files under the private root', async () => {
    const service = new StorageService();
    const content = Buffer.from('private proof');
    const key = await service.save('payments', 'proof.pdf', content);
    const filePath = service.absolutePath(key);

    expect(await readFile(filePath)).toEqual(content);
    expect(await service.read(key)).toEqual(content);
    await service.remove(key);
    await expect(readFile(filePath)).rejects.toThrow();
  });

  it('rejects keys that escape the storage root or use unsupported categories', async () => {
    const service = new StorageService();

    expect(() => service.absolutePath('payments/../../outside.txt')).toThrow(
      'Invalid private storage key',
    );
    await expect(service.read('payments/../../outside.txt')).rejects.toThrow(
      'Invalid private storage key',
    );
    await expect(service.remove('public/file.txt')).rejects.toThrow(
      'Invalid private storage key',
    );
  });

  it('uploads privately to S3 without setting a public ACL', async () => {
    process.env.S3_BUCKET = 'private-test-bucket';
    process.env.S3_REGION = 'us-east-1';
    const service = new StorageService();

    const key = await service.save(
      'deck-lists',
      'deck list.txt',
      Buffer.from('private deck list'),
    );
    const command = send.mock.calls[0]?.[0];

    expect(command).toBeInstanceOf(PutObjectCommand);
    if (!(command instanceof PutObjectCommand)) {
      throw new Error('Expected an S3 upload command.');
    }
    expect(command.input.Bucket).toBe('private-test-bucket');
    expect(command.input.Key).toBe(key);
    expect(command.input.ServerSideEncryption).toBe('AES256');
    expect(command.input).not.toHaveProperty('ACL');
    expect(key).not.toMatch(/^https?:\/\//);
  });

  it('reads and deletes S3 objects and propagates provider errors', async () => {
    process.env.S3_BUCKET = 'private-test-bucket';
    process.env.S3_REGION = 'us-east-1';
    const service = new StorageService();
    const key = 'payments/00000000-0000-4000-8000-000000000000-proof.pdf';
    const content = Buffer.from('private proof');

    send.mockImplementationOnce(
      async () =>
        ({
          $metadata: {},
          Body: Readable.from([content]),
        }) as never,
    );
    await expect(service.read(key)).resolves.toEqual(content);
    expect(send.mock.calls[0]?.[0]).toBeInstanceOf(GetObjectCommand);

    send.mockResolvedValueOnce({ $metadata: {} } as never);
    await service.remove(key);
    expect(send.mock.calls[1]?.[0]).toBeInstanceOf(DeleteObjectCommand);

    send.mockImplementationOnce(async () => {
      throw new Error('S3 unavailable');
    });
    await expect(service.read(key)).rejects.toThrow('S3 unavailable');
  });

  it('accepts valid PDF signatures', () => {
    const service = new StorageService();
    expect(() => service.validateContent(Buffer.from('%PDF-1.7 test'), 'application/pdf')).not.toThrow();
  });

  it('rejects renamed text files', () => {
    const service = new StorageService();
    expect(() => service.validateContent(Buffer.from('not a pdf'), 'application/pdf')).toThrow(
      'assinatura PDF',
    );
  });

  it('accepts valid PNG signatures', () => {
    const service = new StorageService();
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(() => service.validateContent(png, 'image/png')).not.toThrow();
  });

  it('accepts non-empty UTF-8 text files', () => {
    const service = new StorageService();
    expect(() =>
      service.validateContent(Buffer.from('4 Pikachu\n', 'utf8'), 'text/plain'),
    ).not.toThrow();
  });

  it('rejects invalid UTF-8 bytes and embedded NULs in text files', () => {
    const service = new StorageService();
    expect(() =>
      service.validateContent(Buffer.from([0xff]), 'text/plain'),
    ).toThrow('texto UTF-8 válido');
    expect(() =>
      service.validateContent(Buffer.from('deck\u0000list'), 'text/plain'),
    ).toThrow('texto UTF-8 válido');
  });
});
