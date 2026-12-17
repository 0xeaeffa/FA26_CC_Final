// The guest player's sketch. Placeholder for now: same contract as host.js
// (script.js installs these hooks as p5's globals once the game starts).

const GuestSketch = (() => {
  function setup() {
    createCanvas(windowWidth, windowHeight, WEBGL);
  }


  function draw() {
    background(COLORS.background);
    // TODO: guest view
  }


  function windowResized() {
    resizeCanvas(windowWidth, windowHeight);
  }


  return { setup, draw, windowResized };
})();
