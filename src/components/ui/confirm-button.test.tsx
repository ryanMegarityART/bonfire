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
