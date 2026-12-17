// ================= the Apple animation =================
// The apple in the middle tile: a 90-frame PNG sequence
// (assets/apple/apple_0001.png ... apple_0090.png) that loops, floating and
// bobbing above the crossroads. Tile.draw() calls Apple.draw() for apple tiles.

const Apple = {
  FRAMES: 90,            // how many pictures in the sequence
  FPS: 30,               // how fast it plays (90 frames at 30 fps = a 3 s loop)
  SIZE: TILE * 0.8,      // how wide it is drawn (the height follows the picture)
  LIFT: 30,              // how high above the ground it floats
  BOB: 5,                // how far it bobs up and down

  frames: [],            // filled by Apple.load()


  // load every frame once, before drawing:  await Apple.load();
  async load(folder = 'assets/apple/') {
    if (Apple.frames.length) return;
    const files = [];
    for (let i = 1; i <= Apple.FRAMES; i++) {
      files.push(loadImage(`${folder}apple_${String(i).padStart(4, '0')}.png`));
    }
    Apple.frames = await Promise.all(files);
  },


  // draw the apple above the tile centered at (x, z).
  // Time-based, so every apple (and both players' screens) shows the same frame
  draw(x, z) {
    if (!Apple.frames.length) return;
    const t = millis() / 1000;
    const img = Apple.frames[floor(t * Apple.FPS) % Apple.FRAMES];
    const h = Apple.SIZE * img.height / img.width;

    const gl = drawingContext;
    push();
    translate(x, -Apple.LIFT + sin(t * 1.5) * Apple.BOB, z);
    rotateX(atan2(View.CAMERA_HEIGHT, View.CAMERA_SOUTH));   // face the camera
    noLights();                  // a flat picture: lights would shade it
    gl.depthMask(false);         // still hidden behind things in front of it, but its
                                 // see-through corners don't cut holes in what comes after
    imageMode(CENTER);
    image(img, 0, 0, Apple.SIZE, h);
    gl.depthMask(true);
    pop();
  },
};
