// ================= the Worm class =================
// 5 segments: [head][body][body][body][tail], drawn from the sprites in assets/worm/.
// The worm only walks along x or y. The body follows the exact path the head
// took, so after a turn the segments go around the corner one by one.
//
// Screen directions (2D, y points down):
//   right / left -> "side" sprites (left is the side sprite mirrored)
//   down         -> "front" sprites (walking toward the viewer)
//   up           -> "back" sprites (the body has no back art, so it uses front)

class Worm {

  // <---- Default Worm Business (load that worm) ---->
  static PARTS = ['head', 'body', 'body', 'body', 'tail'];
  static DIRS = {
    right: { x: 1, y: 0 },
    left: { x: -1, y: 0 },
    down: { x: 0, y: 1 },
    up: { x: 0, y: -1 },
  };
  static OPPOSITE = { right: 'left', left: 'right', down: 'up', up: 'down' };

  static WALK_FPS = 5;
  static WALK_FRAMES = 3;

  static sprites = null;
  static async loadSprites(folder = 'assets/worm/') {
    if (Worm.sprites) return;

    const load = (file) => loadImage(folder + file);
    const frames = (name) =>
      Promise.all([1, 2, 3].map((i) => load(`${name}/${name}${i}.png`)));

    const [
      headSide,
      headFront,
      headBack,
      tailSide,
      tailFront,
      tailBack,
      bodySide,
      bodyFront,
    ] = await Promise.all([
      load('head-side.png'),
      load('head-front.png'),
      load('head-back.png'),
      load('tail-side.png'),
      load('tail-front.png'),
      load('tail-back.png'),
      frames('body-side'),
      frames('body-front'),
    ]);

    Worm.sprites = {
      head: { side: headSide, front: headFront, back: headBack },
      tail: { side: tailSide, front: tailFront, back: tailBack },
      body: { side: bodySide, front: bodyFront, back: bodyFront },
    };
  }


  constructor(x, y, { size = 40, speed = 180, dir = 'right' } = {}) {
    this.size = size;
    this.speed = speed;
    this.spacing = size * 0.45; // distance between segment centers (< size so they overlap)
    this.dir = dir;
    this.moving = false;
    this.walkTime = 0; // seconds spent walking, drives the walk cycle

    // moves the drawing to a segment's (x, y). The default is plain 2D; a 3D
    // sketch can replace it to put the worm into its world (see host.js)
    this.place = (x, y) => translate(x, y);

    const d = Worm.DIRS[dir];
    const length = this.spacing * (Worm.PARTS.length - 1);
    this.path = [
      { x, y },
      { x: x - d.x * length, y: y - d.y * length },
    ];
  }

  get head() {
    return this.path[0];
  }

  go(dir) {
    if (!Worm.DIRS[dir]) return;

    if (dir !== this.dir) {
      this.path.splice(1, 0, { x: this.head.x, y: this.head.y }); // remember the corner
      this.dir = dir;
    }
    this.moving = true;
  }

  stop() {
    this.moving = false;
  }

  // 180: walk back the way it came (the body follows through the turn)
  turnAround() {
    this.go(Worm.OPPOSITE[this.dir]);
  }

  // walk for one frame. maxStep caps the distance, so the head can stop
  // exactly on a point instead of overshooting it
  update(maxStep = Infinity) {
    if (!this.moving) return;
    const dt = deltaTime / 1000;
    const step = min(this.speed * dt, maxStep);
    const d = Worm.DIRS[this.dir];
    this.head.x += d.x * step;
    this.head.y += d.y * step;
    this.walkTime += dt;
    this.trimPath();
  }

  // drop corners the tail has already passed
  trimPath() {
    let left = this.spacing * (Worm.PARTS.length - 1);
    for (let i = 0; i < this.path.length - 1; i++) {
      const len = dist(
        this.path[i].x,
        this.path[i].y,
        this.path[i + 1].x,
        this.path[i + 1].y,
      );
      if (len >= left) {
        // the tail is on this stretch: end the path exactly at the tail
        const a = this.path[i];
        const b = this.path[i + 1];
        this.path[i + 1] = {
          x: a.x + (b.x - a.x) * (left / len),
          y: a.y + (b.y - a.y) * (left / len),
        };
        this.path.length = i + 2;
        return;
      }
      left -= len;
    }
  }

  // the point `d` pixels back along the path from the head, and which way
  // the worm is walking there: { x, y, dir }
  pointBack(d) {
    for (let i = 0; i < this.path.length - 1; i++) {
      const a = this.path[i];
      const b = this.path[i + 1];
      const len = dist(a.x, a.y, b.x, b.y);
      if (d <= len || i === this.path.length - 2) {
        const t = len === 0 ? 0 : d / len;
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          dir: Worm.dirName(a.x - b.x, a.y - b.y) || this.dir, // walking from b toward a
        };
      }
      d -= len;
    }
    return { x: this.head.x, y: this.head.y, dir: this.dir };
  }

  static dirName(dx, dy) {
    if (dx > 0) return 'right';
    if (dx < 0) return 'left';
    if (dy > 0) return 'down';
    if (dy < 0) return 'up';
    return null;
  }

  draw() {
    const segments = Worm.PARTS.map((part, i) => ({
      part,
      ...this.pointBack(i * this.spacing),
    }));

    if (this.dir !== 'up') segments.reverse();

    const frame = floor(this.walkTime * Worm.WALK_FPS) % Worm.WALK_FRAMES;
    for (const s of segments) this.drawSegment(s, frame);
  }

  drawSegment({ part, x, y, dir }, frame) {
    const view = dir === 'down' ? 'front' : dir === 'up' ? 'back' : 'side';
    let img = Worm.sprites[part][view];
    if (Array.isArray(img)) img = img[frame]; // body: pick the walk frame

    push();
    this.place(x, y);
    if (dir === 'left') scale(-1, 1); // the side art faces right
    imageMode(CENTER);
    image(img, 0, 0, this.size, this.size);
    pop();
  }
}
