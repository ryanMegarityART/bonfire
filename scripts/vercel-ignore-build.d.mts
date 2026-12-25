/** Types for vercel-ignore-build.mjs (the script itself stays plain JS so projects can vendor it). */
type Env = Record<string, string | undefined>;
type FetchLike = (
  url: string,
  init?: object,
) => Promise<{
  ok: boolean;
  status?: number;
  json(): Promise<{ name: string }[]>;
}>;
export const PREVIEW_LABEL: string;
export const PREVIEW_MARKER: string;
export function decide(input: { env: Env; labels: string[] | null }): {
  build: boolean;
  reason: string;
};
export function readLabels(
  env: Env,
  fetchImpl?: FetchLike,
): Promise<{ labels: string[] | null; why: string }>;
export function run(
  env: Env,
  fetchImpl?: FetchLike,
  log?: (line: string) => void,
): Promise<0 | 1>;
export function isEntryPoint(
  moduleUrl: string,
  argv1: string | undefined,
): boolean;
