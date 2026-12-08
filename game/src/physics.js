// Ball and player movement: acceleration, friction, trapping, kicking and
// the goal-line test. Nothing here knows about teams or the score; match.js
// owns the rules and calls into this module.
import { BALL, PITCH, PLAYER } from './config.js';
import { clamp, distance } from './rng.js';

export class Ball {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.lastTouch = null; // the player who last touched it
    this.spin = 0;
  }

  reset(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.lastTouch = null;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  kick(angle, power, player) {
    const speed = Math.min(power, BALL.maxSpeed);
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.lastTouch = player;
    this.spin = (Math.random() - 0.5) * 6;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Exponential friction so a hard shot still travels, then dies.
    const damp = Math.exp(-BALL.friction * dt);
    this.vx *= damp;
    this.vy *= damp;
    if (this.speed < 4) {
      this.vx = 0;
      this.vy = 0;
    }
    this.spin *= Math.exp(-2 * dt);
    // Bounce off the top and bottom boards; the ends are open goals.
    const top = PITCH.marginY + BALL.radius;
    const bottom = PITCH.marginY + PITCH.height - BALL.radius;
    if (this.y < top) {
      this.y = top;
      this.vy = Math.abs(this.vy) * 0.55;
    } else if (this.y > bottom) {
      this.y = bottom;
      this.vy = -Math.abs(this.vy) * 0.55;
    }
  }

  // Returns 'home' or 'away' when the ball fully crosses a goal line inside
  // the goal mouth, otherwise null. The caller owns the score.
  crossedGoalLine() {
    const left = PITCH.marginX;
    const right = PITCH.marginX + PITCH.width;
    const goalTop = PITCH.marginY + (PITCH.height - PITCH.goalWidth) / 2;
    const goalBottom = goalTop + PITCH.goalWidth;
    const insideMouth = this.y > goalTop + BALL.radius && this.y < goalBottom - BALL.radius;
    if (!insideMouth) return null;
    if (this.x < left - BALL.radius) return 'away'; // home's goal, away scores
    if (this.x > right + BALL.radius) return 'home';
    return null;
  }

  // Keep the ball on the pitch when it hits a post or the boards behind a goal.
  contain() {
    const left = PITCH.marginX;
    const right = PITCH.marginX + PITCH.width;
    const goalTop = PITCH.marginY + (PITCH.height - PITCH.goalWidth) / 2;
    const goalBottom = goalTop + PITCH.goalWidth;
    const inMouth = this.y > goalTop && this.y < goalBottom;
    if (!inMouth) {
      if (this.x < left + BALL.radius) {
        this.x = left + BALL.radius;
        this.vx = Math.abs(this.vx) * 0.5;
      } else if (this.x > right - BALL.radius) {
        this.x = right - BALL.radius;
        this.vx = -Math.abs(this.vx) * 0.5;
      }
    }
  }
}

export class Player {
  constructor(team, number, role, homeX, homeY) {
    this.team = team; // 'home' | 'away'
    this.number = number;
    this.role = role; // 'gk' | 'df' | 'mf' | 'fw'
    this.homeX = homeX;
    this.homeY = homeY;
    this.x = homeX;
    this.y = homeY;
    this.vx = 0;
    this.vy = 0;
    this.stamina = PLAYER.staminaMax;
    this.hasBall = false;
    this.facing = team === 'home' ? 0 : Math.PI;
    this.kickCooldown = 0;
    this.aiTimer = Math.random() * 0.12;
    this.aiTarget = null; // set by decide() on the first AI tick
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  get tired() {
    return this.stamina < 25;
  }

  resetToHome() {
    this.x = this.homeX;
    this.y = this.homeY;
    this.vx = 0;
    this.vy = 0;
    this.hasBall = false;
    this.stamina = PLAYER.staminaMax;
  }

  // Steer toward a point with acceleration; sprinting drains stamina.
  moveToward(tx, ty, dt, sprint) {
    const dx = tx - this.x;
    const dy = ty - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) {
      this.vx *= Math.exp(-8 * dt);
      this.vy *= Math.exp(-8 * dt);
      return;
    }
    const wantSprint = sprint && this.stamina > 1 && !this.tired;
    const topSpeed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (wantSprint) this.stamina = Math.max(0, this.stamina - PLAYER.sprintDrain * dt);
    else this.stamina = Math.min(PLAYER.staminaMax, this.stamina + PLAYER.staminaRegen * dt);
    const ax = (dx / dist) * PLAYER.accel;
    const ay = (dy / dist) * PLAYER.accel;
    this.vx += ax * dt;
    this.vy += ay * dt;
    const speed = this.speed;
    if (speed > topSpeed) {
      this.vx = (this.vx / speed) * topSpeed;
      this.vy = (this.vy / speed) * topSpeed;
    }
    this.facing = Math.atan2(this.vy, this.vx);
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.x = clamp(this.x, PITCH.marginX - 10, PITCH.marginX + PITCH.width + 10);
    this.y = clamp(this.y, PITCH.marginY - 10, PITCH.marginY + PITCH.height + 10);
    if (this.kickCooldown > 0) this.kickCooldown -= dt;
  }

  // The ball is close enough and slow enough to trap.
  canTrap(ball) {
    return (
      distance(this.x, this.y, ball.x, ball.y) < PLAYER.controlRadius + BALL.radius &&
      ball.speed < BALL.minControlSpeed
    );
  }

  // Push apart two overlapping players so the pack never stacks.
  static separate(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const min = PLAYER.radius * 2 - 2;
    if (dist > 0.01 && dist < min) {
      const push = (min - dist) / 2;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
}
