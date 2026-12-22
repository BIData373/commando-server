import { PrismaPg } from '@prisma/adapter-pg';
import { readFileSync } from 'node:fs';
import { dbSSLCertName, dbSSLKeyName, postgresDatabase, postgresHost, postgresPassword, postgresPort, postgresPrismaUrl, postgresUser, serverPrefix, staticToken, useSSL } from '../../src/common/consts/env';
import { saveDatabaseCertificates } from '../../src/common/functions/ssl';
import { staticTokenHeader } from '../../src/common/consts/headers';
import { PrismaClient } from '../../src/types/prisma';

const SERVER_URL_ARG = '--server-url=';
const HEAD_TIMEOUT_MS = 30_000;

const dryRun = process.argv.includes('--dry-run');
const serverUrl = process.argv.find(arg => arg.startsWith(SERVER_URL_ARG))?.slice(SERVER_URL_ARG.length);

if (!serverUrl || !staticToken) {
  console.error(`[Backfill] ${!serverUrl ? `Missing ${SERVER_URL_ARG}<server url> argument` : 'Missing env var: STATIC_TOKEN'} — exiting`);
  process.exit(1);
}

if (useSSL) {
  saveDatabaseCertificates();
}

const prisma = new PrismaClient({
  adapter: new PrismaPg(postgresPrismaUrl
    ? { connectionString: postgresPrismaUrl }
    : {
      host: postgresHost,
      port: postgresPort,
      user: postgresUser,
      password: postgresPassword,
      database: postgresDatabase,
      ...(useSSL && {
        ssl: {
          cert: readFileSync(dbSSLCertName!),
          key: readFileSync(dbSSLKeyName!),
          rejectUnauthorized: false
        }
      })
    })
});

// HEAD on the app's download proxy: same auth/permission path as the client, no body comes back
async function fetchSize(id: number) {
  const url = `${serverUrl!.replace(/\/$/, '')}${serverPrefix ? `/${serverPrefix}` : ''}/source-attachment/${id}/file`;

  const response = await fetch(url, {
    method: 'HEAD',
    headers: { [staticTokenHeader]: staticToken! },
    signal: AbortSignal.timeout(HEAD_TIMEOUT_MS)
  });

  if (!response.ok) {
    throw new Error(`HEAD ${url} — status ${response.status}`);
  }

  const size = Number(response.headers.get('content-length'));

  if (!response.headers.has('content-length') || !Number.isInteger(size) || size < 0) {
    throw new Error(`HEAD ${url} — no valid content-length`);
  }

  return size;
}

async function main() {
  const attachments = await prisma.sourceAttachment.findMany({
    where: { size: null },
    select: { id: true, name: true },
    orderBy: { id: 'asc' }
  });

  console.log(`[Backfill] ${attachments.length} attachment(s) without a size${dryRun ? ' (dry run)' : ''}`);

  const failed: number[] = [];
  let backfilled = 0;

  for (const { id, name } of attachments) {
    try {
      const size = await fetchSize(id);

      if (dryRun) {
        console.log(`[Backfill] #${id} "${name}" — ${size} bytes`);
        continue;
      }

      await prisma.sourceAttachment.update({
        where: { id },
        data: { size }
      });

      backfilled++;
      console.log(`[Backfill] #${id} "${name}" — ${size} bytes`);
    } catch (err) {
      failed.push(id);
      console.error(`[Backfill] #${id} "${name}" failed`, err);
    }
  }

  console.log(`[Backfill] Done — backfilled: ${backfilled}, failed: ${failed.length}${failed.length ? ` (ids: ${failed.join(', ')})` : ''}`);

  if (failed.length) {
    process.exitCode = 1;
  }
}

main()
  .catch(err => {
    console.error('[Backfill] Fatal error', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
