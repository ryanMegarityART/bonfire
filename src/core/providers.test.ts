import { expect, it } from "vitest";
import { ProviderRegistry, type MusicProvider } from "./providers";

const provider = (id: string): MusicProvider => ({
  id,
  parseLink: (text) => (text.startsWith(`${id}:`) ? text.split(":")[1] : null),
  lookup: async () => ({ ok: false, reason: "not-found" }),
});

it("finds the provider that recognises a link", () => {
  const registry = new ProviderRegistry()
    .register(provider("one"))
    .register(provider("two"));
  expect(registry.resolve("two:42")).toMatchObject({
    provider: { id: "two" },
    trackId: "42",
  });
  expect(registry.resolve("three:42")).toBeNull();
});

it("refuses two providers with one id", () => {
  const registry = new ProviderRegistry().register(provider("one"));
  expect(() => registry.register(provider("one"))).toThrow(/already/);
});
