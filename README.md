# Venus Tanks

Top-down ricochet tank battles on the surface of Venus. Plain JavaScript and Canvas 2D, no engine and no dependencies.

## Play

Open `index.html` in a browser, or serve the folder with any static web server.

| Action | Keys |
| --- | --- |
| Drive | WASD / arrow keys |
| Aim | Mouse |
| Fire | Left click |
| Lay mine | Right click / Space |
| Pause | P / Esc |
| Sound | M |

## Features

- Shells bounce once. Mines destroy sandstone blocks.
- 20 campaign missions and an endless mode with random arenas
- 9 enemy types with pathfinding, dodging and bank-shot AI
- Progress and checkpoints saved in the browser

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
