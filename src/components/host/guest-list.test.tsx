// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { GuestSummary } from "@/core";
import { GuestList } from "./guest-list";

const guest = (name: string, hasSong: boolean): GuestSummary => ({
  id: name,
  name,
  waiting: 0,
  hasSong,
});

function show(guests: GuestSummary[]) {
  const onRemove = vi.fn(async () => null);
  const onRemoveWithoutSongs = vi.fn(async () => null);
  render(
    <GuestList
      guests={guests}
      folded={false}
      onRemove={onRemove}
      onRemoveWithoutSongs={onRemoveWithoutSongs}
    />,
  );
  return { onRemove, onRemoveWithoutSongs };
}

const together = () =>
  screen.queryByRole("button", { name: /guests with no songs/ });

it("removes the guests without songs together, after asking", async () => {
  const { onRemoveWithoutSongs } = show([
    guest("Ada", true),
    guest("Ben", false),
    guest("Cleo", false),
  ]);
  expect(together()).toHaveTextContent("Remove 2 guests with no songs");
  fireEvent.click(together()!);
  expect(onRemoveWithoutSongs).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(onRemoveWithoutSongs).toHaveBeenCalledOnce());
});

it("offers that only when there are several of them", () => {
  show([guest("Ada", true), guest("Ben", false)]);
  expect(together()).toBeNull();
});

it("says how long a removed guest has to wait", () => {
  show([guest("Ada", true)]);
  fireEvent.click(
    screen.getByRole("button", { name: "Remove Ada from the party" }),
  );
  expect(
    screen.getByText(/On the same phone, they can join again after 10 minutes/),
  ).toBeInTheDocument();
});
