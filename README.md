# Venus Tanks

Top-down ricochet tank battles on the surface of Venus. Plain JavaScript and Canvas 2D, no engine and no build step.

## Play

Open `index.html` in a browser, or serve the folder with any static web server.

## Modes

- **Solo**: 20 campaign missions, then an endless mode with random arenas. Every run starts at mission 1
- **Local co-op**: two players on one PC play the campaign with shared lives
- **Local versus**: 1v1 in mirrored arenas, first to 5 round wins
- **Online**: co-op or versus with a friend over WebRTC (see below)
- **Leaderboard**: separate boards for solo and co-op

## Controls

| Action | Player 1 | Player 2 (local) |
| --- | --- | --- |
| Drive | WASD | Arrow keys |
| Aim | Mouse | `,` / `.` turn turret |
| Fire | Left click | Enter / `-` |
| Lay mine | Right click / Space | Right Shift |

A gamepad works for player 2 (or for player 1 when playing alone): left stick drives, right stick aims, RT fires, LT or A lays a mine, Start pauses.

P or Esc pauses, M toggles sound.

On phones and tablets, touch controls appear automatically: the left thumb drives, the right thumb aims and fires when let go (a quick tap fires too), and the MINE button lays a mine. "Play fullscreen" fills the screen; turn the phone sideways. Local co-op and versus need a keyboard, so the touch menu offers solo and online only.

## Scoring

Each destroyed enemy is worth 100 to 1,000 points depending on its type. A cleared mission adds a bonus, plus extra points for clearing it fast and on the first try.

## Online multiplayer

One player hosts and gets a 5-character code; the other joins with it. [PeerJS](https://peerjs.com) is loaded on demand. Its free public server only introduces the two browsers; the game data then flows directly between them over a WebRTC data channel.

The host runs the simulation. The guest sends its inputs 30 times per second and receives snapshots of the game state 30 times per second, which it interpolates.

If the guest leaves a co-op run, the host stays in the game and can play on alone or finish and submit the score.

Some strict networks (certain corporate or mobile networks) block direct connections. Fixing that would need a TURN relay server.

## Global leaderboard

Without configuration, scores are stored in the browser. For a shared leaderboard, the game uses its own free Firebase project with Firestore over the REST API. It needs no SDK, no server code and no API key.

1. Create a Firebase project and a Firestore database.
2. Publish `docs/venus-tanks-firestore.rules` as the Firestore rules.
3. Put the project ID into `index.html`:

```js
leaderboard: { projectId: 'your-project-id' }
```

The project ID is public and grants no access; the rules only allow reading scores and adding plausible new ones. Scores cannot be changed or deleted from the browser. Never commit API keys or tokens.

Step-by-step guide: [docs/venus-tanks-leaderboard.md](docs/venus-tanks-leaderboard.md).

## Embedding

```html
<canvas id="game"></canvas>
<div id="overlay"></div>
<script src="tanks.js"></script>
<script>
  VenusTanks.create(document.getElementById('game'), { overlay: document.getElementById('overlay') });
</script>
```

`VenusTanks.create(canvas, { demo: true })` runs a self-playing attract mode.
