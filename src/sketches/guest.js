const GuestSketch = (() => {
  function _canvasSize() {
    return min(VIEW, windowWidth, windowHeight);
  }

  function setup() {
    createCanvas(_canvasSize(), _canvasSize(), WEBGL);
    setupCamera();
  }

  function draw() {
    background('#ff0000');
    // TODO: draw the grid the host sends (view only, the guest can't move tiles)
  }

  function windowResized() {
    resizeCanvas(_canvasSize(), _canvasSize());
    setupCamera();
  }

  function setupCamera() {
    // this references whatever was going on in player1 sketch i thonk
    const zoom = VIEW / width;
    ortho(
      (-width / 2) * zoom,
      (width / 2) * zoom,
      (-height / 2) * zoom,
      (height / 2) * zoom,
      -5000,
      5000,
    );
    camera(0, -1000, 200, 0, 0, 0, 0, 0, 1);
  }

  return { setup, draw, windowResized };
})();
