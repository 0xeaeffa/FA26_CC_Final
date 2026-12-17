// The host player's sketch: the tile-swapping map.
//
// Nothing runs on page load. script.js calls HostSketch() once per game,
// installs the returned hooks as p5's global setup/draw/... and starts p5.
// Calling it again makes a brand-new game (fresh grid, worm, bird...), which
// is how a rematch starts. Everything lives inside this function so host.js
// and guest.js can't clash on global names.
//
// The host decides how the game ends (see "the end of the game" below).

function HostSketch() {
  // grid[row][col] = a Tile (see tiles.js)
  let grid = [];

  // dragging tiles
  let held = null;                    // { row, col } of the tile being carried, or null
  let pointer = { x: 0, y: 0 };       // mouse position, in screen pixels
  let floorMap = {};                  // used to turn screen pixels into positions on the map

  // the worm walks the roads on its own (see "the worm" below)
  const BUMP_FRAMES = 15;             // how long it stands still at an edge or dead end
  const SIDES = ['up', 'right', 'down', 'left'];   // index = Tile side: 0 N, 1 E, 2 S, 3 W
  let worm = null;
  let target = null;                  // where the head is walking to: { x, y, row, col, kind }
  let waitFrames = 0;                 // > 0 while the worm stands still before turning around

  // keeping the guest's screen in step (see "sharing with the guest" below)
  const DRAG_SYNC_FRAMES = 3;         // send the carried tile's position every 3 frames
  const WORM_SYNC_FRAMES = 30;        // re-send the worm every 30 frames, in case of drift
  let sentWorm = null;                // { dir, moving } last sent to the guest

  // the guest's bird: the guest steers it and sends where it is
  const BIRD_EASE = 0.35;             // 'bird' comes every few frames: glide toward it quickly
  let bird = null;
  let guestReady = false;             // the guest's sketch has started and asked for the game

  let over = null;                    // who won ('worm' | 'bird') once the game is over


  async function setup() {
    Net.on('ready', () => {             // the guest's sketch has started: send it the game
      guestReady = true;
      shareEverything();
    });
    Net.on('bird', (m) => bird && !over && bird.aim(m));

    frameRate(30);
    createCanvas(windowWidth, windowHeight, WEBGL);
    View.setupCamera();
    makeGrid();

    loadSounds();   // in src/game/audio.js; not awaited, so the map shows while the sounds load

    Apple.load();   // not awaited: the apple shows up once its frames are in
    await Promise.all([Worm.loadSprites(), Bird.loadImage()]);
    makeWorm();   // also places the bird

    // the guest may have asked for the game while this was loading
    if (guestReady) shareEverything();
  }


  function draw() {
    background(COLORS.background);
    updateFloorMap();

    pointer.x = mouseX;
    pointer.y = mouseY;

    View.lights();
    noStroke();

    if (!over) {
      if (!held) steerWorm();   // the worm waits while a tile is being carried
      shareWorm();
    }
    if (bird) bird.update();  // after the game it only sways in place
    if (!over) checkCatch();

    View.drawGrid(grid, held);
    View.drawFlat(worm);
    View.drawFlat(bird);
    drawDragging();
  }


  function windowResized() {
    resizeCanvas(windowWidth, windowHeight);
    View.setupCamera();
  }


  // ================= the grid =================

  // fill the grid with random tiles, and one apple in the middle
  function makeGrid() {
    grid = [];
    for (let row = 0; row < SIZE; row++) {
      grid[row] = [];
      for (let col = 0; col < SIZE; col++) {
        grid[row][col] = Tile.random();
      }
    }
    grid[MID][MID] = new Tile('apple');
  }


  function isApple(spot) {
    return spot.row === MID && spot.col === MID;
  }


  // ================= dragging tiles with the mouse =================

  function mousePressed() {
    if (over) return;   // game over: no tile moves, and the music stays off
    startMusic();
    pointer.x = mouseX;
    pointer.y = mouseY;
    grabTile();
  }


  function mouseReleased() {
    dropTile();
  }


  // pick up the tile under the pointer (the apple stays put)
  function grabTile() {
    const spot = tileAt(pointer.x, pointer.y);
    if (spot && !isApple(spot)) {
      held = { row: spot.row, col: spot.col };
      playTileSound();
      Net.send('grab', { row: held.row, col: held.col });
    }
  }


  // put the carried tile down: it swaps places with the tile under the pointer.
  // over the apple or off the map: it goes back where it came from
  function dropTile() {
    if (!held) return;
    const spot = tileAt(pointer.x, pointer.y);
    const swap = spot && !isApple(spot);
    if (swap) {
      const carried = grid[held.row][held.col];
      grid[held.row][held.col] = grid[spot.row][spot.col];
      grid[spot.row][spot.col] = carried;
    }
    Net.send('tile_move', { from: held, to: swap ? spot : null });   // to: null = sent back
    held = null;
    playTileSound();   // the tile lands, whether swapped or sent back
  }


  // the camera can be tilted, so work out each frame how the map's x/z
  // directions look on screen, once on the ground and once at LIFT height
  function updateFloorMap() {
    floorMap.ground = floorAxes(0);
    floorMap.lifted = floorAxes(-View.LIFT);
  }


  function floorAxes(y) {
    const o  = worldToScreen(0, y, 0);       // center of the map
    const ax = worldToScreen(TILE, y, 0);    // one tile east
    const az = worldToScreen(0, y, TILE);    // one tile south
    return {
      o:  o,
      ax: { x: ax.x - o.x, y: ax.y - o.y },
      az: { x: az.x - o.x, y: az.y - o.y },
    };
  }


  // screen pixels -> x/z position on the map (at ground or lifted height)
  function screenToFloor(px, py, height) {
    const m = floorMap[height];
    const dx = px - m.o.x;
    const dy = py - m.o.y;
    const det = m.ax.x * m.az.y - m.ax.y * m.az.x;
    const east  = (dx * m.az.y - dy * m.az.x) / det;   // in tiles
    const south = (m.ax.x * dy - m.ax.y * dx) / det;
    return { x: east * TILE, z: south * TILE };
  }


  // which tile is under these screen pixels? { row, col } or null off the map
  function tileAt(px, py) {
    const spot = screenToFloor(px, py, 'ground');
    const col = round(spot.x / TILE) + MID;
    const row = round(spot.z / TILE) + MID;
    if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) return null;
    return { row: row, col: col };
  }


  function drawDragging() {
    // outline the tile under the pointer (yellow while carrying)
    const spot = tileAt(pointer.x, pointer.y);
    if (spot && !(held === null && isApple(spot))) {
      View.drawOutline(spot, held ? '#ffd23f' : '#ffffff');
    }

    // the carried tile floats under the pointer
    if (held) {
      const air = screenToFloor(pointer.x, pointer.y, 'lifted');
      View.drawCarried(grid[held.row][held.col], air.x, air.z);

      if (frameCount % DRAG_SYNC_FRAMES === 0) {
        Net.send('drag', { x: air.x, z: air.z, spot });   // spot: the tile it would land on, or null
      }
    }
  }


  // ================= the worm =================
  // The Worm class (worm.js) knows how to walk, turn and draw itself.
  // The rules for WHERE it walks depend on this grid, so they live here.
  //
  // Worm coordinates are the map's floor: worm x = world x, worm y = world z,
  // so 'up' is north (row - 1) and 'down' is south (row + 1).
  //
  // The worm walks from tile center to tile center. At each center it picks
  // a road out (never the one it came in by):
  //   - one or more roads lead on to a connected tile: take the one whose next
  //     tile is closest to the middle of the grid (straight wins a tie)
  //   - roads exist but all end at the grid's edge or at a tile with no road
  //     facing back: walk to the end of one, stop BUMP_FRAMES, turn around
  //   - no road at all: stop BUMP_FRAMES and turn around on the spot

  // start on a random road tile along the outer edge of the grid
  // (first or last row, first or last column; blocking tiles have no road).
  // The bird starts on the opposite tile: row 0 / col 0 <-> row SIZE-1 / col SIZE-1
  function makeWorm() {
    const edge = [];
    for (let row = 0; row < SIZE; row++) {
      for (let col = 0; col < SIZE; col++) {
        const onEdge = row === 0 || row === SIZE - 1 || col === 0 || col === SIZE - 1;
        if (onEdge && grid[row][col].type !== 'blocking') edge.push({ row, col });
      }
    }
    // Math.random, not p5's random(): tiles.js calls randomSeed() while drawing
    const { row, col } = edge[floor(Math.random() * edge.length)];

    const dir = SIDES.find((d, side) => grid[row][col].opensTo(side));
    const c = centerOf(row, col);
    worm = View.makeWorm(c.x, c.y, dir);

    const opposite = centerOf(SIZE - 1 - row, SIZE - 1 - col);
    bird = View.makeBird(opposite.x, opposite.y, BIRD_EASE);

    target = centerTarget(row, col);   // already there: chooses a road on the first frame
  }


  // walk toward the target; when it's reached, decide what to do next
  function steerWorm() {
    if (!worm) return;   // sprites still loading

    if (waitFrames > 0) {
      waitFrames--;
      if (waitFrames === 0) turnWormAround();
      return;
    }

    const h = worm.head;
    worm.update(dist(h.x, h.y, target.x, target.y));
    if (dist(h.x, h.y, target.x, target.y) < 0.01) {
      h.x = target.x;
      h.y = target.y;
      if (target.kind === 'bump') bump();
      else if (isApple(target)) endRound('worm');   // made it to the apple
      else chooseRoad(target.row, target.col);
    }
  }


  // at the center of a tile: pick the next road (see the rules above)
  function chooseRoad(row, col) {
    const back = Worm.OPPOSITE[worm.dir];
    const roads = SIDES.filter((d, side) => d !== back && grid[row][col].opensTo(side));
    const onward = roads.filter((d) => connects(row, col, d));

    if (onward.length > 0) {
      const d = closestToMiddle(row, col, onward);
      worm.go(d);
      const step = Worm.DIRS[d];
      target = centerTarget(row + step.y, col + step.x);
    } else if (roads.length > 0) {
      const d = closestToMiddle(row, col, roads);
      worm.go(d);
      target = bumpTarget(row, col, d);
    } else {
      bump();
    }
  }


  // can the worm leave (row, col) by side `dir` and land on a road?
  function connects(row, col, dir) {
    const step = Worm.DIRS[dir];
    const r = row + step.y;
    const c = col + step.x;
    if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return false;   // the grid's edge
    const facingBack = SIDES.indexOf(Worm.OPPOSITE[dir]);
    return grid[r][c].opensTo(facingBack);
  }


  // of these directions, the one whose next tile is nearest the grid's
  // middle; on a tie keep going straight, otherwise the first one listed
  function closestToMiddle(row, col, dirs) {
    const away = (d) => {
      const step = Worm.DIRS[d];
      return (row + step.y - MID) ** 2 + (col + step.x - MID) ** 2;
    };
    return dirs.reduce((best, d) => {
      if (away(d) < away(best)) return d;
      if (away(d) === away(best) && d === worm.dir) return d;
      return best;
    });
  }


  // stand still, then turn around
  function bump() {
    worm.stop();
    waitFrames = BUMP_FRAMES;
  }


  function turnWormAround() {
    worm.turnAround();
    if (target.kind === 'bump') {
      target = centerTarget(target.row, target.col);   // back to the middle of this tile
    } else {
      chooseRoad(target.row, target.col);              // turned on a tile's center
    }
  }


  // map position of a tile's center, in worm coordinates
  function centerOf(row, col) {
    return { x: (col - MID) * TILE, y: (row - MID) * TILE };
  }


  function centerTarget(row, col) {
    return { ...centerOf(row, col), row, col, kind: 'center' };
  }


  // the end of the road on side `dir` of (row, col): the tile's border
  function bumpTarget(row, col, dir) {
    const c = centerOf(row, col);
    const step = Worm.DIRS[dir];
    return {
      x: c.x + step.x * TILE / 2,
      y: c.y + step.y * TILE / 2,
      row, col, kind: 'bump',
    };
  }


  // ================= sharing with the guest =================
  // The host runs the game; the guest only shows it (see guest.js).
  //   'sync'       everything, when the guest's sketch is ready
  //   'grab'       a tile was picked up
  //   'drag'       where the carried tile floats (every DRAG_SYNC_FRAMES)
  //   'tile_move'  the tile was dropped: swapped (to) or sent back (to: null)
  //   'worm_turn'  the worm turned, stopped or started again
  //   'worm_pos'   the worm, re-sent now and then so the guest never drifts

  function shareEverything() {
    Net.send('sync', {
      grid,                                // Tiles turn into { type, rot, seed }
      held,
      worm: worm ? wormState() : null,     // null while the sprites still load
      bird: bird ? { x: bird.x, y: bird.y } : null,   // where the guest's bird starts
    });
    sentWorm = null;                       // make sure the next worm update goes out
  }


  // the worm's path is a few points (head + corners), so just send all of it
  function wormState() {
    return { path: worm.path, dir: worm.dir, moving: worm.moving };
  }


  // send the worm when it changes direction or starts/stops, and every
  // WORM_SYNC_FRAMES anyway; in between the guest walks it on its own
  function shareWorm() {
    if (!worm) return;
    const changed = !sentWorm || worm.dir !== sentWorm.dir || worm.moving !== sentWorm.moving;
    if (changed) {
      Net.send('worm_turn', wormState());
      sentWorm = { dir: worm.dir, moving: worm.moving };
    } else if (frameCount % WORM_SYNC_FRAMES === 0) {
      Net.send('worm_pos', wormState());
    }
  }


  // the p5 hooks script.js installs (add keyPressed etc. here when needed)
  // ================= the end of the game =================
  // The host checks both endings, so the two players can never disagree:
  //   - the worm reaches the apple (the center of the middle tile): the worm wins
  //   - the bird gets within CATCH_RADIUS of any worm segment: the bird wins
  // whichever happens first. Then everything stops and both end screens show.

  function checkCatch() {
    if (!worm || !bird) return;
    for (let i = 0; i < Worm.PARTS.length; i++) {
      const p = worm.pointBack(i * worm.spacing);
      if (dist(p.x, p.y, bird.x, bird.y) < CATCH_RADIUS) {
        endRound('bird');
        return;
      }
    }
  }


  function endRound(winner) {
    if (over) return;
    over = winner;
    held = null;        // a carried tile goes back where it came from
    bird.aim(null);     // the bird stays put (and keeps swaying)
    Net.send('gameover', { winner });
    showEndScreen(winner);   // in script.js
  }


  // the p5 hooks script.js installs (add keyPressed etc. here when needed)
  return { hooks: { setup, draw, windowResized, mousePressed, mouseReleased } };
}
