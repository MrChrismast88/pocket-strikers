// Pocket Strikers — entry point. Runs the match loop, wires input, sound and
// rendering together, and drives the screenshot presets (?shot=start|play|
// goal|end) the maker uses to capture the game. A preset is a scripted state
// of the real match, drawn by the same renderer as live play.
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { Match } from './match.js';
import { Renderer } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const sounds = new SoundBank();
const match = new Match(20261208);
const renderer = new Renderer(canvas);

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const seedParam = Number(params.get('seed'));
if (Number.isFinite(seedParam) && seedParam > 0) {
  // A fresh match from the requested seed keeps a shot reproducible.
  match.rand = (await import('./rng.js')).mulberry32(seedParam);
}

// Mute toggle lives on the page as well as in the game.
window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'm') sounds.toggleMute();
});

let lastTime = performance.now();
let shotReadyFrames = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  match.update(dt, input, sounds);
  renderer.draw(match, now / 1000);
  input.endFrame();

  if (shotMode) {
    // Let the scripted state settle for a few frames, then report ready.
    shotReadyFrames += 1;
    if (shotReadyFrames >= 5) {
      window.__shotReady = true;
      window.__shotState = {
        shot: shotMode,
        state: match.state,
        score: `${match.score.home}:${match.score.away}`,
        clock: match.clockText,
      };
      return; // freeze on the captured frame
    }
  }
  requestAnimationFrame(frame);
}

if (shotMode) {
  match.applyShotPreset(shotMode);
  // A frozen frame: draw once through the normal loop so __shotReady fires.
  requestAnimationFrame(frame);
} else {
  requestAnimationFrame(frame);
}

// Expose the match for the play-test harness (debugging only).
window.__match = match;
