// The guest player's sketch: shows the host's game, but can't move any tiles.
// The guest flies the bird with their index finger (webcam + ml5 handPose)
// and sends its position to the host.
//
// The host runs everything (the grid, dragging, the worm's decisions) and
// sends it over Net (see "sharing with the guest" in host.js). This sketch
// only keeps a copy of that state and draws it with the same View as the host.
// Same contract as host.js: script.js installs the returned hooks once the
// game starts.

const GuestSketch = (() => {
  let grid = null;      // grid[row][col] = a Tile, from the host's 'sync'
  let held = null;      // { row, col } of the tile the host is carrying, or null
  let drag = null;      // the host's last 'drag': { x, z, spot }
  let air = null;       // where the carried tile is drawn, eased toward drag
  let worm = null;      // a copy of the host's worm

  // the bird, steered by the guest's index finger on camera
  let bird = null;
  let video = null;     // the webcam
  let hands = [];       // ml5 handPose results, updated by ml5 on its own
  let finger = null;    // { x, y } map position the index fingertip points at, or null

  const DRAG_EASE = 0.35;       // 'drag' only comes every few frames: glide toward it
  const BIRD_SYNC_FRAMES = 3;   // send the bird to the host every 3 frames


  function _canvasSize() {
    return min(VIEW, windowWidth, windowHeight);
  }


  async function setup() {
    listen();
    frameRate(30);
    createCanvas(_canvasSize(), _canvasSize(), WEBGL);
    View.setupCamera();

    loadSounds();   // in src/game/audio.js; not awaited

    await Promise.all([Worm.loadSprites(), Bird.loadImage()]);
    startHandTracking();   // not awaited: the hand model loads while the game runs

    Net.send('ready');   // ask the host for the game (it answers with 'sync')
  }


  function draw() {
    background(COLORS.background);
    if (!grid) return;   // waiting for the host's 'sync'

    View.lights();
    noStroke();

    // between the host's updates the worm keeps walking on its own;
    // like on the host, it waits while a tile is carried
    if (worm && !held) worm.update();
    steerBird();

    View.drawGrid(grid, held);
    View.drawFlat(worm);
    View.drawFlat(bird);
    drawFinger();
    drawCarried();
  }


  function windowResized() {
    resizeCanvas(_canvasSize(), _canvasSize());
    View.setupCamera();
  }


  // the guest can't move tiles; a click only starts the music
  function mousePressed() {
    startMusic();
  }


  function drawCarried() {
    if (!held || !drag) return;
    air = air
      ? { x: lerp(air.x, drag.x, DRAG_EASE), z: lerp(air.z, drag.z, DRAG_EASE) }
      : { x: drag.x, z: drag.z };
    if (drag.spot) View.drawOutline(drag.spot, '#ffd23f');
    View.drawCarried(grid[held.row][held.col], air.x, air.z);
  }


  // ================= the bird and hand tracking =================

  async function startHandTracking() {
    video = createCapture(VIDEO, { flipped: true });   // mirrored, so moving right goes right
    video.hide();
    const handPose = await ml5.handPose({ flipped: true });
    handPose.detectStart(video, (results) => {
      hands = results;
    });
  }


  // the map position the index fingertip points at, or null when there is
  // no hand or no fingertip. The whole camera picture covers the whole view
  function readFinger() {
    const hand = hands[0];   // just one hand
    const tip = hand && (hand.index_finger_tip || hand.keypoints[8]);
    const w = video && video.elt.videoWidth;
    const h = video && video.elt.videoHeight;
    if (!tip || !w || !h) return null;
    return {
      x: (tip.x / w - 0.5) * VIEW,
      y: (tip.y / h - 0.5) * VIEW,
    };
  }


  // glide toward the finger; with no finger the bird stays in place
  function steerBird() {
    if (!bird) return;
    finger = readFinger();
    bird.aim(finger);
    bird.update();
    if (frameCount % BIRD_SYNC_FRAMES === 0) Net.send('bird', { x: bird.x, y: bird.y });
  }


  // a small dot where the finger points, at the bird's height (guest only)
  function drawFinger() {
    if (!finger) return;
    push();
    translate(finger.x, -View.BIRD_LIFT, finger.y);
    fill('#ff0000');
    noStroke();
    sphere(6);
    pop();
  }


  // ================= messages from the host =================

  function listen() {
    Net.on('sync', (m) => {
      grid = m.grid.map((row) => row.map(Tile.from));
      held = m.held;
      if (m.worm) copyWorm(m.worm);

      // the host picks the bird's starting tile (opposite the worm's); after
      // that the guest's own finger moves it, so a later 'sync' leaves it alone
      if (m.bird && !bird) bird = View.makeBird(m.bird.x, m.bird.y);
    });

    Net.on('grab', (m) => {
      held = { row: m.row, col: m.col };
      drag = null;
      air = null;
      playTileSound();
    });

    Net.on('drag', (m) => {
      drag = m;
    });

    Net.on('tile_move', (m) => {
      if (!grid) return;
      if (m.to) {
        const carried = grid[m.from.row][m.from.col];
        grid[m.from.row][m.from.col] = grid[m.to.row][m.to.col];
        grid[m.to.row][m.to.col] = carried;
      }
      held = null;
      drag = null;
      air = null;
      playTileSound();
    });

    Net.on('worm_turn', copyWorm);
    Net.on('worm_pos', copyWorm);
  }


  // take over the host's worm: its path (head + corners), direction and
  // whether it is walking
  function copyWorm({ path, dir, moving }) {
    if (!worm) worm = View.makeWorm(path[0].x, path[0].y, dir);
    worm.path = path;
    worm.dir = dir;
    worm.moving = moving;
  }


  return { setup, draw, windowResized, mousePressed };
})();
