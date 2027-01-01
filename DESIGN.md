# Bonfire: design

How Bonfire looks and why, written from the app as it is. Tokens live in `src/app/globals.css`; this says how
to use them. Mode: **operate**. People glance at it at a party, in a dim room, one-handed.

## Look

- **Dark ground, one flame.** `background` #121212, `surface` #1e1e1e for panels, controls and sheets,
  `surface-raised` #2d2d2d for notices and dialogs, `border` #3b3838. The flame logo is the only decoration.
- **Coral (`primary`) is the one thing to do next.** At most one coral button on a screen, and none when
  nothing is next. It is never decoration.
- **Blue (`secondary`) is your own choice**: your vote, the focus ring, "added".
- **`danger`** is for ending and removing, as an outline, and always asks first.
- **Inter**, bold for titles and buttons, never below 14 px. Text boxes are 18 px (under 16, an iPhone zooms).
- Corners 12 to 16 px, full 1 px borders, no gradients, no glass, no coloured glows. Lucide icons.
- **One exception: the fire on the TV's playing screen** (`/tv`, docs/tv.md). The owner asked for it (#21). Its
  flames and embers are decoration, its glow is a coloured gradient, and it moves by itself. It stays low, dim
  and behind everything, and goes out when the text needs the room. Nowhere else, and not a precedent.
- The QR code is always dark on white: some cameras cannot read it inverted.

## Layout

- **A phone screen is exactly the screen (`h-dvh`); only the song list scrolls.** Check 390x664 first (iPhone
  Safari with its bars), then 375x553, 430x740 and 844x390. When there is too little room, parts keep
  their least heights and the page scrolls: nothing is cut off. `e2e/phone.e2e.ts` holds this.
- **Host, phone:** player, song with Pause and Skip, queue, and a bottom bar (Add a song, Invite, TV, More), each
  opening a sheet. Until someone joins, the invitation is the main thing. On its side: player left, rest right.
- **Host, laptop (64rem and up):** everything open at once, the QR code large enough to scan across a room.
- **Guest:** what plays, the queue, and one row for adding at the bottom, within reach of a thumb.
- **Home:** Start a party, or join with a code. The rest is small links.
- Edges use `safe-x`, `safe-top` and the `--safe-*` properties. Touch targets are at least 44 px.
- `short:` (up to 600 px high) is for small phones and phones on their side.

## The player comes first

YouTube's player is at least 200x200 and nothing is drawn over it, moves it or reloads it. On a phone,
everything under it is one `OverlayRegion`: sheets, confirmations and the how-to video open inside that region
and cannot reach the player. Open new things there, never as a full-screen dialog on the host's phone.

## Words

Short and plain, sentence case, no jargon. Buttons say what they do. Errors say what happened and what to do.
Cut words before shrinking text.

## Motion

Sheets rise a little in 200 ms, ease-out. Nothing else moves by itself, except the fire on the TV's playing
screen (see Look). `prefers-reduced-motion` turns it all off; the fire keeps only its still glow.
