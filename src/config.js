const MQTT_URL = 'wss://broker.hivemq.com:8884/mqtt';
const TOPIC_BASE = 'FA26CCfinal-x7k2q9m4'; 


const TILE = 100;        // size of one tile
const CELL = TILE / 3;   // every tile is a 3x3 grid of cells
const SIZE = 11;          // the map is SIZE x SIZE tiles (use an odd number)
const MID  = Math.floor(SIZE / 2);   // middle row/col (5 when SIZE is 11), where the apple goes
const VIEW = SIZE * TILE * 1.1;      // side of the square the camera shows: the grid plus a 10% margin

const WORM_SIZE  = TILE * 0.4;
const WORM_SPEED = TILE * 0.8;

const BIRD_SIZE   = TILE * 1.6;
const BIRD_FOLLOW = 0.0066;
const BIRD_KEEPOUT = TILE * 2;

const CATCH_RADIUS = TILE * 0.4;     // the bird catches the worm when it is this close to any of its segments (on the map)


// const COLORS = {
//   background: '#315329',
//   ground:     '#8a8f7a',
//   road:       '#3b3b40',
//   line:       '#f2c94c',
//   building:   ['#d9c7a7', '#c98f6b', '#a7b8c9'],   // one is picked per building
//   apple:      '#d62828',
//   stem:       '#5a3a1e',
//   leaf:       '#4caf50',
// };

const COLORS = {
  background: '#fafafa',
  ground:     '#8a8f7a',
  road:       '#3b3b40',
  line:       '#f2c94c',
  building:   ['#e0e0e0', '#b3b3b3', '#8a8a8a'],
  apple:      '#d62828',
  stem:       '#5a3a1e',
  leaf:       '#4caf50',
};
