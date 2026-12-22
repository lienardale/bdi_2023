// Prisma client for the maintenance scripts. Reads .env, but variables already
// set win over it: scripts/test-db.sh relies on that to stay on localhost.
require('dotenv').config({ quiet: true });

const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('@prisma/client');

const adapter = new PrismaPg({ connectionString: process.env.POSTGRES_URL });

module.exports = { prisma: new PrismaClient({ adapter }) };
