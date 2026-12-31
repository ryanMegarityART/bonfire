// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ConfirmButton } from "./confirm-button";

it("stays open after a failure, says so, and works on the next try", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const onConfirm = vi
    .fn<() => Promise<string | null>>()
    .mockRejectedValueOnce(new Error("down"))
    .mockResolvedValueOnce("Can't reach the party.")
    .mockResolvedValueOnce(null);
  render(
    <ConfirmButton
      title="End the party?"
      description="It is gone for good."
      confirmLabel="Yes, end it"
      onConfirm={onConfirm}
    >
      End party
    </ConfirmButton>,
  );
  fireEvent.click(screen.getByRole("button", { name: "End party" }));
  const confirm = () =>
    fireEvent.click(screen.getByRole("button", { name: "Yes, end it" }));
  confirm();
  expect(await screen.findByText(/didn't work/)).toBeInTheDocument();
  confirm();
  expect(await screen.findByText(/Can't reach/)).toBeInTheDocument();
  confirm();
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(onConfirm).toHaveBeenCalledTimes(3);
  vi.restoreAllMocks();
});

it("stays open while its work runs, whatever is pressed", async () => {
  let finish: (problem: string | null) => void = () => {};
  render(
    <ConfirmButton
      title="End the party?"
      description="It is gone for good."
      confirmLabel="Yes, end it"
      onConfirm={() => new Promise((resolve) => (finish = resolve))}
    >
      End party
    </ConfirmButton>,
  );
  fireEvent.click(screen.getByRole("button", { name: "End party" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, end it" }));
  expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  finish(null);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});
