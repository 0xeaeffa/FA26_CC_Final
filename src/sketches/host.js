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


  function setup() {
    createCanvas(windowWidth, windowHeight, WEBGL);
    setupCamera();
    makeGrid();

    loadSounds();   // in src/game/audio.js; not awaited, so the map shows while the sounds load
  }


  function draw() {
    background(COLORS.background);
    updateFloorMap();

    pointer.x = mouseX;
    pointer.y = mouseY;

    ambientLight(140);
    directionalLight(255, 255, 255, -0.4, 1, -0.6);
    noStroke();

    drawGrid();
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
    camera(0, -1000, 200, 0, 0, 0, 0, 0, 1);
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


  // the p5 hooks script.js installs (add keyPressed etc. here when needed)
  return { setup, draw, windowResized, mousePressed, mouseReleased };
})();
