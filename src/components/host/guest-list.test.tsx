// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { GuestSummary } from "@/core";
import { GuestList } from "./guest-list";

const guest = (name: string, withoutVotes: boolean): GuestSummary => ({
  id: name,
  name,
  waiting: 0,
  withoutVotes,
});

function show(guests: GuestSummary[]) {
  const onRemove = vi.fn(async () => null);
  const onRemoveWithoutVotes = vi.fn(async () => null);
  render(
    <GuestList
      guests={guests}
      folded={false}
      onRemove={onRemove}
      onRemoveWithoutVotes={onRemoveWithoutVotes}
    />,
  );
  return { onRemove, onRemoveWithoutVotes };
}

const together = () =>
  screen.queryByRole("button", { name: /guests nobody voted for/ });

it("removes the guests nobody voted for together, after asking", async () => {
  const { onRemoveWithoutVotes } = show([
    guest("Ada", false),
    guest("Ben", true),
    guest("Cleo", true),
  ]);
  expect(together()).toHaveTextContent("Remove 2 guests nobody voted for");
  fireEvent.click(together()!);
  expect(onRemoveWithoutVotes).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(onRemoveWithoutVotes).toHaveBeenCalledOnce());
});

it("offers that only when there are several of them", () => {
  show([guest("Ada", false), guest("Ben", true)]);
  expect(together()).toBeNull();
});

it("says how long a removed guest has to wait", () => {
  show([guest("Ada", false)]);
  fireEvent.click(
    screen.getByRole("button", { name: "Remove Ada from the party" }),
  );
  expect(
    screen.getByText(/On the same phone, they can join again after 10 minutes/),
  ).toBeInTheDocument();
});
