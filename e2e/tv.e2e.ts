import { expect, test, type Browser, type Page } from "@playwright/test";
import { endSong, fakeYouTubeIn, playing } from "./fake-youtube";

/** A TV's browser: big, no touch, a remote's arrows and OK arrive as keys. */
const TV = {
  viewport: { width: 1920, height: 1080 },
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
};

const [ONE, TWO, THREE] = ["songone_001", "songtwo_002", "songthr_003"];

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
  await expect(tv.getByText("Waiting for your phone…")).toBeVisible();
  const code = ((await tv.locator("#pair-code").textContent()) ?? "").replace(
    /\s/g,
    "",
  );
  expect(code).toMatch(/^\d{6}$/);
  await expect(tv.getByRole("img", { name: /QR code to link/ })).toBeVisible();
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
    phone.getByText(/Music plays only while this page is open/),
  ).toBeVisible();

  // A TV opens /tv and shows a code; the host types it and confirms, seeing the party's name.
  const { tv, code } = await openTv(browser, { blocksSound: true });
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

  // This TV wants one press for sound: one clear button, already focused, and OK starts it.
  const ok = tv.getByRole("button", { name: "Press OK to start the sound" });
  await expect(ok).toBeVisible({ timeout: 20_000 });
  await expect(ok).toBeFocused();
  await tv.keyboard.press("Enter");
  await expect.poll(async () => (await playing(tv)).state).toBe(1);
  await expect(ok).toBeHidden();

  // Pause, volume and skip from the phone reach the TV, and the guests see them.
  await phone.getByRole("button", { name: "Pause" }).click();
  await expect.poll(async () => (await playing(tv)).state).toBe(2);
  await expect(ada.getByRole("heading", { name: "Paused" })).toBeVisible();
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

  // The TV says when a song ends, and the party moves on by one.
  await endSong(tv);
  await expectPlaying(tv, THREE);

  // Back to the phone: the TV lets go and shows a fresh code.
  await phone
    .getByRole("button", { name: "Play on this phone instead" })
    .click();
  await expectPlaying(phone, THREE);
  await expect(phone.getByTestId("player")).toBeVisible();
  await expect(tv.getByText(/The music moved to another screen/)).toBeVisible();
  await expect(tv.getByText("Waiting for your phone…")).toBeVisible();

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
  await expect(home.getByText("Waiting for your phone…")).toBeVisible();
});
