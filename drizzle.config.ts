import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // Migrations need the direct (unpooled) connection when one is configured.
  dbCredentials: {
    url:
      process.env.DIRECT_URL ??
      process.env.POSTGRES_URL_NON_POOLING ??
      process.env.DATABASE_URL ??
      process.env.POSTGRES_URL ??
      "",
  },
  schemaFilter: ["bonfire"],
  // The shared database keeps migration history in the app's own schema; "drizzle" is forbidden there.
  migrations: { schema: "bonfire_meta" },
});
