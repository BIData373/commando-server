import { GetObjectCommand } from '@aws-sdk/client-s3';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  databaseUrl,
  fileStorageApiKey,
  fileStorageAppName,
  fileStorageUrl,
  postgresPrismaUrl,
  s3Bucket
} from '../../src/common/consts/env';
import { ApiFileStorageService } from '../../src/entities/file-storage/api-file-storage.service';
import { createS3Client, S3_REQUIRED_ENV } from '../../src/entities/file-storage/functions/create-s3-client';
import { findMissingEnv } from '../../src/entities/file-storage/functions/find-missing-env';
import { SourceAttachmentService } from '../../src/entities/source-attachment/source-attachment.service';
import { PrismaClient } from '../../src/types/prisma';
import { S3_DOWNLOAD_TIMEOUT_MS, S3_KEY_PREFIX } from './consts';

const dryRun = process.argv.includes('--dry-run');

const missing = findMissingEnv({
  ...S3_REQUIRED_ENV,
  FILE_STORAGE_URL: fileStorageUrl,
  FILE_STORAGE_API_KEY: fileStorageApiKey,
  FILE_STORAGE_APP_NAME: fileStorageAppName
});

if (missing.length) {
  console.error(`[Migrate] Missing env vars: ${missing.join(', ')} — exiting`);
  process.exit(1);
}

const s3 = createS3Client(S3_DOWNLOAD_TIMEOUT_MS);

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: postgresPrismaUrl ?? databaseUrl }) });
const fileStorage = new ApiFileStorageService();

async function downloadFromS3(key: string) {
  const { Body, ContentType } = await s3.send(
    new GetObjectCommand({ Bucket: s3Bucket!, Key: key }),
    { abortSignal: AbortSignal.timeout(S3_DOWNLOAD_TIMEOUT_MS) }
  );

  if (!Body) {
    throw new Error('Empty S3 body');
  }

  return {
    buffer: Buffer.from(await Body.transformToByteArray()),
    contentType: ContentType ?? 'application/octet-stream'
  };
}

async function main() {
  const attachments = await prisma.sourceAttachment.findMany({
    where: { key: { startsWith: S3_KEY_PREFIX } },
    select: { id: true, key: true, name: true },
    orderBy: { id: 'asc' }
  });

  console.log(`[Migrate] ${attachments.length} attachment(s) to migrate${dryRun ? ' (dry run)' : ''}`);

  const failed: number[] = [];
  let migrated = 0;

  for (const { id, key, name } of attachments) {
    try {
      const { buffer, contentType } = await downloadFromS3(key);

      if (dryRun) {
        console.log(`[Migrate] #${id} "${name}" — ${buffer.length} bytes, ${contentType}`);
        continue;
      }

      const newKey = await fileStorage.upload(
        { buffer, name, contentType },
        SourceAttachmentService.folder
      );

      await prisma.sourceAttachment.update({
        where: { id },
        data: { key: newKey }
      });

      migrated++;
      console.log(`[Migrate] #${id} "${name}" — ${key} → ${newKey}`);
    } catch (err) {
      failed.push(id);
      console.error(`[Migrate] #${id} "${name}" failed (${key})`, err);
    }
  }

  console.log(`[Migrate] Done — migrated: ${migrated}, failed: ${failed.length}${failed.length ? ` (ids: ${failed.join(', ')})` : ''}`);

  if (failed.length) {
    process.exitCode = 1;
  }
}

main()
  .catch(err => {
    console.error('[Migrate] Fatal error', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
