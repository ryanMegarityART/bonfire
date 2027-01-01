import { expect, test, type Browser, type Page } from "@playwright/test";
import { fakeYouTubeIn, playing } from "./fake-youtube";

/** An iPhone's Safari with its bars showing: the least room most people have. */
const IPHONE = { width: 390, height: 664 };
const SMALL = { width: 375, height: 553 };
const ON_ITS_SIDE = { width: 844, height: 390 };

const [ONE, TWO, THREE] = ["songone_001", "songtwo_002", "songthr_003"];

let homes = 0;

/** A phone at an address of its own: the server limits how many parties one address may start. */
async function newPhone(browser: Browser, { newHost = false } = {}) {
  const context = await browser.newContext({
    viewport: IPHONE,
    extraHTTPHeaders: { "x-real-ip": `203.0.113.${++homes}` },
  });
  await fakeYouTubeIn(context);
  if (!newHost)
    await context.addInitScript(() =>
      localStorage.setItem("bonfire:how-it-works-offered", "1"),
    );
  return context.newPage();
}

async function startParty(browser: Browser, options = {}) {
  const host = await newPhone(browser, options);
  await host.goto("/");
  await host.getByRole("button", { name: "Start a party" }).click();
  await host.waitForURL(/\/host\/[A-Z]{6}$/);
  await expect(
    host.getByRole("button", { name: "Start the music" }),
  ).toBeVisible();
  return { host, code: host.url().split("/").at(-1)! };
}

async function join(browser: Browser, code: string, name: string) {
  const guest = await newPhone(browser);
  await guest.goto(`/room/${code}`);
  await guest.getByLabel("Your name (optional)").fill(name);
  await guest.getByRole("button", { name: "Join the party" }).click();
  await expect(guest.getByRole("heading", { name: "Up next" })).toBeVisible();
  return guest;
}

async function addSong(page: Page, id: string) {
  await page
    .getByLabel(/paste its YouTube link/)
    .fill(`https://youtu.be/${id}`);
  await page.getByRole("button", { name: "Add song" }).click();
  await expect(page.getByText("Added to the queue.")).toBeVisible();
}

/** A party playing ONE with TWO and THREE waiting. */
async function playingParty(browser: Browser) {
  const { host, code } = await startParty(browser);
  const ada = await join(browser, code, "Ada");
  for (const id of [ONE, TWO, THREE]) await addSong(ada, id);
  await expect(host.getByText(`Song ${THREE}`)).toBeVisible();
  await host.getByRole("button", { name: "Start the music" }).click();
  await expect.poll(async () => (await playing(host)).id).toBe(ONE);
  await expect(ada.getByRole("region", { name: "Now playing" })).toContainText(
    `Song ${ONE}`,
  );
  return { host, code, ada };
}

const pageSize = (page: Page) =>
  page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
  }));

/** The page is no larger than the screen, so nothing but a list can scroll. */
const expectFits = (page: Page, what: string) =>
  expect.poll(() => pageSize(page), `${what} fits the screen`).toEqual(IPHONE);

/** The player where it was, large enough, and the topmost thing at every point of it (YouTube's terms). */
async function expectPlayerClear(page: Page, box: object) {
  const player = page.getByTestId("player");
  expect(await player.boundingBox()).toEqual(box);
  const covered = await player.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const out: string[] = [];
    for (let x = 0.02; x < 1; x += 0.12)
      for (let y = 0.05; y < 1; y += 0.15) {
        const at = document.elementFromPoint(
          left + x * width,
          top + y * height,
        );
        if (!at || !element.contains(at)) out.push(at?.outerHTML ?? "nothing");
      }
    return out;
  });
  expect(covered).toEqual([]);
}

test("home, host and guest fit an iPhone's screen without scrolling the page", async ({
  browser,
}) => {
  const home = await newPhone(browser);
  await home.goto("/");
  await expect(home.getByRole("button", { name: "Join" })).toBeVisible();
  await expectFits(home, "home");

  // The first time, with the offer of the video.
  const fresh = await startParty(browser, { newHost: true });
  await expect(
    fresh.host.getByRole("button", { name: /See how it works/ }),
  ).toBeVisible();
  await expect(
    fresh.host.getByRole("img", { name: /QR code to join/ }),
  ).toBeInViewport({ ratio: 1 });
  await expectFits(fresh.host, "a new host");
  await fresh.host.getByRole("button", { name: "Start the music" }).click();
  await expect(fresh.host.getByTestId("player")).toBeVisible();
  await expectFits(fresh.host, "a host with nothing playing");

  // Home again, now with the way back to a party.
  await fresh.host.goto("/");
  await expect(
    fresh.host.getByRole("link", { name: /Back to party/ }),
  ).toBeVisible();
  await expectFits(fresh.host, "home with a party to go back to");

  const { host, code, ada } = await playingParty(browser);
  await expectFits(host, "a host playing");
  await expectFits(ada, "a guest");

  // A long queue scrolls inside its own area.
  const ben = await join(browser, code, "Ben");
  for (const n of [4, 5, 6, 7]) await addSong(ben, `songmor_00${n}`);
  for (const page of [host, ada]) {
    const last = page.getByText("Song songmor_007");
    await expect(last).toBeAttached();
    await expectFits(page, "a long queue");
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

for (const [name, viewport] of [
  ["an iPhone", IPHONE],
  ["a small phone", SMALL],
  ["a phone on its side", ON_ITS_SIDE],
] as const)
  test(`on ${name}, no sheet or question covers, moves or reloads the player`, async ({
    browser,
  }) => {
    const { host } = await playingParty(browser);
    await host.setViewportSize(viewport);
    const player = host.getByTestId("player");
    const box = (await player.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(200);
    expect(box.height).toBeGreaterThanOrEqual(200);
    await player.evaluate((element) => {
      element.firstElementChild!.setAttribute("data-same", "yes");
    });

    for (const [button, title] of [
      ["Add a song", "Add a song"],
      ["Invite", "Invite guests"],
      ["TV", "Play on a TV or laptop"],
      ["More", "Your party"],
    ]) {
      const opener = host.getByRole("button", { name: button, exact: true });
      await opener.click();
      const sheet = host.getByRole("dialog", { name: title });
      await expect(sheet).toBeVisible();
      await expectPlayerClear(host, box);
      // Focus stays in the sheet, Esc closes it, and the button gets the focus back.
      for (let i = 0; i < 12; i++) await host.keyboard.press("Tab");
      expect(
        await sheet.evaluate((e) => e.contains(document.activeElement)),
      ).toBe(true);
      await host.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(opener).toBeFocused();
    }

    // The video plays in the sheet, not over the whole page.
    await host.getByRole("button", { name: "More" }).click();
    await host.getByRole("button", { name: "How it works" }).click();
    await expect(host.locator("video")).toBeVisible();
    await expectPlayerClear(host, box);
    await host.getByRole("button", { name: "Close" }).click();

    await host.getByRole("button", { name: `Remove Song ${THREE}` }).click();
    await expect(host.getByRole("alertdialog")).toBeVisible();
    await expectPlayerClear(host, box);
    await host.getByRole("button", { name: "Cancel" }).click();
    await expect(host.getByRole("alertdialog")).toHaveCount(0);

    // The same embed all along, still playing.
    await expect(player.locator("[data-same=yes]")).toHaveCount(1);
    expect(await playing(host)).toMatchObject({ id: ONE, state: 1 });
  });

test("the TV sheet copies the TV page's whole address, to paste into a TV", async ({
  browser,
}) => {
  const { host } = await playingParty(browser);
  await host.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await host.getByRole("button", { name: "TV", exact: true }).click();
  const copy = host.getByRole("button", { name: "Copy TV link" });
  await expect(copy).toBeInViewport({ ratio: 1 });
  await copy.click();
  await expect(host.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(
    `${new URL(host.url()).origin}/tv`,
  );
  await expect(host.getByLabel("Code on the TV")).toBeInViewport({ ratio: 1 });
  await expectFits(host, "the TV sheet");
});

test("the camera view for a TV's code stays off the player and closes on Esc", async ({
  browser,
}) => {
  const { host } = await playingParty(browser);
  // A browser that can read QR codes, looking at nothing.
  await host.evaluate(() => {
    Object.assign(window, {
      BarcodeDetector: class {
        static async getSupportedFormats(): Promise<string[]> {
          return ["qr_code"];
        }
        async detect(): Promise<object[]> {
          return [];
        }
      },
    });
    navigator.mediaDevices.getUserMedia = async () =>
      document.createElement("canvas").captureStream();
  });
  const box = (await host.getByTestId("player").boundingBox())!;
  await host.getByRole("button", { name: "TV", exact: true }).click();
  const scan = host.getByRole("button", { name: "Scan the TV’s code" });
  await scan.click();
  const camera = host.getByRole("dialog", { name: "Scan the TV's code" });
  await expect(camera).toBeVisible();
  await expectPlayerClear(host, box);
  await expect(camera.getByRole("button", { name: "Cancel" })).toBeInViewport({
    ratio: 1,
  });
  await host.keyboard.press("Escape");
  await expect(camera).toHaveCount(0);
  await expect(
    host.getByRole("dialog", { name: "Play on a TV or laptop" }),
  ).toBeVisible();
});

test("a host runs a whole party from the phone's bottom bar", async ({
  browser,
}) => {
  const { host, ada } = await playingParty(browser);

  await host.getByRole("button", { name: "Add a song" }).click();
  await expect(host.getByLabel(/paste its YouTube link/)).toBeFocused();
  await addSong(host, "songhos_004");
  await host.getByRole("button", { name: "Close" }).click();
  await ada.getByRole("button", { name: "Vote Song songhos_004 up" }).click();
  const rows = host
    .getByRole("region", { name: "Up next" })
    .getByRole("listitem");
  await expect(rows.first()).toContainText("Song songhos_004");
  await host.getByRole("button", { name: "Skip" }).click();
  await expect.poll(async () => (await playing(host)).id).toBe("songhos_004");

  // Removing takes the button that had the focus away: it goes to the heading.
  await host.getByRole("button", { name: `Remove Song ${TWO}` }).click();
  await host
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(rows).toHaveCount(1);
  await expect(host.getByRole("heading", { name: "Up next" })).toBeFocused();

  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("button", { name: "Remove Ada from the party" }).click();
  await host
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(
    host.getByRole("heading", { name: "No guests yet" }),
  ).toBeFocused();
  // Ada is told why, also after a reload, and has her name ready.
  await expect(ada.getByText(/no longer in this party/)).toBeVisible();
  await ada.reload();
  await expect(ada.getByText(/no longer in this party/)).toBeVisible();
  await expect(ada.getByLabel(/Your name/)).toHaveValue("Ada");

  await host.getByRole("button", { name: "End party" }).click();
  await host
    .getByRole("alertdialog")
    .getByRole("button", { name: "End party" })
    .click();
  await expect(
    host.getByRole("heading", { name: "The party is over" }),
  ).toBeVisible();
});
