import { describe, expect, it } from "vitest";
import { metaSchemaProblem, planMigration } from "./migrate-if-production.mjs";

describe("planMigration", () => {
  it("skips outside production, even when DIRECT_URL is set", () => {
    expect(planMigration({ VERCEL_ENV: "preview", DIRECT_URL: "x" }).run).toBe(
      false,
    );
    expect(planMigration({}).run).toBe(false);
  });

  it("runs over DIRECT_URL in production", () => {
    expect(
      planMigration({
        VERCEL_ENV: "production",
        DIRECT_URL: "postgres://d",
        DATABASE_URL: "postgres://p",
      }),
    ).toEqual({
      run: true,
      url: "postgres://d",
    });
  });

  it("fails the build naming DIRECT_URL when production lacks it", () => {
    expect(() =>
      planMigration({ VERCEL_ENV: "production", DATABASE_URL: "pooled" }),
    ).toThrow(/DIRECT_URL/);
  });

  it("skips with a clear notice when no database is configured", () => {
    const plan = planMigration({ VERCEL_ENV: "production" });
    expect(plan.run).toBe(false);
    expect(plan.reason).toMatch(/no database configured; skipping migrations/);
    expect(plan.reason).toMatch(/rooms are unavailable/);
  });

  it("fails when only DIRECT_URL is set", () => {
    expect(() =>
      planMigration({ VERCEL_ENV: "production", DIRECT_URL: "d" }),
    ).toThrow(/DATABASE_URL/);
  });

  it("accepts the Supabase integration's names", () => {
    expect(
      planMigration({
        VERCEL_ENV: "production",
        POSTGRES_URL: "p",
        POSTGRES_URL_NON_POOLING: "direct",
      }),
    ).toEqual({ run: true, url: "direct" });
  });
});

describe("metaSchemaProblem", () => {
  it("accepts a schema owned by the connecting role", () => {
    expect(
      metaSchemaProblem({
        owner: "bonfire_app",
        me: "bonfire_app",
      }),
    ).toBeNull();
  });
  it("tells you to provision when the schema is missing", () => {
    expect(metaSchemaProblem(undefined)).toMatch(
      /bonfire_meta.*does not exist.*factory db provision bonfire/,
    );
  });
  it("names both roles when the owner differs", () => {
    expect(metaSchemaProblem({ owner: "postgres", me: "bonfire_app" })).toMatch(
      /owned by "postgres".*"bonfire_app"/,
    );
  });
});
