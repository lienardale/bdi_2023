import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

declare global {
  var prisma: PrismaClient | undefined;
}

function createClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.POSTGRES_URL,
    // Per server instance. Without a timeout, a request would wait forever for
    // a database that does not answer.
    max: 5,
    connectionTimeoutMillis: 10_000,
  });
  return new PrismaClient({ adapter });
}

const client = globalThis.prisma || createClient();
if (process.env.NODE_ENV !== "production") globalThis.prisma = client;

export default client;
