// Entry point: the lobby and the hand-off to the host / guest sketches.
//
// p5 does not start on its own (no global setup/draw exists). When both
// players are connected, startGame() installs the chosen sketch's hooks as
// p5's globals and calls `new p5()`; endGame() tears it down again.

const SKETCHES = { host: HostSketch, guest: GuestSketch };

let game = null;           // the running p5 instance, or null
let installedGlobals = [];   // names we put on window, so endGame can remove them

const lobby = document.getElementById('lobby');
const statusEl = document.getElementById('lobby-status');
const joinCodeInput = document.getElementById('join-code');


// <---- starting / stopping a sketch ---->

function startGame(role) {
  if (game) return;

  const sketch = SKETCHES[role];
  Object.assign(window, sketch); // mf sketch returns the p5 functions that are supposed to be global. attach them to the global window with the assign fn 
  installedGlobals = Object.keys(sketch); // i think this is like a list[str] of the function names

  lobby.hidden = true;
  game = new p5();
}

function endGame(message = '') {
  if (game) {
    game.remove();
    game = null;
  }
  installedGlobals.forEach((name) => delete window[name]);
  installedGlobals = [];
  stopMusic();
  Net.leave();
  Net.clearHandlers();

  bindNetwork();
  lobby.hidden = false;
  setStatus(message);
}

function setStatus(text) {
  statusEl.textContent = text;
}


// ================= lobby buttons =================

document.getElementById('btn-host').onclick = () => {
  setStatus('Opening a room...');
  Net.host();
};
document.getElementById('btn-join').onclick = () => {
  const code = joinCodeInput.value.trim();
  if (!code) return setStatus('Enter a room code first');
  setStatus('Joining...');
  Net.join(code);
};

// no network option (i think will be deprecated soonb)
// document.getElementById('btn-solo').onclick = () => startGame('host');

function bindNetwork() {
  Net.on('hosted', (m) => setStatus(`Room code: ${m.code}. Waiting for a player...`));
  Net.on('peer_joined', () => {
    Net.send('start');
    startGame('host');
  });

  Net.on('joined', () => setStatus('Joined! Waiting for the host to start...'));
  Net.on('start', () => startGame('guest'));

  // errors / the other side leaving
  Net.on('join_error', (m) => endGame(m.reason));
  Net.on('server_error', () => endGame('Could not reach the server'));
  Net.on('disconnected', () => endGame('Disconnected'));
}

bindNetwork();
