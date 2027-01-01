// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { JoinForm } from "./join-form";

beforeEach(() => localStorage.clear());

it("fills in the name last joined with, which can be changed", async () => {
  const join = vi.fn(async () => null);
  const first = render(<JoinForm code="KTBMRW" join={join} />);
  fireEvent.change(screen.getByLabelText(/Your name/), {
    target: { value: "Ada " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Join the party" }));
  await waitFor(() => expect(localStorage.getItem("bonfire:name")).toBe("Ada"));
  first.unmount();

  render(<JoinForm code="KTBMRW" join={join} />);
  const box = screen.getByLabelText(/Your name/);
  expect(box).toHaveValue("Ada");
  fireEvent.change(box, { target: { value: "" } });
  expect(box).toHaveValue("");
});
