// Create a staff account from the command line. Needed for the first superadmin;
// everyone else will be invited from the admin panel (Stage 4 E3).
//   npm run staff:create -- --email boss@example.uz --name "Ali Valiyev" --role superadmin
// Roles: superadmin; content_manager or analyst (kind "staff" with that built-in
// role, admin panel); tenant (cabinet).
// Prints a random one-time password once; it is not stored anywhere in plain text.
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client.js";

const ROLES = ["superadmin", "content_manager", "analyst", "tenant"] as const;
type CliRole = (typeof ROLES)[number];

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    role: { type: "string", default: "superadmin" },
  },
});

const email = values.email?.trim().toLowerCase();
const role = values.role as CliRole;
if (!email || !values.name || !ROLES.includes(role)) {
  console.error(`Usage: npm run staff:create -- --email <email> --name "<name>" --role <${ROLES.join("|")}>`);
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

try {
  if (await prisma.user.findUnique({ where: { email } })) {
    console.error(`A user with ${email} already exists.`);
    process.exit(1);
  }
  const password = randomBytes(12).toString("base64url"); // 16 chars
  const id = randomUUID();
  // content_manager and analyst are built-in roles of kind "staff" (migration 20261215120000_roles).
  const builtIn = role === "content_manager" || role === "analyst";
  const roleRow = builtIn ? await prisma.role.findUnique({ where: { systemKey: role }, select: { id: true } }) : null;
  if (builtIn && !roleRow) {
    console.error(`Built-in role ${role} is missing: run npm run db:deploy first.`);
    process.exit(1);
  }
  const kind = builtIn ? "staff" : role;
  await prisma.$transaction([
    prisma.user.create({ data: { id, email, name: values.name, role: kind, roleId: roleRow?.id ?? null, emailVerified: true } }),
    prisma.account.create({
      data: { id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: await hashPassword(password) },
    }),
  ]);
  console.log(`Created ${role} ${email}`);
  console.log(`One-time password (shown once): ${password}`);
} finally {
  await prisma.$disconnect();
}
