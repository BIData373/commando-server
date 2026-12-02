import { PrismaPg } from '@prisma/adapter-pg'
import repl from 'node:repl'
import { databaseUrl } from '../src/common/consts/env'
import { Prisma, PrismaClient } from '../src/types/prisma/client'

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl })
  })
  await prisma.$connect()

  const server = repl.start({ prompt: 'prisma> ', useGlobal: true })
  server.context.prisma = prisma
  server.context.Prisma = Prisma
  for (const key of Object.keys(prisma)) {
    if (!key.startsWith('_') && !key.startsWith('$')) {
      server.context[key] = (prisma as any)[key]
    }
  }

  server.on('exit', async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

main()
