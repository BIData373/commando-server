import repl from 'node:repl'
import { createPrismaAdapter } from '../src/common/functions/prisma-adapter'
import { Prisma, PrismaClient } from '../src/types/prisma/client'

async function main() {
  const prisma = new PrismaClient({
    adapter: createPrismaAdapter()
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
