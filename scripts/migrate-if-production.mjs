// Vendored from Shorehold: @ryanmegarityart/deploy-tools (migrate-if-production) is not published to GitHub
// Packages yet. Switch "vercel-build" to "migrate-if-production && next build" once it is.
// Vercel build step: applies Drizzle migrations only for production deployments
// (VERCEL_ENV=production), over the direct (unpooled) DIRECT_URL connection.
// A failed migration exits non-zero, which fails the build so the old deployment keeps serving.
// Preview builds and local builds never migrate.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Decides what to do from the environment; skips with no database at all, throws when only one of the two URLs is set. */
export function planMigration(env) {
  if (env.VERCEL_ENV !== "production") {
    return {
      run: false,
      reason: `skipping: VERCEL_ENV is "${env.VERCEL_ENV ?? ""}", not "production"`,
    };
  }
  // POSTGRES_* are the names the Vercel Supabase integration sets.
  const directUrl = env.DIRECT_URL || env.POSTGRES_URL_NON_POOLING;
  const databaseUrl = env.DATABASE_URL || env.POSTGRES_URL;
  if (!directUrl && !databaseUrl) {
    return {
      run: false,
      reason:
        "no database configured; skipping migrations; rooms are unavailable",
    };
  }
  if (!directUrl) {
    throw new Error(
      "DIRECT_URL is not set for the Production environment; add the direct (unpooled) Postgres connection string (or POSTGRES_URL_NON_POOLING) in the Vercel project env vars so migrations can run",
    );
  }
  if (!databaseUrl) {
    throw new Error(
      "DIRECT_URL is set but DATABASE_URL is not; set DATABASE_URL (or POSTGRES_URL) to the app's connection string, or remove DIRECT_URL to deploy without a database",
    );
  }
  return { run: true, url: directUrl };
}

/**
 * Explains why migrations cannot go ahead, from the one row `describeMetaSchema`
 * reads (or none when the schema is missing); null when it is fine. The schema
 * is pre-created and owned by the app's role by "factory db provision <app>".
 */
export function metaSchemaProblem(row) {
  if (!row) {
    return 'schema "bonfire_meta" does not exist; run "factory db provision bonfire" (it creates the schemas bonfire and bonfire_meta owned by bonfire_app), then redeploy';
  }
  if (row.owner !== row.me) {
    return `schema "bonfire_meta" is owned by "${row.owner}" but this connection is "${row.me}"; DIRECT_URL must connect as bonfire_app, which owns it (re-run "factory db provision bonfire" to repair ownership)`;
  }
  return null;
}

/** Reads the owner of bonfire_meta and the connecting role. */
async function describeMetaSchema(client) {
  const [row] = await client`
    select pg_get_userbyid(n.nspowner) as owner, current_user as me
    from pg_namespace n where n.nspname = 'bonfire_meta'`;
  return row;
}

async function main() {
  const plan = planMigration(process.env);
  if (!plan.run) {
    console.log(`migrate-if-production: ${plan.reason}`);
    return;
  }
  const client = postgres(plan.url, { max: 1 });
  try {
    const problem = metaSchemaProblem(await describeMetaSchema(client));
    if (problem) throw new Error(problem);
    await migrate(drizzle(client), {
      migrationsFolder: "./drizzle",
      migrationsSchema: "bonfire_meta",
    });
    console.log("migrate-if-production: migrations applied");
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`migrate-if-production failed: ${error.message}`);
    process.exit(1);
  });
}
