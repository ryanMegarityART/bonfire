// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  lastName,
  lastPartyText,
  parseLastParty,
  rememberName,
  rememberParty,
} from "./last-party";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it("remembers the name last joined with, and has none at first", () => {
  expect(lastName()).toBe("");
  rememberName("Sam");
  rememberName("Alex");
  expect(lastName()).toBe("Alex");
});

it("keeps the name when the party is forgotten", () => {
  rememberName("Sam");
  rememberParty({ code: "ABCDEF", isHost: false });
  expect(parseLastParty(lastPartyText())).toEqual({
    code: "ABCDEF",
    isHost: false,
  });
  rememberParty(null);
  expect(lastPartyText()).toBeNull();
  expect(lastName()).toBe("Sam");
});

it("carries on without a name when the browser refuses storage", () => {
  const refuse = () => {
    throw new DOMException("denied", "SecurityError");
  };
  const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
  const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
  expect(() => rememberName("Sam")).not.toThrow();
  expect(lastName()).toBe("");
  expect(set).toHaveBeenCalled();
  expect(get).toHaveBeenCalled();
});
