import { expect, test, type Browser, type Page } from "@playwright/test";
import { endSong, fakeYouTubeIn, playing } from "./fake-youtube";

/** A TV's browser: big, no touch, a remote's arrows and OK arrive as keys. */
const TV = {
  viewport: { width: 1920, height: 1080 },
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
};

const [ONE, TWO, THREE, FOUR] = [
  "songone_001",
  "songtwo_002",
  "songthr_003",
  "songfou_004",
];

async function newPage(browser: Browser, options = {}): Promise<Page> {
  const context = await browser.newContext(options);
  await fakeYouTubeIn(context);
  return context.newPage();
}

async function joinParty(browser: Browser, code: string, name: string) {
  const guest = await newPage(browser);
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

/** Opens /tv on a new TV and reads the code it shows. */
async function openTv(browser: Browser, { blocksSound = false } = {}) {
  const tv = await newPage(browser, TV);
  if (blocksSound)
    await tv.addInitScript(() => {
      window.fakeAutoplayBlocked = true;
    });
  await tv.goto("/tv");
  await expect(tv.getByText("Waiting for the host’s phone…")).toBeVisible();
  const code = ((await tv.locator("#pair-code").textContent()) ?? "").replace(
    /\s/g,
    "",
  );
  expect(code).toMatch(/^\d{6}$/);
  await expect(
    tv.getByRole("img", { name: /QR code for the host to link/ }),
  ).toBeVisible();
  return { tv, code };
}

const expectPlaying = (page: Page, id: string | null) =>
  expect.poll(async () => (await playing(page)).id).toBe(id);

test("a phone host moves the music to a TV, uses the phone as the remote, and takes it back", async ({
  browser,
}) => {
  // The host starts the party on their phone (the default device here is a phone).
  const phone = await newPage(browser);
  await phone.goto("/");
  await phone.getByRole("button", { name: "Start a party" }).click();
  await phone.waitForURL(/\/host\/[A-Z]{6}$/);
  const party = phone.url().split("/").at(-1)!;
  const ada = await joinParty(browser, party, "Ada");
  const ben = await joinParty(browser, party, "Ben");
  await addSong(ada, ONE);
  await addSong(ben, TWO);
  await addSong(ada, THREE);
  await phone.getByRole("button", { name: "Start the music" }).click();
  await expectPlaying(phone, ONE);
  await expect(
    phone.getByText(/Plays only while this page is open/),
  ).toBeVisible();

  // A TV opens /tv and shows a code; the host types it and confirms, seeing the party's name.
  const { tv, code } = await openTv(browser, { blocksSound: true });
  await phone.getByRole("button", { name: "TV", exact: true }).click();
  await phone
    .getByLabel("Code on the TV")
    .fill(`${code.slice(0, 3)} ${code.slice(3)}`);
  await phone.getByRole("button", { name: "Play it there" }).click();
  const confirm = phone.getByRole("alertdialog");
  await expect(confirm).toContainText(`Play party ${party} on the TV?`);
  await confirm.getByRole("button", { name: "Play it there" }).click();

  // The phone becomes the remote; the TV carries on from where the phone was.
  await expect(
    phone.getByRole("heading", { name: "Playing on the TV" }),
  ).toBeVisible();
  await expect(phone.getByTestId("player")).toHaveCount(0);
  await expectPlaying(tv, ONE);
  expect((await playing(tv)).start).toBeGreaterThanOrEqual(42);
  await expect(tv.getByRole("heading", { name: `Song ${ONE}` })).toBeVisible();
  await expect(tv.locator("#join-code")).toHaveText(party);
  await expect(tv.getByRole("img", { name: /QR code to join/ })).toBeVisible();
  // Songs added by link have their artist, playing and waiting; pictures are refused here, so notes show.
  await expect(tv.locator("#now-by")).toHaveText("Test Artist, added by Ada");
  const waiting = tv.locator("#queue li");
  await expect(waiting).toHaveCount(2);
  await expect(waiting.first()).toContainText("Test Artist, added by Ben");
  await expect(waiting.locator(".cover")).toHaveCount(2);
  await expect(waiting.locator("img")).toHaveCount(0);

  // This TV wants one press for sound: one clear button, already focused, and OK starts it.
  const ok = tv.getByRole("button", { name: "Press OK to start the sound" });
  await expect(ok).toBeVisible({ timeout: 20_000 });
  await expect(ok).toBeFocused();
  await tv.keyboard.press("Enter");
  await expect.poll(async () => (await playing(tv)).state).toBe(1);
  await expect(ok).toBeHidden();
  // The fire burns under the song, clear of the player.
  await expect(tv.locator("#fire")).toHaveClass(/burning/);
  await expect(tv.locator("#fire-stage")).toHaveClass(/lit/);
  const fire = (await tv.locator("#fire").boundingBox())!;
  const player = (await tv.locator("#player").boundingBox())!;
  expect(fire.y).toBeGreaterThan(player.y + player.height);

  // Pause, volume and skip from the phone reach the TV, and the guests see them.
  await phone.getByRole("button", { name: "Pause" }).click();
  await expect.poll(async () => (await playing(tv)).state).toBe(2);
  await expect(ada.getByRole("heading", { name: "Paused" })).toBeVisible();
  await expect(tv.locator("#fire")).not.toHaveClass(/burning/);
  await phone.getByRole("button", { name: "Resume" }).click();
  await expect.poll(async () => (await playing(tv)).state).toBe(1);
  await phone.getByRole("button", { name: "Quieter" }).click();
  await expect(phone.getByText("90%")).toBeVisible();
  await expect.poll(async () => (await playing(tv)).volume).toBe(90);
  await phone.getByRole("button", { name: "Skip" }).click();
  await expectPlaying(tv, TWO);
  await expect(ben.getByRole("region", { name: "Now playing" })).toContainText(
    `Song ${TWO}`,
  );

  // A guest who scans another TV cannot take the party there.
  const other = await openTv(browser);
  await ben.goto(`/link/${other.code}`);
  await expect(
    ben.getByRole("heading", { name: "Only the host can choose the TV" }),
  ).toBeVisible();
  await expect(ben.getByRole("button", { name: /Play it/ })).toHaveCount(0);
  await expect(ben.getByRole("button", { name: /Start/ })).toHaveCount(0);

  // The TV says when a song ends, and the party moves on by one.
  await endSong(tv);
  await expectPlaying(tv, THREE);

  // Back to the phone: the TV lets go and shows a fresh code.
  await phone
    .getByRole("button", { name: "Play on this phone instead" })
    .click();
  await expectPlaying(phone, THREE);
  await expect(phone.getByTestId("player")).toBeVisible();
  // The sheet that sent the music to the TV stays closed, so the bar under it can be used.
  await expect(phone.getByRole("dialog")).toHaveCount(0);
  await phone.getByRole("button", { name: "More" }).click();
  await expect(phone.getByRole("button", { name: "End party" })).toBeVisible();
  await phone.getByRole("button", { name: "Close", exact: true }).click();
  await expect(phone.getByRole("dialog")).toHaveCount(0);
  await expect(tv.getByText(/The music moved to another screen/)).toBeVisible();
  await expect(tv.getByText("Waiting for the host’s phone…")).toBeVisible();

  // Scanning that TV with the phone's camera opens the link page: one confirmation, and it plays there.
  const next = ((await tv.locator("#pair-code").textContent()) ?? "").replace(
    /\s/g,
    "",
  );
  await phone.goto(`/link/${next}`);
  await expect(
    phone.getByRole("heading", { name: `Play party ${party} on the TV?` }),
  ).toBeVisible();
  await phone.getByRole("button", { name: "Play it on the TV" }).click();
  await phone.waitForURL(new RegExp(`/host/${party}$`));
  await expect(
    phone.getByRole("heading", { name: "Playing on the TV" }),
  ).toBeVisible();
  await expect(
    tv.getByRole("heading", { name: `Song ${THREE}` }),
  ).toBeVisible();

  // A reload of the TV carries on with the party.
  await tv.reload();
  await expect(
    tv.getByRole("heading", { name: `Song ${THREE}` }),
  ).toBeVisible();
  await expectPlaying(tv, THREE);

  // Ending the party sends the TV back to a code.
  await phone.getByRole("button", { name: "More" }).click();
  await phone.getByRole("button", { name: "End party" }).click();
  await phone
    .getByRole("alertdialog")
    .getByRole("button", { name: "End party" })
    .click();
  await expect(tv.getByText(/That party is over/)).toBeVisible();
  await expect(
    ada.getByRole("heading", { name: "The party is over" }),
  ).toBeVisible();
});

test("a phone with no party starts one by scanning a TV", async ({
  browser,
}) => {
  const { tv, code } = await openTv(browser);
  const phone = await newPage(browser);
  await phone.goto(`/link/${code}`);
  await expect(
    phone.getByRole("heading", { name: "Start a party on this TV?" }),
  ).toBeVisible();
  await phone.getByRole("button", { name: "Start a party" }).click();
  await phone.waitForURL(/\/host\/[A-Z]{6}$/);
  const party = phone.url().split("/").at(-1)!;
  await expect(
    phone.getByRole("heading", { name: "Playing on the TV" }),
  ).toBeVisible();
  await expect(tv.locator("#join-code")).toHaveText(party);
  await expect(
    tv.getByRole("heading", { name: "Ready when the host is" }),
  ).toBeVisible();

  // The home page sends a TV to /tv with one large link.
  const home = await newPage(browser, TV);
  await home.goto("/");
  await home.getByRole("link", { name: /Open the TV screen/ }).click();
  await expect(home.getByText("Waiting for the host’s phone…")).toBeVisible();
});

let households = 0;

/**
 * A host's phone with a party playing ONE, a guest, and songs waiting. Each from its own address, as at
 * different homes: the server lets one address start 10 parties an hour, and the whole suite starts more.
 */
async function partyOnPhone(browser: Browser, songs = [ONE, TWO]) {
  const phone = await newPage(browser, {
    extraHTTPHeaders: { "x-real-ip": `198.51.100.${++households}` },
  });
  await phone.goto("/");
  await phone.getByRole("button", { name: "Start a party" }).click();
  await phone.waitForURL(/\/host\/[A-Z]{6}$/);
  const party = phone.url().split("/").at(-1)!;
  const ada = await joinParty(browser, party, "Ada");
  for (const id of songs) await addSong(ada, id);
  await phone.getByRole("button", { name: "Start the music" }).click();
  await expectPlaying(phone, songs[0]);
  return { phone, party, ada };
}

/** The page the TV's QR code points at. */
async function scannedLink(tv: Page): Promise<string> {
  const src = await tv.locator("#pair-qr").getAttribute("src");
  return new URL(src!, tv.url()).searchParams.get("path")!;
}

/** Links the TV showing `code` from the host's phone, by its link page. */
async function linkFromPhone(phone: Page, code: string, via = "?via=tv") {
  const back = phone.url();
  await phone.goto(`/link/${code}${via}`);
  await phone.getByRole("button", { name: "Play it on the TV" }).click();
  await phone.waitForURL(back);
  await expect(
    phone.getByRole("heading", { name: "Playing on the TV" }),
  ).toBeVisible();
}

/** What a phone does as its camera app opens: the page goes out of sight, or comes back. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((h) => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => h,
    });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (h ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

test("a guest cannot take a waiting TV, and a TV can always show a new code", async ({
  browser,
}) => {
  const { phone, party, ada } = await partyOnPhone(browser);
  const { tv, code } = await openTv(browser);
  await expect(tv.getByText(/For the host:/)).toBeVisible();

  // A guest who scans it is sent back to their party, never offered one of their own.
  await ada.goto(`/link/${code}?via=tv`);
  await expect(
    ada.getByRole("heading", { name: "Only the host can choose the TV" }),
  ).toBeVisible();
  await expect(ada.getByRole("button", { name: /Start|Play/ })).toHaveCount(0);
  await ada.getByRole("link", { name: `Add songs to party ${party}` }).click();
  await ada.waitForURL(new RegExp(`/room/${party}$`));
  await expect(tv.getByText("Waiting for the host’s phone…")).toBeVisible();

  // A link someone sent names the TV's code, and "Not now" is the easy choice.
  await phone.goto(`/link/${code}`);
  await expect(
    phone.getByText(
      `Only do this if the TV in front of you shows ${code.slice(0, 3)} ${code.slice(3)}.`,
    ),
  ).toBeVisible();
  await expect(phone.getByRole("link", { name: "Not now" })).toHaveClass(
    /(^| )bg-primary( |$)/,
  );
  await phone.getByRole("button", { name: "Play it on the TV" }).click();
  await phone.waitForURL(new RegExp(`/host/${party}$`));
  await expectPlaying(tv, ONE);

  // Whoever is at the TV can let go: two presses, so a stray OK does not stop the music.
  const newCode = tv.getByRole("button", { name: /new code/ });
  await newCode.focus();
  await tv.keyboard.press("Enter");
  await expect(newCode).toHaveText(/Press OK again/);
  await tv.keyboard.press("Enter");
  await expect(tv.getByText("Waiting for the host’s phone…")).toBeVisible();
  const second = ((await tv.locator("#pair-code").textContent()) ?? "").replace(
    /\s/g,
    "",
  );
  expect(second).not.toBe(code);
  // The music is back on the host's phone.
  await expect(phone.getByTestId("player")).toBeVisible();
  await expectPlaying(phone, ONE);

  // It works when the party cannot be reached at all.
  await linkFromPhone(phone, second);
  await expect(tv.getByRole("heading", { name: `Song ${ONE}` })).toBeVisible();
  await tv.route("**/api/rooms/**", (route) => route.abort());
  await expect(tv.getByText("Connection lost. Trying again…")).toBeVisible();
  await tv.getByRole("button", { name: /new code/ }).click();
  await tv.getByRole("button", { name: /new code/ }).click();
  await expect(tv.getByText("Waiting for the host’s phone…")).toBeVisible();
  await expect(
    tv.getByRole("heading", { name: /Play your party/ }),
  ).toBeVisible();
});

test("the host and guests hear when the TV goes quiet, and the phone takes over", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { phone, ada } = await partyOnPhone(browser);
  const { tv, code } = await openTv(browser);
  await linkFromPhone(phone, code);
  await expectPlaying(tv, ONE);

  // Switched off at the wall.
  await tv.context().close();
  await expect(
    phone.getByRole("heading", { name: "The TV isn’t answering" }),
  ).toBeVisible({ timeout: 70_000 });
  await expect(ada.getByText(/The TV isn.t answering/)).toBeVisible();
  await phone
    .getByRole("button", { name: "Play on this phone instead" })
    .click();
  await expectPlaying(phone, ONE);
  await expect(ada.getByText(/The TV isn.t answering/)).toHaveCount(0);
});

test("a TV that cannot play pauses after three songs in a row, keeping the queue", async ({
  browser,
}) => {
  const { phone, ada } = await partyOnPhone(browser, [ONE, TWO, THREE, FOUR]);
  const { tv, code } = await openTv(browser);
  // Every song errors as it loads, as in a TV browser YouTube does not support.
  await tv.evaluate(() => {
    window.fakeFailAll = true;
  });
  await linkFromPhone(phone, code);
  for (const id of [ONE, TWO]) {
    await expectPlaying(tv, id);
    await expect(
      tv.getByText(/can.t be played here\. Moving on/),
    ).toBeVisible();
  }
  await expectPlaying(tv, THREE);
  await expect(
    phone.getByText(/The TV couldn.t play the last few songs/),
  ).toBeVisible();
  await expect(tv.getByText(/the music is paused/)).toBeVisible();
  await expect(ada.getByRole("heading", { name: "Paused" })).toBeVisible();
  // Nothing more is skipped: THREE is still current and FOUR still waits.
  await tv.waitForTimeout(6_000);
  await expectPlaying(tv, THREE);
  await expect(ada.getByRole("region", { name: "Paused" })).toContainText(
    `Song ${THREE}`,
  );
  await expect(phone.getByText(`Song ${FOUR}`)).toBeVisible();

  // Resume tries the song again.
  await tv.evaluate(() => {
    window.fakeFailAll = false;
  });
  await phone.getByRole("button", { name: "Resume" }).click();
  await expect.poll(async () => (await playing(tv)).state).toBe(1);
  await expectPlaying(tv, THREE);
  await expect(
    phone.getByText(/The TV couldn.t play the last few songs/),
  ).toHaveCount(0);
});

test("scanning with the phone's camera hands the TV the music playing, never a pause the host chose", async ({
  browser,
}) => {
  const { phone, party, ada } = await partyOnPhone(browser);

  // The host paused on purpose: leaving the page and coming back leaves it paused.
  await phone.getByRole("button", { name: "Pause" }).click();
  await expect(ada.getByRole("heading", { name: "Paused" })).toBeVisible();
  await setHidden(phone, true);
  await setHidden(phone, false);
  await phone.waitForTimeout(3_000);
  await expect(ada.getByRole("heading", { name: "Paused" })).toBeVisible();
  await expect.poll(async () => (await playing(phone)).state).toBe(2);
  await phone.getByRole("button", { name: "Resume" }).click();
  await expect.poll(async () => (await playing(phone)).state).toBe(1);
  await expect(ada.getByRole("heading", { name: "Paused" })).toHaveCount(0);

  // The camera app opens: the page goes, and the party pauses meanwhile.
  const { tv, code } = await openTv(browser);
  await setHidden(phone, true);
  await expect(ada.getByRole("heading", { name: "Paused" })).toBeVisible();
  // The camera hands the TV's link to the browser, in a new tab.
  const scanned = await phone.context().newPage();
  await scanned.goto(await scannedLink(tv));
  expect(scanned.url()).toMatch(new RegExp(`/link/${code}\\?via=tv&key=`));
  await scanned.getByRole("button", { name: "Play it on the TV" }).click();
  await scanned.waitForURL(new RegExp(`/host/${party}$`));
  await expectPlaying(tv, ONE);
  await expect.poll(async () => (await playing(tv)).state).toBe(1);
  await expect(ada.getByRole("heading", { name: "Paused" })).toHaveCount(0);

  // The old tab coming back changes nothing.
  await setHidden(phone, false);
  await expect(
    phone.getByRole("heading", { name: "Playing on the TV" }),
  ).toBeVisible();
  await expect.poll(async () => (await playing(tv)).state).toBe(1);
});
