// The host player's sketch: the tile-swapping map.
//
// Nothing runs on page load. script.js installs the returned hooks as p5's
// global setup/draw/... and starts p5 once the players are connected.
// Everything lives inside this function so host.js and guest.js can't clash
// on global names.

const HostSketch = (() => {
  // grid[row][col] = a Tile (see tiles.js)
  let grid = [];

  // dragging tiles
  const LIFT = 120;                   // how high a carried tile floats
  let held = null;                    // { row, col } of the tile being carried, or null
  let pointer = { x: 0, y: 0 };       // mouse position, in screen pixels
  let floorMap = {};                  // used to turn screen pixels into positions on the map

  // the camera, from above and a little south (see setupCamera)
  const CAMERA_HEIGHT = 1000;
  const CAMERA_SOUTH = 200;

  // the worm walks the roads on its own (see "the worm" below)
  const WORM_SIZE = TILE * 0.4;       // each segment's width and height
  const WORM_SPEED = TILE * 0.8;      // world units per second
  const WORM_LIFT = 12;               // how high above the ground the sprites float
  const BUMP_FRAMES = 15;             // how long it stands still at an edge or dead end
  const SIDES = ['up', 'right', 'down', 'left'];   // index = Tile side: 0 N, 1 E, 2 S, 3 W
  let worm = null;
  let target = null;                  // where the head is walking to: { x, y, row, col, kind }
  let waitFrames = 0;                 // > 0 while the worm stands still before turning around


  async function setup() {
    createCanvas(windowWidth, windowHeight, WEBGL);
    setupCamera();
    makeGrid();

    loadSounds();   // in src/game/audio.js; not awaited, so the map shows while the sounds load

    await Worm.loadSprites();
    makeWorm();
  }


  function draw() {
    background(COLORS.background);
    updateFloorMap();

    pointer.x = mouseX;
    pointer.y = mouseY;

    ambientLight(140);
    directionalLight(255, 255, 255, -0.4, 1, -0.6);
    noStroke();

    if (!held) steerWorm();   // the worm waits while a tile is being carried

    drawGrid();
    drawWorm();
    drawDragging();
  }


  function windowResized() {
    resizeCanvas(windowWidth, windowHeight);
    setupCamera();
  }


  function setupCamera() {
    // from above the grid is a plain square, so fit it to the shorter
    // side of the screen (VIEW includes a small margin)
    const zoom = VIEW / min(width, height);
    ortho(-width / 2 * zoom, width / 2 * zoom, -height / 2 * zoom, height / 2 * zoom, -5000, 5000);

    // from above, tilted a little to look north: the camera sits 200 south (+z).
    // p5's "up" vector points to the BOTTOM of the screen, so up = (0, 0, 1)
    // puts south at the bottom and north (row 0) at the top
    camera(0, -CAMERA_HEIGHT, CAMERA_SOUTH, 0, 0, 0, 0, 0, 1);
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


  function drawGrid() {
    for (let row = 0; row < SIZE; row++) {
      for (let col = 0; col < SIZE; col++) {
        const x = (col - MID) * TILE;   // centers the grid on (0, 0)
        const z = (row - MID) * TILE;
        if (held && held.row === row && held.col === col) emptySpot(x, z);   // its tile is in the air
        else grid[row][col].draw(x, z);
      }
    }
  }


  function isApple(spot) {
    return spot.row === MID && spot.col === MID;
  }


  // ================= dragging tiles with the mouse =================

  function mousePressed() {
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
    }
  }


  // put the carried tile down: it swaps places with the tile under the pointer.
  // over the apple or off the map: it goes back where it came from
  function dropTile() {
    if (!held) return;
    const spot = tileAt(pointer.x, pointer.y);
    if (spot && !isApple(spot)) {
      const carried = grid[held.row][held.col];
      grid[held.row][held.col] = grid[spot.row][spot.col];
      grid[spot.row][spot.col] = carried;
    }
    held = null;
    playTileSound();   // the tile lands, whether swapped or sent back
  }


  // the camera can be tilted, so work out each frame how the map's x/z
  // directions look on screen, once on the ground and once at LIFT height
  function updateFloorMap() {
    floorMap.ground = floorAxes(0);
    floorMap.lifted = floorAxes(-LIFT);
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
      push();
      translate((spot.col - MID) * TILE, -6, (spot.row - MID) * TILE);
      noFill();
      stroke(held ? '#ffd23f' : '#ffffff');
      strokeWeight(3);
      box(TILE, 12, TILE);
      pop();
    }

    const air = screenToFloor(pointer.x, pointer.y, 'lifted');

    // the carried tile floats under the pointer, a bit bigger and with a
    // yellow border so it stands out from the map below
    if (held) {
      push();
      translate(air.x, -LIFT, air.z);
      scale(1.15);
      grid[held.row][held.col].draw(0, 0);
      noFill();
      stroke('#ffd23f');
      strokeWeight(4);
      box(TILE, 10, TILE);
      pop();
    }
  }


  // the empty ground left behind while a tile is carried
  function emptySpot(x, z) {
    push();
    translate(x, 0, z);
    fill(COLORS.ground);
    box(TILE - 2, 8, TILE - 2);
    pop();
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
  // (first or last row, first or last column; blocking tiles have no road)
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
    worm = new Worm(c.x, c.y, { size: WORM_SIZE, speed: WORM_SPEED, dir });

    // stand the sprites up on the map, facing the camera
    const faceCamera = atan2(CAMERA_HEIGHT, CAMERA_SOUTH);
    worm.place = (x, y) => {
      translate(x, -WORM_LIFT, y);
      rotateX(faceCamera);
    };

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


  // sprites are flat pictures: no lights (they'd shade them), and no depth
  // test, so the see-through parts of one segment don't cut holes in the
  // next and the worm is never hidden behind a building
  function drawWorm() {
    if (!worm) return;
    const gl = drawingContext;
    push();
    noLights();
    gl.disable(gl.DEPTH_TEST);
    worm.draw();
    gl.enable(gl.DEPTH_TEST);
    pop();
  }


  // the p5 hooks script.js installs (add keyPressed etc. here when needed)
  return { setup, draw, windowResized, mousePressed, mouseReleased };
})();
