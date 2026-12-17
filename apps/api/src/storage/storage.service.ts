import { Injectable } from '@nestjs/common';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'path';
import { randomUUID } from 'crypto';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

@Injectable()
export class StorageService {
  private readonly root = resolve(process.env.PRIVATE_STORAGE_DIR || 'private-storage');
  private readonly s3: S3Client | null = process.env.S3_BUCKET
    ? new S3Client({
        region: process.env.S3_REGION || 'auto',
        endpoint: process.env.S3_ENDPOINT || undefined,
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
        credentials: process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: process.env.S3_ACCESS_KEY_ID,
              secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
      })
    : null;

  async save(category: 'payments' | 'deck-lists', originalName: string, buffer: Buffer) {
    const safeName = basename(originalName).replace(/[^a-zA-Z0-9_.-]/g, '_');
    const key = `${category}/${randomUUID()}-${safeName}`;
    this.validateKey(key);
    if (this.s3 && process.env.S3_BUCKET) {
      await this.s3.send(new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentDisposition: `inline; filename="${safeName}"`,
        ServerSideEncryption: 'AES256',
      }));
      return key;
    }
    const filePath = this.absolutePath(key);
    await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
    await writeFile(filePath, buffer, { mode: 0o600 });
    return key;
  }

  async read(key: string) {
    this.validateKey(key);
    if (this.s3 && process.env.S3_BUCKET) {
      const result = await this.s3.send(new GetObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
      }));
      if (!result.Body) throw new Error('Arquivo privado vazio ou não encontrado.');
      const chunks: Uint8Array[] = [];
      for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
        chunks.push(chunk);
      }
      return Buffer.concat(chunks.map(chunk => Buffer.from(chunk)));
    }
    return readFile(this.absolutePath(key));
  }

  async remove(key: string) {
    this.validateKey(key);
    if (this.s3 && process.env.S3_BUCKET) {
      await this.s3.send(new DeleteObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
      }));
      return;
    }
    await unlink(this.absolutePath(key));
  }

  absolutePath(key: string) {
    this.validateKey(key);
    const filePath = resolve(this.root, key);
    const relativePath = relative(this.root, filePath);
    if (
      !relativePath ||
      relativePath === '..' ||
      relativePath.startsWith(`..${sep}`) ||
      isAbsolute(relativePath)
    ) {
      throw new Error('Invalid private storage key.');
    }
    return filePath;
  }

  private validateKey(key: string) {
    if (
      !/^(payments|deck-lists)\/[A-Za-z0-9_.-]+$/.test(key) ||
      key.endsWith('/.') ||
      key.endsWith('/..')
    ) {
      throw new Error('Invalid private storage key.');
    }
  }

  validateContent(buffer: Buffer, mimeType: string) {
    if (mimeType === 'text/plain') {
      const text = buffer.toString('utf8');
      if (
        buffer.length === 0 ||
        text.includes('\u0000') ||
        !Buffer.from(text, 'utf8').equals(buffer)
      ) {
        throw new Error('O arquivo não contém texto UTF-8 válido.');
      }
      return;
    }
    if (mimeType === 'application/pdf') {
      if (!buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        throw new Error('O arquivo não possui assinatura PDF válida.');
      }
      return;
    }
    if (mimeType === 'image/png') {
      const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
      if (!buffer.subarray(0, 8).equals(signature)) {
        throw new Error('O arquivo não possui assinatura PNG válida.');
      }
      return;
    }
    if (mimeType === 'image/jpeg') {
      const jpeg = Buffer.from([255, 216, 255]);
      if (!buffer.subarray(0, 3).equals(jpeg)) {
        throw new Error('O arquivo não possui assinatura JPEG válida.');
      }
      return;
    }
    throw new Error('Tipo de arquivo não permitido.');
  }

  async ensureParent(key: string) {
    await mkdir(dirname(this.absolutePath(key)), {
      recursive: true,
      mode: 0o700,
    });
  }
}
