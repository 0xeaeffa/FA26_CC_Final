// all the sound for the project: background music and tile sounds.
// uses the p5.sound library (loaded in index.html before this file)

// background music (browsers only allow sound after the user clicks once)
let music;
let musicWanted = false;   // true from the first click until stopMusic(): decides whether music may play
const MUSIC_VOLUME = 0.1;

// one of these plays at random when a tile is picked up or put down
const TILE_SOUND_FILES = [
  'assets/audio/tilesound_1.mp3',
  'assets/audio/tilesound_2.mp3',
  'assets/audio/tilesound_3.mp3',
  'assets/audio/tilesound_4.mp3',
  'assets/audio/tilesound_5.mp3',
  'assets/audio/tilesound_6.mp3',
];
const TILE_SOUND_VOLUME = 0.4;
let tileSounds = [];

// plays (first 5 seconds only) when the worm reaches the apple
let appleBite;
const APPLE_BITE_SECONDS = 5;
const APPLE_BITE_VOLUME = 0.6;

// plays when the bird catches the worm
let birdSound;
const BIRD_SOUND_VOLUME = 0.6;

// plays when either player wins
let victorySound;
const VICTORY_SOUND_VOLUME = 0.1;

let playingEffects = [];   // effect sounds playing right now, so stopEffects() can cut them off

let soundsRequested = false;   // loadSounds() already ran, so a second call does nothing


// load every sound with p5.sound. Sounds are decoded into memory,
// so they play right away when clicked
// each file loads on its own, so one that fails can't hold up the others
function loadSounds() {
  if (soundsRequested) return;   // already loaded (or loading) from an earlier game
  soundsRequested = true;

  for (const file of TILE_SOUND_FILES) {
    loadSound(file).then((sound) => {
      setVolume(sound, TILE_SOUND_VOLUME);
      sound.file = file;   // remembered so we can log which one plays
      sound.startAt = findSoundStart(sound.node.buffer.get());
      tileSounds.push(sound);
      console.log('loaded', file);
    });
  }

  // end-of-game sounds (file names must not contain spaces: p5.sound can't load those)
  loadEffect('assets/audio/apple_bite1.m4a', APPLE_BITE_VOLUME, (s) => appleBite = s);
  loadEffect('assets/audio/bird-sound.mp3', BIRD_SOUND_VOLUME, (s) => birdSound = s);
  loadEffect('assets/audio/victory-sound-nyc.mp3', VICTORY_SOUND_VOLUME, (s) => victorySound = s);

  loadSound('assets/audio/background.m4a').then((sound) => {
    music = sound;
    setVolume(music, MUSIC_VOLUME);
    music.loop();
    console.log('loaded background music');
    // if the user already clicked while it was loading, start it now
    if (musicWanted) startMusic();
  });
}


// load one sound effect, set its volume, and hand it to `store` once it's ready
function loadEffect(file, volume, store) {
  loadSound(file).then((sound) => {
    setVolume(sound, volume);
    sound.file = file;
    sound.startAt = findSoundStart(sound.node.buffer.get());   // skip silence at the start
    store(sound);
    console.log('loaded', file);
  }).catch((err) => console.error('could not load', file, err));
}


// the tile sound files begin with 0.3-0.7 s of silence: find, in seconds,
// where the sound really starts (the first sample above 5% of the loudest one)
function findSoundStart(buffer) {
  const samples = buffer.getChannelData(0);
  let peak = 0;
  for (const v of samples) peak = max(peak, abs(v));
  const first = samples.findIndex((v) => abs(v) > peak * 0.05);
  // start a hair early so the very beginning of the sound isn't clipped
  return max(0, first / buffer.sampleRate - 0.02);
}


// volume from 0 (silent) to 1 (full)
function setVolume(sound, volume) {
  sound.output.gain.value = volume;
}


// start the background music on the first click, then keep it looping
function startMusic() {
  musicWanted = true;
  userStartAudio();   // browsers keep sound off until the first click
  if (music && !music.isPlaying()) music.play();
}


// stop the music (when a game ends); the next click starts it again
function stopMusic() {
  musicWanted = false;
  if (music && music.isPlaying()) music.stop();
}


// play one random tile sound from the start
function playTileSound() {
  // Math.random, not p5's random(): tiles.js calls randomSeed() every frame,
  // which would make random() give the same pick each time
  const sound = tileSounds[Math.floor(Math.random() * tileSounds.length)];
  if (!sound) return;   // still loading
  console.log('playing', sound.file);

  // play the loaded audio straight through the browser instead of sound.play():
  // p5.sound's play() waits 0.1 s before starting, which you can hear as a delay
  const ctx = getAudioContext();
  const source = ctx.createBufferSource();
  source.buffer = sound.node.buffer.get();
  source.connect(sound.output);   // goes through the sound's volume
  source.start(0, sound.startAt);   // skip the silence at the start of the file
}



// play a loaded sound effect once, from where the sound begins.
// seconds: how long to play (leave out to play to the end)
function playEffect(sound, seconds) {
  if (!sound) return;   // still loading (or failed: see the console)
  console.log('playing', sound.file);
  // same direct playback as playTileSound (no 0.1 s p5.sound delay)
  const ctx = getAudioContext();
  const source = ctx.createBufferSource();
  source.buffer = sound.node.buffer.get();
  source.connect(sound.output);   // goes through the sound's volume
  source.start(0, sound.startAt, seconds);
  playingEffects.push(source);
  source.onended = () => playingEffects = playingEffects.filter((s) => s !== source);
}


// stop every effect sound that is still playing (when a round ends or restarts)
function stopEffects() {
  playingEffects.forEach((source) => source.stop());
  playingEffects = [];
}

// the worm reached the apple: the first 5 seconds of the bite
function playAppleBite() { playEffect(appleBite, APPLE_BITE_SECONDS); }

// the bird caught the worm
function playBirdSound() { playEffect(birdSound); }

// either player won
function playVictorySound() { playEffect(victorySound); }
