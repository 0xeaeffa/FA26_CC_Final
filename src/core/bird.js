// ================= the Bird class =================
// Player 2's character: one picture (assets/bird.png) that always sways a
// little, and glides toward a target (the guest's index finger, see guest.js).
// With no target it stays where it is, still swaying.
//
// Like Worm, the bird lives on a flat (x, y) plane and draws itself in 2D;
// a 3D sketch replaces `place` to put it into its world (see View.makeBird).

class Bird {
  static SWAY_HZ = 0.6;        // sways back and forth this many times a second
  static SWAY_ANGLE = 0.12;    // how far it tilts each way, in radians
  static BOB = 0.06;           // how far it bobs up and down, as a share of its size
  static TURN_SPEED = 0.5;     // only flips to face the other way above this speed (units/s)
  static ARC_STEP = 0.08;      // the way around the off-limits area is drawn as lines this many radians long

  static image = null;         // filled by Bird.loadImage()


  // load the picture once, before making any birds:  await Bird.loadImage();
  static async loadImage(file = 'assets/bird.png') {
    if (!Bird.image) Bird.image = await loadImage(file);
  }


  // x, y   = where it starts
  // size   = how wide the picture is drawn (the height follows the picture)
  // follow = tracking speed: the share (0 to 1) of the way to the target
  //          it covers every 1/30 s. Small = slow and floaty, 1 = sticks to it
  // avoid  = a round area the bird can't enter, { x, y, r }, or null.
  //          A target inside it is moved to its edge, and a trip across it
  //          goes the shorter way around the edge instead
  constructor(x, y, { size = 100, follow = 0.04, avoid = null } = {}) {
    this.x = x;
    this.y = y;
    this.size = size;
    this.follow = follow;
    this.avoid = avoid;
    this.target = null;   // { x, y } to glide toward, or null to stay in place
    this.facing = -1;     // -1 = left (the picture faces left), 1 = right
    this.time = 0;        // seconds alive, drives the sway

    this.place = (x, y) => translate(x, y);
  }


  // where to go: { x, y }, or null to stay in place
  aim(target) {
    this.target = target;
  }


  update() {
    const dt = deltaTime / 1000;
    this.time += dt;
    this.keepOut();
    if (!this.target) return;

    // the same easing as lerp(pos, target, follow) every 1/30 s, but it
    // moves the same at any frame rate: every update it covers a share k
    // of the way left to the target. That way is a route (a straight line,
    // or around the off-limits area), so walk k of its length along it
    const k = 1 - Math.pow(1 - this.follow, dt * 30);
    const route = this.routeTo(this.target);
    let left = k * Bird.routeLength(route);

    const fromX = this.x;
    this.x = route[route.length - 1].x;   // (unless it runs out of route first, below)
    this.y = route[route.length - 1].y;
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i];
      const b = route[i + 1];
      const len = dist(a.x, a.y, b.x, b.y);
      if (left <= len) {
        const t = len === 0 ? 0 : left / len;
        this.x = a.x + (b.x - a.x) * t;
        this.y = a.y + (b.y - a.y) * t;
        break;
      }
      left -= len;
    }

    // face the way it's flying (not when it's just hovering on the spot)
    const dx = this.x - fromX;
    if (dt > 0 && Math.abs(dx) / dt > Bird.TURN_SPEED) this.facing = Math.sign(dx);
  }


  // ---- the off-limits area ----

  // a point inside the area is moved out to its edge
  keepOut() {
    if (!this.avoid) return;
    const p = this.outside(this);
    this.x = p.x;
    this.y = p.y;
  }


  // the nearest point that is not inside the area (the point itself if it is outside)
  outside(p) {
    const { x, y, r } = this.avoid;
    const d = dist(p.x, p.y, x, y);
    if (d >= r) return { x: p.x, y: p.y };
    if (d === 0) return { x: x + r, y };   // dead center: any way out will do
    return { x: x + (p.x - x) / d * r, y: y + (p.y - y) / d * r };
  }


  // the points the bird flies through to get from where it is to `target`:
  // [here, ..., target]. Straight, unless that cuts across the off-limits
  // area; then it is the shortest way around: a straight line to the edge
  // (along the tangent), around the edge, and a straight line off it again
  routeTo(target) {
    const here = { x: this.x, y: this.y };
    if (!this.avoid) return [here, target];

    const { x: cx, y: cy, r } = this.avoid;
    const to = this.outside(target);
    if (Bird.distToSegment(cx, cy, here, to) >= r - 0.001) return [here, to];

    // polar angle of each end around the area's center, and how far the
    // tangent touches the edge from it (angle between the end and the touch point)
    const dHere = Math.max(dist(here.x, here.y, cx, cy), r);
    const dTo = Math.max(dist(to.x, to.y, cx, cy), r);
    const a = Math.atan2(here.y - cy, here.x - cx);
    const b = Math.atan2(to.y - cy, to.x - cx);
    const offHere = Math.acos(r / dHere);
    const offTo = Math.acos(r / dTo);
    const straight = Math.sqrt(dHere * dHere - r * r) + Math.sqrt(dTo * dTo - r * r);

    // around one way (+1: angle increasing) or the other (-1): leave `here`
    // at angle a + s * offHere, come back off the edge at b - s * offTo
    const wrap = (angle) => ((angle % TWO_PI) + TWO_PI) % TWO_PI;
    const way = (s) => {
      const start = a + s * offHere;
      const sweep = wrap(s * (b - s * offTo - start));
      return { s, start, sweep, length: straight + r * sweep };
    };
    const ccw = way(1);
    const cw = way(-1);
    const best = ccw.length <= cw.length ? ccw : cw;

    const edge = (angle) => ({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
    const route = [here, edge(best.start)];
    const steps = Math.ceil(best.sweep / Bird.ARC_STEP);
    for (let i = 1; i <= steps; i++) {
      route.push(edge(best.start + best.s * best.sweep * i / steps));
    }
    route.push(to);
    return route;
  }


  static routeLength(route) {
    let length = 0;
    for (let i = 0; i < route.length - 1; i++) {
      length += dist(route[i].x, route[i].y, route[i + 1].x, route[i + 1].y);
    }
    return length;
  }


  // how far the point (px, py) is from the segment a-b
  static distToSegment(px, py, a, b) {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby;
    const t = len2 === 0 ? 0 : constrain(((px - a.x) * abx + (py - a.y) * aby) / len2, 0, 1);
    return dist(px, py, a.x + abx * t, a.y + aby * t);
  }


  draw() {
    const img = Bird.image;
    if (!img) return;
    const h = this.size * img.height / img.width;
    const wave = Math.sin(this.time * Bird.SWAY_HZ * TWO_PI);

    push();
    this.place(this.x, this.y);
    translate(0, wave * Bird.BOB * this.size);     // bob up and down
    rotate(wave * Bird.SWAY_ANGLE);                // tilt side to side
    if (this.facing === 1) scale(-1, 1);           // the picture faces left
    imageMode(CENTER);
    image(img, 0, 0, this.size, h);
    pop();
  }
}
