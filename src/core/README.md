# Party core

Framework-free TypeScript: no React, Next, network, clock or database (`eslint.config.mjs` enforces the
first two). bmXr will reuse this folder.

- `party.ts`: the party state, its rules (`applyCommand`, `join`) and what each phone may see (`viewFor`)
- `queue.ts`: votes and play order (score, then oldest first)
- `providers.ts`: `MusicProvider`, `SearchProvider` and the `ProviderRegistry` a new service registers with
- `youtube-link.ts`: strict YouTube link parsing

```ts
let party = newParty("KTBMRW", "host-id");
party = join(party, "guest-id", "Ada");
party = applyCommand(
  party,
  "guest-id",
  { type: "add", itemId: "i1", track },
  Date.now(),
);
party = applyCommand(party, "host-id", { type: "start" }, Date.now());
party.current?.track.title;
```
