// What both players see: camera, lights, the grid, the carried tile and the worm.
// host.js and guest.js draw the same world through these, so the two views match.

const View = {
  // the camera, from above and a little south (see setupCamera)
  CAMERA_HEIGHT: 1000,
  CAMERA_SOUTH: 200,

  LIFT: 120,        // how high a carried tile floats
  WORM_LIFT: 12,    // how high above the ground the worm's sprites float
  BIRD_LIFT: 150,   // how high the bird flies (above the tallest buildings)


  setupCamera() {
    // from above the grid is a plain square, so fit it to the shorter
    // side of the canvas (VIEW includes a small margin)
    const zoom = VIEW / min(width, height);
    ortho(-width / 2 * zoom, width / 2 * zoom, -height / 2 * zoom, height / 2 * zoom, -5000, 5000);

    // from above, tilted a little to look north: the camera sits south (+z).
    // p5's "up" vector points to the BOTTOM of the screen, so up = (0, 0, 1)
    // puts south at the bottom and north (row 0) at the top
    camera(0, -View.CAMERA_HEIGHT, View.CAMERA_SOUTH, 0, 0, 0, 0, 0, 1);
  },


  lights() {
    ambientLight(140);
    directionalLight(255, 255, 255, -0.4, 1, -0.6);
  },


  // held = { row, col } of the tile in the air (its spot is drawn empty), or null
  drawGrid(grid, held) {
    for (let row = 0; row < SIZE; row++) {
      for (let col = 0; col < SIZE; col++) {
        const x = (col - MID) * TILE;   // centers the grid on (0, 0)
        const z = (row - MID) * TILE;
        if (held && held.row === row && held.col === col) View.emptySpot(x, z);
        else grid[row][col].draw(x, z);
      }
    }
  },


  // the empty ground left behind while a tile is carried
  emptySpot(x, z) {
    push();
    translate(x, 0, z);
    fill(COLORS.ground);
    box(TILE - 2, 8, TILE - 2);
    pop();
  },


  // outline one tile of the map
  drawOutline(spot, color) {
    push();
    translate((spot.col - MID) * TILE, -6, (spot.row - MID) * TILE);
    noFill();
    stroke(color);
    strokeWeight(3);
    box(TILE, 12, TILE);
    pop();
  },


  // the carried tile floats at (x, z), a bit bigger and with a yellow border
  // so it stands out from the map below
  drawCarried(tile, x, z) {
    push();
    translate(x, -View.LIFT, z);
    scale(1.15);
    tile.draw(0, 0);
    noFill();
    stroke('#ffd23f');
    strokeWeight(4);
    box(TILE, 10, TILE);
    pop();
  },


  // a Worm set up for the 3D map. Worm coordinates are the map's floor:
  // worm x = world x, worm y = world z
  makeWorm(x, y, dir) {
    const worm = new Worm(x, y, { size: WORM_SIZE, speed: WORM_SPEED, dir });
    // stand the sprites up on the map, facing the camera
    const faceCamera = atan2(View.CAMERA_HEIGHT, View.CAMERA_SOUTH);
    worm.place = (px, py) => {
      translate(px, -View.WORM_LIFT, py);
      rotateX(faceCamera);
    };
    return worm;
  },


  // a Bird set up for the 3D map, flying BIRD_LIFT above it.
  // Bird coordinates are the map's floor too: bird x = world x, bird y = world z
  makeBird(x, y, follow = BIRD_FOLLOW) {
    // off limits: a circle around the middle of the grid (where the apple is)
    const avoid = { x: 0, y: 0, r: BIRD_KEEPOUT };
    const bird = new Bird(x, y, { size: BIRD_SIZE, follow, avoid });
    const faceCamera = atan2(View.CAMERA_HEIGHT, View.CAMERA_SOUTH);
    bird.place = (px, py) => {
      translate(px, -View.BIRD_LIFT, py);
      rotateX(faceCamera);
    };
    return bird;
  },


  // the worm and the bird are flat pictures: no lights (they'd shade them),
  // and no depth test, so the see-through parts of one picture don't cut
  // holes in the next and they are never hidden behind a building
  drawFlat(thing) {
    if (!thing) return;
    const gl = drawingContext;
    push();
    noLights();
    gl.disable(gl.DEPTH_TEST);
    thing.draw();
    gl.enable(gl.DEPTH_TEST);
    pop();
  },
};
