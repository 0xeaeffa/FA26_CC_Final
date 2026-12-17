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

  static image = null;         // filled by Bird.loadImage()


  // load the picture once, before making any birds:  await Bird.loadImage();
  static async loadImage(file = 'assets/bird.png') {
    if (!Bird.image) Bird.image = await loadImage(file);
  }


  // x, y   = where it starts
  // size   = how wide the picture is drawn (the height follows the picture)
  // follow = tracking speed: the share (0 to 1) of the distance to the target
  //          it covers every 1/30 s. Small = slow and floaty, 1 = sticks to it
  constructor(x, y, { size = 100, follow = 0.04 } = {}) {
    this.x = x;
    this.y = y;
    this.size = size;
    this.follow = follow;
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
    if (!this.target) return;

    // the same easing as lerp(pos, target, follow) every 1/30 s,
    // but it moves the same at any frame rate
    const k = 1 - Math.pow(1 - this.follow, dt * 30);
    const dx = (this.target.x - this.x) * k;
    const dy = (this.target.y - this.y) * k;
    this.x += dx;
    this.y += dy;

    // face the way it's flying (not when it's just hovering on the spot)
    if (dt > 0 && Math.abs(dx) / dt > Bird.TURN_SPEED) this.facing = Math.sign(dx);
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
