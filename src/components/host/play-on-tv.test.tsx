// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://bonfire.example/host/KTBMRW" }
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PlayOnTv } from "./play-on-tv";

it("shows the TV page's address and copies the whole of it, https included", async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(<PlayOnTv code="KTBMRW" link={async () => null} />);
  expect(screen.getByText("bonfire.example/tv")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Copy TV link" }));
  await screen.findByRole("button", { name: "Copied" });
  expect(writeText).toHaveBeenCalledWith("https://bonfire.example/tv");
});
