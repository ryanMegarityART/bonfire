// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { OverlayRegion } from "./overlay-region";
import { Sheet, SheetContent } from "./sheet";

const page = (
  <OverlayRegion data-testid="region">
    <Sheet open>
      <SheetContent title="Add a song">Paste a link</SheetContent>
    </Sheet>
  </OverlayRegion>
);

/** In its region and nowhere else: the region is what keeps it off the player. */
async function expectSheetInRegion() {
  const region = within(screen.getByTestId("region"));
  expect(
    await region.findByRole("dialog", { name: "Add a song" }),
  ).toHaveTextContent("Paste a link");
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
}

it("shows a sheet that is open from the first paint, inside its region", async () => {
  render(page);
  await expectSheetInRegion();
});

it("shows it also when the page came from the server", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(page);
  const root = await act(async () => hydrateRoot(container, page));
  await expectSheetInRegion();
  act(() => root.unmount());
  container.remove();
});
