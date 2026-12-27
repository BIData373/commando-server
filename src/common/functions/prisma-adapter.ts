import { PrismaPg } from '@prisma/adapter-pg';
import { readFileSync } from 'node:fs';
import {
  dbSSLCertName,
  dbSSLKeyName,
  postgresDatabase,
  postgresHost,
  postgresPassword,
  postgresPort,
  postgresPrismaUrl,
  postgresUser,
  useSSL
} from '../consts/env';
import { saveDatabaseCertificates } from './ssl';

export function createPrismaAdapter() {
  if (useSSL) {
    saveDatabaseCertificates();
  }

  return new PrismaPg(postgresPrismaUrl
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
    });
}
