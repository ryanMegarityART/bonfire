// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { testTrack } from "@/core/testing";
import { AddSong } from "./add-song";

it("hides search when the server has none", () => {
  render(<AddSong add={async () => null} search={null} />);
  expect(screen.queryByRole("search")).toBeNull();
});

it("adds a pasted link, says so, and keeps the text when it fails", async () => {
  const add = vi.fn(async (link: string) =>
    link.includes("bad") ? "That isn't a link." : null,
  );
  render(<AddSong add={add} search={null} />);
  const field = screen.getByLabelText(/paste its YouTube link/);
  const button = screen.getByRole("button", { name: "Add song" });

  fireEvent.click(button);
  expect(screen.getByRole("alert")).toHaveTextContent("Paste a YouTube link");
  expect(add).not.toHaveBeenCalled();

  fireEvent.change(field, { target: { value: "bad" } });
  fireEvent.click(button);
  expect(await screen.findByText("That isn't a link.")).toBeVisible();
  expect(field).toHaveValue("bad");

  fireEvent.change(field, { target: { value: "https://youtu.be/x" } });
  fireEvent.click(button);
  expect(await screen.findByText("Added to the queue.")).toBeVisible();
  expect(field).toHaveValue("");
});

it("adds a search result by its link", async () => {
  const add = vi.fn(async () => null);
  const track = testTrack("abc");
  render(<AddSong add={add} search={async () => [track]} />);
  fireEvent.change(screen.getByLabelText("Search for a song"), {
    target: { value: "abc" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  fireEvent.click(await screen.findByRole("button", { name: "Add Song abc" }));
  expect(await screen.findByText("Added to the queue.")).toBeVisible();
  expect(add).toHaveBeenCalledWith(`https://youtu.be/${track.id}`);
});
