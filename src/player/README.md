# Player

Plays the party's current song on the host screen.

- `player.ts`: the `Player` interface a music service implements
- `youtube-player.ts`: the official YouTube IFrame player (visible, with its own controls and adverts)
- `playback.ts`: `PlaybackController` keeps a `Player` in step with the party and reports ends and failures
- `player-claim.ts`: `PlayerClaim` lets only one of a browser's tabs play a party's music
- `position.ts`: remembers the position so a reload carries on

```ts
const playback = new PlaybackController({
  createPlayer: youTubePlayerIn(container),
  positions: storedPositions(code),
  advance,
  setPaused,
  onStatus,
});
playback.sync(view); // with every new view of the party
```
