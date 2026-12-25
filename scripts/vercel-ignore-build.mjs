// factory-vercel-ignore v2: copy to scripts/vercel-ignore-build.mjs and set in vercel.json:
//   { "ignoreCommand": "node scripts/vercel-ignore-build.mjs" }
// Vercel "Ignored Build Step": exit 0 = skip the build, exit 1 = build.
//
// Policy (keeps agent pushes inside the free build limits; QA and owner previews run locally via
// `factory preview`): production always builds; preview builds of agent branches (task/*, claude/*,
// agent/*) are skipped unless a `preview` label is on the PR (`factory work preview-vercel <p> <n>`
// adds it). The QA screenshots branch is never built. This is the fallback behind
// `git.deploymentEnabled` in vercel.json, which stops those deployments being created at all
// (Vercel Hobby caps deployments per day, and skipped builds still count). Needs GITHUB_TOKEN (read access to the repo) in Vercel's Preview env vars to read the
// label; without a token the head commit message must contain "[preview]". Any other branch builds.
// Dependency-free on purpose: it runs before `npm install`.

import { pathToFileURL } from "node:url";

const AGENT_BRANCH = /^(task|claude|agent)\//;
/**
 * Side branch holding QA screenshot images (packages/qa's SCREENSHOT_BRANCH). Duplicated here
 * because this file is vendored and dependency-free; a project-health test keeps the two equal.
 */
export const SCREENSHOT_BRANCH = "factory-screenshots";
export const PREVIEW_LABEL = "preview";
export const PREVIEW_MARKER = "[preview]";

/**
 * Pure decision. `labels` is the PR's label names, or null when they could not be read (no token,
 * no PR yet, API error), in which case only the commit marker can request a build.
 * Fail-safe: only an explicit preview deployment of an agent branch is ever skipped; anything
 * unexpected (unknown VERCEL_ENV, missing branch) builds, so production can never be skipped.
 * @returns whether Vercel should build, and why (for the build log).
 */
export function decide({ env, labels }) {
  if (env.VERCEL_ENV !== "preview")
    return {
      build: true,
      reason: `VERCEL_ENV is "${env.VERCEL_ENV ?? ""}", not preview`,
    };
  const branch = env.VERCEL_GIT_COMMIT_REF ?? "";
  if (branch === SCREENSHOT_BRANCH)
    return {
      build: false,
      reason: `"${SCREENSHOT_BRANCH}" holds QA screenshots and is never previewed`,
    };
  if (!AGENT_BRANCH.test(branch))
    return { build: true, reason: `branch "${branch}" is not an agent branch` };
  if (labels?.includes(PREVIEW_LABEL))
    return { build: true, reason: `PR has the "${PREVIEW_LABEL}" label` };
  if (
    labels === null &&
    (env.VERCEL_GIT_COMMIT_MESSAGE ?? "").includes(PREVIEW_MARKER)
  ) {
    return {
      build: true,
      reason: `commit message contains ${PREVIEW_MARKER} (PR labels unavailable)`,
    };
  }
  return {
    build: false,
    reason: `agent branch "${branch}" has no preview request; add the "${PREVIEW_LABEL}" label to its PR (factory work preview-vercel)`,
  };
}

/**
 * Label names on the PR. `labels` is null when they cannot be read, with `why` saying so for the
 * build log (no token, no PR id, HTTP status, network error). `fetchImpl` is injectable for tests.
 */
export async function readLabels(env, fetchImpl = fetch) {
  const { GITHUB_TOKEN: token, VERCEL_GIT_PULL_REQUEST_ID: pr } = env;
  if (!token)
    return {
      labels: null,
      why: "no GITHUB_TOKEN in the Vercel env (add it to Preview to read PR labels)",
    };
  if (!pr)
    return {
      labels: null,
      why: "no pull request id (no PR open for this branch yet)",
    };
  try {
    const res = await fetchImpl(
      `https://api.github.com/repos/${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}/issues/${pr}/labels`,
      {
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
        },
      },
    );
    if (!res.ok)
      return {
        labels: null,
        why: `GitHub API answered HTTP ${res.status} reading PR #${pr} labels`,
      };
    return { labels: (await res.json()).map((l) => l.name), why: "" };
  } catch (error) {
    return {
      labels: null,
      why: `GitHub API request failed: ${error instanceof Error ? error.message : error}`,
    };
  }
}

/**
 * Run the policy and return Vercel's exit code: 0 = skip, 1 = build. Any error at all returns 1,
 * because a wrongly skipped production build is far worse than a wasted preview build.
 */
export async function run(env, fetchImpl = fetch, log = console.log) {
  try {
    const { labels, why } = await readLabels(env, fetchImpl);
    if (labels === null)
      log(`vercel-ignore-build: could not read PR labels: ${why}`);
    const { build, reason } = decide({ env, labels });
    log(`vercel-ignore-build: ${build ? "building" : "skipping"}: ${reason}`);
    return build ? 1 : 0;
  } catch (error) {
    log(
      `vercel-ignore-build: unexpected error, building to be safe: ${error instanceof Error ? error.message : error}`,
    );
    return 1;
  }
}

/** True when this file is the process entry point; compares URLs so paths with spaces still match. */
export function isEntryPoint(moduleUrl, argv1) {
  return Boolean(argv1) && moduleUrl === pathToFileURL(argv1).href;
}

if (isEntryPoint(import.meta.url, process.argv[1])) {
  process.exit(await run(process.env));
}
