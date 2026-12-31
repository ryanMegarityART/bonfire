// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { testTrack } from "@/core/testing";
import { AddSong } from "./add-song";

it("offers only links when the server cannot search", async () => {
  const add = vi.fn(async () => "That isn't a YouTube link.");
  render(<AddSong add={add} search={null} />);
  expect(screen.queryByRole("search")).toBeNull();
  fireEvent.change(screen.getByLabelText(/paste its YouTube link/), {
    target: { value: "low tide" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add song" }));
  expect(await screen.findByText("That isn't a YouTube link.")).toBeVisible();
  expect(add).toHaveBeenCalledWith("low tide");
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

it("searches for words and adds a result by its link", async () => {
  const add = vi.fn(async () => null);
  const search = vi.fn(async () => [track]);
  const track = testTrack("abc");
  render(<AddSong add={add} search={search} />);
  const box = screen.getByLabelText(/Search for a song/);
  fireEvent.change(box, { target: { value: "abc" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  fireEvent.click(await screen.findByRole("button", { name: "Add Song abc" }));
  expect(await screen.findByText("Added to the queue.")).toBeVisible();
  expect(add).toHaveBeenCalledWith(`https://youtu.be/${track.id}`);
  expect(screen.queryByRole("list", { name: "Search results" })).toBeNull();
  expect(box).toHaveValue("");
});

it("adds a link pasted into the search box without searching", async () => {
  const add = vi.fn(async () => null);
  const search = vi.fn(async () => []);
  render(<AddSong add={add} search={search} />);
  fireEvent.change(screen.getByLabelText(/Search for a song/), {
    target: { value: "https://youtu.be/dQw4w9WgXcQ" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add song" }));
  expect(await screen.findByText("Added to the queue.")).toBeVisible();
  expect(search).not.toHaveBeenCalled();
});

it("says when a search finds nothing or fails, and lets the results be closed", async () => {
  const search = vi
    .fn<() => Promise<never[]>>()
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error("Search is resting."));
  render(<AddSong add={async () => null} search={search} />);
  fireEvent.change(screen.getByLabelText(/Search for a song/), {
    target: { value: "zzz" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(await screen.findByText("Nothing found")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Close results" }));
  expect(screen.queryByText("Nothing found")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(await screen.findByText("Search is resting.")).toBeVisible();
});
