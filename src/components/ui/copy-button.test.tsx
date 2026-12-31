// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CopyButton } from "./copy-button";

const clipboard = (writeText: () => Promise<void>) =>
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });

afterEach(cleanup);

it("copies the text and says so", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  clipboard(writeText);
  render(<CopyButton text="https://bonfire.example/tv" label="Copy TV link" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy TV link" }));
  await screen.findByRole("button", { name: "Copied" });
  expect(writeText).toHaveBeenCalledWith("https://bonfire.example/tv");
});

it("says what to do when the browser refuses", async () => {
  clipboard(() => Promise.reject(new Error("denied")));
  render(<CopyButton text="https://bonfire.example/tv" label="Copy TV link" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy TV link" }));
  await screen.findByText(/press and hold/i);
});
