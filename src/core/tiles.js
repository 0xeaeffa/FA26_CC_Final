// ================= the Tile class =================
// Each tile is a 3x3 grid of cells: the middle and the open sides are road,
// every other cell is a building. Uses TILE, CELL and COLORS from config.js.

class Tile {
  // which sides of each tile type are open, before rotation   [N, E, S, W]
  static OPENINGS = {
    twoWay:   [1, 0, 1, 0],   // straight road
    fourway:  [1, 1, 1, 1],   // crossroads
    blocking: [0, 0, 0, 0],   // no road, blocks the worm
    corner:   [1, 1, 0, 0],   // turns from one side to the side next to it
    T:        [1, 1, 0, 1],   // T junction
    apple:    [1, 1, 1, 1],   // open on all sides, apple in the middle
  };

  // how often each tile type spawns (they add up to 100, so read them as %)
  static WEIGHTS = {
    fourway:  25,
    twoWay:   20,
    corner:   25,
    T:        20,
    blocking: 10,
  };

  // type = one of the OPENINGS keys
  // rot  = quarter turns clockwise (0, 1, 2 or 3)
  // seed = this tile's own building heights and colors (they move with the tile)
  constructor(type, rot = 0, seed = 0) {
    this.type = type;
    this.rot = rot;
    this.seed = seed;
  }

  // a random non-apple tile with a random rotation and look
  static random() {
    return new Tile(Tile.pickType(), floor(random(4)), floor(random(100000)));
  }

  // rebuild a tile from its JSON ({ type, rot, seed }), e.g. one the host sent
  static from({ type, rot, seed }) {
    return new Tile(type, rot, seed);
  }

  // weighted random pick: roll a number from 0 to 100 and see which
  // type's slice of the 100 it lands in
  static pickType() {
    let roll = random(100);
    for (const type in Tile.WEIGHTS) {
      roll -= Tile.WEIGHTS[type];
      if (roll < 0) return type;
    }
    return 'fourway';   // backup, in case the weights add up to less than 100
  }

  get open() {
    return Tile.OPENINGS[this.type];
  }

  // is this side open on the map, after rotation? side: 0 N, 1 E, 2 S, 3 W
  // (rot turns the tile clockwise, so map side s shows the tile's side s - rot)
  opensTo(side) {
    return this.open[(side - this.rot + 4) % 4] === 1;
  }

  isApple() {
    return this.type === 'apple';
  }

  // draw the tile with its center at (x, z)
  draw(x, z) {
    push();
    translate(x, 0, z);
    rotateY(-this.rot * HALF_PI);       // negative = clockwise seen from above

    fill(COLORS.ground);                // ground slab
    box(TILE - 2, 8, TILE - 2);

    for (let i = -1; i <= 1; i++) {     // i: -1 west, 1 east
      for (let j = -1; j <= 1; j++) {   // j: -1 north, 1 south
        push();
        translate(i * CELL, 0, j * CELL);
        if (this.isRoad(i, j)) Tile.drawRoad(i, j);
        else Tile.drawBuilding(this.seed + i * 3 + j);   // different number per building
        pop();
      }
    }
    pop();

    if (this.isApple()) {
      // floating, spinning apple in the middle
      push();
      translate(x, -30 + sin(frameCount * 0.05) * 5, z);
      rotateY(frameCount * 0.02);
      Tile.drawApple();
      pop();
    }
  }

  isRoad(i, j) {
    const open = this.open;
    if (i === 0 && j === 0)  return open.includes(1);  // middle: road if any side is open
    if (i === 0 && j === -1) return open[0] === 1;     // N
    if (i === 1 && j === 0)  return open[1] === 1;     // E
    if (i === 0 && j === 1)  return open[2] === 1;     // S
    if (i === -1 && j === 0) return open[3] === 1;     // W
    return false;                                      // corners are always buildings
  }

  static drawRoad(i, j) {
    translate(0, -5, 0);
    fill(COLORS.road);
    box(CELL, 2, CELL);

    // yellow lane line on the arms
    fill(COLORS.line);
    translate(0, -1.5, 0);
    if (i === 0 && j !== 0) box(2, 1, CELL * 0.6);
    if (j === 0 && i !== 0) box(CELL * 0.6, 1, 2);
  }

  static drawBuilding(seed) {
    const h = 20 + noise(seed * 0.37) * 70; // height of building
    translate(0, -4 - h / 2, 0);
    // random color, but the same seed always gives the same pick,
    // so buildings don't flicker when draw() repeats every frame
    randomSeed(seed);
    fill(random(COLORS.building));
    box(CELL - 8, h, CELL - 8);
  }

  static drawApple() {
    fill(COLORS.apple);
    sphere(12);
    fill(COLORS.stem);                  // stem
    translate(0, -14, 0);
    cylinder(1.5, 8);
    fill(COLORS.leaf);                  // leaf
    translate(5, 0, 0);
    rotateZ(0.6);
    ellipsoid(5, 2, 3);
  }
}
