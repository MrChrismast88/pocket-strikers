// Keyboard and mouse state for the match. The game reads this module, never
// the DOM directly, so a screenshot preset can drive the same code path with
// scripted input and the play-test can press keys without a real keyboard.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, clicked: false, down: false };
    this._canvas = canvas;
    this._onKeyDown = (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
        event.preventDefault();
      }
      this.keys.add(event.key.toLowerCase());
    };
    this._onKeyUp = (event) => this.keys.delete(event.key.toLowerCase());
    this._onMouseMove = (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = (event.clientX - rect.left) * (canvas.width / rect.width);
      this.mouse.y = (event.clientY - rect.top) * (canvas.height / rect.height);
    };
    this._onMouseDown = (event) => {
      this._onMouseMove(event);
      this.mouse.down = true;
      this.mouse.clicked = true;
    };
    this._onMouseUp = () => {
      this.mouse.down = false;
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    canvas.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
  }

  // Movement vector from WASD or the arrow keys, normalised.
  moveVector() {
    let x = 0;
    let y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.hypot(x, y);
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  sprinting() {
    return this.keys.has('shift');
  }

  // True once per physical press; the game consumes it.
  shootPressed() {
    return this._consume(' ') || this._consume('j');
  }

  passPressed() {
    return this._consume('x') || this._consume('k');
  }

  confirmPressed() {
    return this._consume('enter') || this.mouse.clicked;
  }

  restartPressed() {
    return this._consume('r');
  }

  pausePressed() {
    return this._consume('p');
  }

  _consume(key) {
    if (this.keys.has(key)) {
      this.keys.delete(key);
      return true;
    }
    return false;
  }

  // Called at the end of each frame: a click counts for one frame only.
  endFrame() {
    this.mouse.clicked = false;
  }
}
