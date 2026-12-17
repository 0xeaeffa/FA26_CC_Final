// Entry point: the lobby and the hand-off to the host / guest sketches.
//
// p5 does not start on its own (no global setup/draw exists). When both
// players are connected, startGame() installs the chosen sketch's hooks as
// p5's globals and calls `new p5()`; endGame() tears it down again.

// each call makes a fresh sketch: { hooks: { setup, draw, ... }, teardown? }
const SKETCHES = { host: HostSketch, guest: GuestSketch };

let game = null;           // the running p5 instance, or null
let sketch = null;         // the running sketch (its hooks and teardown), or null
let myRole = null;         // 'host' | 'guest' while in a game
let installedGlobals = [];   // names we put on window, so endGame can remove them
let removing = null;       // the last game.remove(), while it is still finishing

const lobby = document.getElementById('lobby');
const statusEl = document.getElementById('lobby-status');
const joinCodeInput = document.getElementById('join-code');

const endscreen = document.getElementById('endscreen');
const endTitle = document.getElementById('end-title');
const endReason = document.getElementById('end-reason');
const endStatus = document.getElementById('end-status');
const rematchButton = document.getElementById('btn-rematch');
let rematch = { me: false, them: false };   // who has pressed "Play again"


// <---- starting / stopping a sketch ---->

async function startGame(role) {
  if (sketch) return;   // already running (or starting)

  myRole = role;
  const mine = SKETCHES[role]();   // a brand-new game: new grid, worm, bird...
  sketch = mine;
  lobby.hidden = true;

  // p5's remove() is async: it finishes cleaning up a moment later and THEN
  // deletes all of p5's globals (frameRate, createCanvas...) from window.
  // Starting the next p5 before that would have its globals deleted under it
  await removing;
  if (sketch !== mine) return;   // the game was stopped while we waited

  Object.assign(window, sketch.hooks); // mf sketch returns the p5 functions that are supposed to be global. attach them to the global window with the assign fn
  installedGlobals = Object.keys(sketch.hooks); // i think this is like a list[str] of the function names

  game = new p5();
}

// take the running sketch down, but stay connected (used by rematch and endGame)
function stopSketch() {
  if (sketch && sketch.teardown) sketch.teardown();
  sketch = null;
  if (game) {
    removing = game.remove();   // startGame waits for this before the next p5
    game = null;
  }
  installedGlobals.forEach((name) => delete window[name]);
  installedGlobals = [];
  stopEffects();   // end-of-game sounds don't carry over into the next round

  // the sketch's message handlers go with it; the ones below come back
  Net.clearHandlers();
  bindNetwork();
  endscreen.hidden = true;
}

function endGame(message = '') {
  stopSketch();
  stopMusic();
  Net.leave();
  myRole = null;

  lobby.hidden = false;
  setStatus(message);
}

function setStatus(text) {
  statusEl.textContent = text;
}


// ================= lobby =================

// the apple animation behind the lobby, paused while the lobby is hidden
Apple.playIn(document.getElementById('lobby-apple'), () => !lobby.hidden);


document.getElementById('btn-host').onclick = () => {
  setStatus('Opening a room...');
  Net.host();
};
document.getElementById('btn-join').onclick = () => {
  // (not called `code`: p5 has a code() function and warns about the name)
  const roomCode = joinCodeInput.value.trim();
  if (!roomCode) return setStatus('Enter a room code first');
  setStatus('Joining...');
  Net.join(roomCode);
};

// no network option (i think will be deprecated soonb)
// document.getElementById('btn-solo').onclick = () => startGame('host');


// ================= end screen and rematch =================
// The host decides how the game ends (host.js calls showEndScreen and sends
// 'gameover' to the guest). The host plays for the worm, the guest for the bird.
// "Play again" sends 'rematch'; a new game starts once BOTH players pressed it.

function showEndScreen(winner) {
  if (!game || !endscreen.hidden) return;
  const iWon = (winner === 'worm') === (myRole === 'host');
  stopMusic();   // the round is over: no more background music
  if (winner === 'worm') playAppleBite();
  else playBirdSound();
  if (iWon) playVictorySound();   // only the winner hears it
  endTitle.textContent = iWon ? 'THE. BIG. APPLE.' : 'Rats!';
  endReason.textContent = winner === 'worm'
    ? 'worm eat apple.'
    : 'bird eat worm.';

  rematch = { me: false, them: false };
  rematchButton.disabled = false;
  endStatus.textContent = '';
  endscreen.hidden = false;
}

rematchButton.onclick = () => {
  rematch.me = true;
  rematchButton.disabled = true;
  endStatus.textContent = 'Waiting for the other player...';
  Net.send('rematch');
  restartIfBothReady();
};

function onRematch() {
  rematch.them = true;
  if (!rematch.me) endStatus.textContent = 'The other player wants to play again!';
  restartIfBothReady();
}

function restartIfBothReady() {
  if (!rematch.me || !rematch.them) return;
  const role = myRole;
  stopSketch();
  startGame(role);
}

function bindNetwork() {
  Net.on('hosted', (m) => setStatus(`Room code: ${m.code}. Waiting for a player...`));
  Net.on('peer_joined', () => {
    Net.send('start');
    startGame('host');
  });

  Net.on('joined', () => setStatus('Joined! Waiting for the host to start...'));
  Net.on('start', () => startGame('guest'));

  // the end of a game (guest: the host decided it) and rematches
  Net.on('gameover', (m) => showEndScreen(m.winner));
  Net.on('rematch', onRematch);

  // errors / the other side leaving
  Net.on('join_error', (m) => endGame(m.reason));
  Net.on('server_error', () => endGame('Could not reach the server'));
  Net.on('disconnected', () => endGame('Disconnected'));
}

bindNetwork();
