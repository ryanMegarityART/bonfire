import { expect, test, type Browser, type Page } from "@playwright/test";
import { endSong, failSong, fakeYouTubeIn, playing } from "./fake-youtube";

/** The laptop or TV that plays the music. */
const BIG_SCREEN = {
  viewport: { width: 1280, height: 800 },
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
};

// Valid YouTube ids; the server's fake lookup titles each one "Song <id>".
const [ONE, TWO, THREE] = ["songone_001", "songtwo_002", "songthr_003"];

async function newPage(browser: Browser, options = {}): Promise<Page> {
  const context = await browser.newContext(options);
  await fakeYouTubeIn(context);
  return context.newPage();
}

async function startParty(browser: Browser) {
  const host = await newPage(browser, BIG_SCREEN);
  await host.goto("/");
  await host.getByRole("button", { name: "Start a party" }).click();
  await host.waitForURL(/\/host\/[A-Z]{6}$/);
  return { host, code: host.url().split("/").at(-1)! };
}

async function joinParty(browser: Browser, code: string, name: string) {
  const guest = await newPage(browser);
  await guest.goto(`/room/${code}`);
  await guest.getByLabel("Your name (optional)").fill(name);
  await guest.getByRole("button", { name: "Join the party" }).click();
  await expect(guest.getByRole("heading", { name: "Up next" })).toBeVisible();
  return guest;
}

async function addSong(page: Page, link: string) {
  await page.getByLabel(/paste its YouTube link/).fill(link);
  await page.getByRole("button", { name: "Add song" }).click();
  await expect(page.getByText("Added to the queue.")).toBeVisible();
}

/** Waits until the page's queue shows exactly these songs, in this order. */
async function expectQueue(page: Page, ids: string[]) {
  const rows = page
    .getByRole("region", { name: "Up next" })
    .getByRole("listitem");
  await expect(rows).toHaveCount(ids.length);
  for (const [i, id] of ids.entries())
    await expect(rows.nth(i)).toContainText(`Song ${id}`);
}

const vote = (page: Page, id: string, way: "up" | "down") =>
  page.getByRole("button", { name: `Vote Song ${id} ${way}` }).click();

const expectPlaying = (page: Page, id: string | null) =>
  expect.poll(async () => (await playing(page)).id).toBe(id);

test("a host and two guests add songs, vote, and hear them in order", async ({
  browser,
}) => {
  const { host, code } = await startParty(browser);
  await expect(
    host.getByRole("img", { name: `QR code to join party ${code}` }),
  ).toBeVisible();
  const ada = await joinParty(browser, code, "Ada");
  const ben = await joinParty(browser, code, "");

  await addSong(ada, `https://www.youtube.com/watch?v=${ONE}`);
  await addSong(ada, `https://youtu.be/${TWO}?si=share`);
  await addSong(ben, `https://music.youtube.com/watch?v=${THREE}`);
  for (const page of [host, ada, ben])
    await expectQueue(page, [ONE, TWO, THREE]);

  // The same song twice, and a link that is no song.
  await ben.getByLabel(/paste its YouTube link/).fill(`youtu.be/${ONE}`);
  await ben.getByRole("button", { name: "Add song" }).click();
  await expect(ben.getByText(/already in the queue/)).toBeVisible();

  await vote(ada, THREE, "up");
  await vote(ben, THREE, "up");
  await vote(ben, ONE, "down");
  for (const page of [host, ada, ben])
    await expectQueue(page, [THREE, TWO, ONE]);

  // Ben changes his mind about the first song.
  await vote(ben, ONE, "up");
  await expectQueue(host, [THREE, ONE, TWO]);

  await host.getByRole("button", { name: "Start the music" }).click();
  await expectPlaying(host, THREE);
  await expectQueue(ada, [ONE, TWO]);
  await expect(ada.getByRole("region", { name: "Now playing" })).toContainText(
    `Song ${THREE}`,
  );

  await endSong(host);
  await expectPlaying(host, ONE);
  await endSong(host);
  await expectPlaying(host, TWO);
  await expectQueue(ben, []);
  await endSong(host);
  await expect(
    host.getByRole("heading", { name: "The queue is empty" }),
  ).toBeVisible();

  // A song that has played may come back, and starts by itself.
  await addSong(ben, `https://www.youtube.com/shorts/${ONE}`);
  await expectPlaying(host, ONE);
});

test("the host screen recovers, plays in one tab only, and passes over broken songs", async ({
  browser,
}) => {
  const { host, code } = await startParty(browser);
  const ada = await joinParty(browser, code, "Ada");
  for (const id of [ONE, TWO, THREE])
    await addSong(ada, `https://youtu.be/${id}`);
  await host.getByRole("button", { name: "Start the music" }).click();
  await expectPlaying(host, ONE);

  // A reload carries on with the same song, from where it was.
  await host.waitForTimeout(3_500);
  await host.reload();
  await expectPlaying(host, ONE);
  // The server counts on from the last report (42), so a slow reload rightly starts a few seconds later.
  const { start } = await playing(host);
  expect(start).toBeGreaterThanOrEqual(42);
  expect(start).toBeLessThan(60);
  await expectQueue(host, [TWO, THREE]);

  // A second tab stays quiet until it is asked to play; then the first one goes quiet.
  const secondTab = await host.context().newPage();
  await secondTab.goto(`/host/${code}`);
  const elsewhere = (page: Page) =>
    page.getByRole("heading", { name: "Playing in another tab" });
  await expect(elsewhere(secondTab)).toBeVisible();
  await expect(secondTab.getByTestId("player")).toHaveCount(0);
  await expect(
    secondTab.getByRole("button", { name: /Pause|Skip/ }),
  ).toHaveCount(0);
  expect((await playing(secondTab)).id).toBeNull();
  await secondTab.getByRole("button", { name: "Play it here" }).click();
  await expectPlaying(secondTab, ONE);
  await expect(elsewhere(host)).toBeVisible();
  await expect(host.getByTestId("player")).toHaveCount(0);

  // The party moves on by one song, and closing the playing tab brings the music back. (An end that
  // comes before the song is heard playing is taken for the song before's, so wait for it to play.)
  await expect.poll(async () => (await playing(secondTab)).state).toBe(1);
  await endSong(secondTab);
  await expectPlaying(secondTab, TWO);
  await secondTab.close();
  await expect(elsewhere(host)).toHaveCount(0);
  await expectPlaying(host, TWO);
  await expectQueue(host, [THREE]);

  // Pausing shows on the phones.
  await host.getByRole("button", { name: "Pause" }).click();
  await expect(ada.getByRole("heading", { name: "Paused" })).toBeVisible();
  await expect.poll(async () => (await playing(host)).state).toBe(2);
  await host.getByRole("button", { name: "Resume" }).click();
  await expect.poll(async () => (await playing(host)).state).toBe(1);

  // YouTube refuses to embed this one: say so, and move on.
  await failSong(host, 150);
  await expect(
    host.getByText(/can.t be played here\. Moving on/),
  ).toBeVisible();
  await expectPlaying(host, THREE);
  await expect(
    ada.getByText(/can.t be played here, so we moved on/),
  ).toBeVisible();
});

test("only the host's browser gets the host screen", async ({ browser }) => {
  const { host, code } = await startParty(browser);
  const guest = await joinParty(browser, code, "Ada");
  await addSong(guest, `https://youtu.be/${ONE}`);
  await expect(guest.getByRole("button", { name: /Remove|Skip/ })).toHaveCount(
    0,
  );
  await guest.goto(`/host/${code}`);
  await expect(
    guest.getByRole("heading", { name: "This is the host's screen" }),
  ).toBeVisible();

  await expectQueue(host, [ONE]);
  await host.getByRole("button", { name: `Remove Song ${ONE}` }).click();
  await host
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click();
  await expectQueue(host, []);

  await guest.goto("/room/ZZZZZZ");
  await expect(
    guest.getByRole("heading", { name: "No party here" }),
  ).toBeVisible();
});

test("the host removes a guest and ends the party", async ({ browser }) => {
  const { host, code } = await startParty(browser);
  const ada = await joinParty(browser, code, "Ada");
  const ben = await joinParty(browser, code, "Ben");
  await addSong(ada, `https://youtu.be/${ONE}`);
  await addSong(ben, `https://youtu.be/${TWO}`);
  await expectQueue(host, [ONE, TWO]);

  const confirm = (name: string) =>
    host.getByRole("alertdialog").getByRole("button", { name }).click();
  await host.getByText("Guests (2)").click();
  await host.getByRole("button", { name: "Remove Ada from the party" }).click();
  await confirm("Remove");
  await expect(host.getByText("Guests (1)")).toBeVisible();
  await expectQueue(host, [TWO]);
  await expect(ada.getByText(/no longer in this party/)).toBeVisible();
  // That phone has to wait; a fresh one may join with the code.
  await ada.getByRole("button", { name: "Join the party" }).click();
  await expect(ada.getByText(/The host took you out/)).toBeVisible();
  await joinParty(browser, code, "Cleo");
  await expect(host.getByText("Guests (2)")).toBeVisible();

  await host.getByRole("button", { name: "End party" }).click();
  await confirm("Cancel");
  await expect(host.getByRole("alertdialog")).toHaveCount(0);
  await expectQueue(host, [TWO]);
  await host.getByRole("button", { name: "End party" }).click();
  await confirm("End party");
  for (const page of [host, ada, ben])
    await expect(
      page.getByRole("heading", { name: "The party is over" }),
    ).toBeVisible();
});

test("a passing fault never ends the party on screen", async ({ browser }) => {
  const { host, code } = await startParty(browser);
  const ada = await joinParty(browser, code, "Ada");
  await addSong(ada, `https://youtu.be/${ONE}`);
  await expectQueue(host, [ONE]);
  const poll = (url: URL) => url.pathname === `/api/rooms/${code}`;
  const over = (page: Page) =>
    page.getByRole("heading", { name: "The party is over" });

  // No network, a server error, a refusal, and someone else's 404 page.
  for (const status of [0, 500, 403, 404]) {
    for (const page of [host, ada]) {
      await page.route(poll, (route) =>
        status
          ? route.fulfill({ status, body: "<p>not the party API</p>" })
          : route.abort(),
      );
      await expect(page.getByText("Connection lost.")).toBeVisible();
      await expect(over(page)).toHaveCount(0);
      expect(
        await page.evaluate(() => localStorage.getItem("bonfire:last-party")),
      ).toContain(code);
      await page.unroute(poll);
      await expect(page.getByText("Connection lost.")).toHaveCount(0);
    }
  }
  await expectQueue(host, [ONE]);
});
