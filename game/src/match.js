// Match flow: teams, kickoff, goals, the clock and the end of the match.
// Owns the score, the state machine (title -> countdown -> play -> goal ->
// kickoff -> fulltime) and the human-controlled player. Physics and AI live
// in their own modules; this one wires them together each frame.
import { AI, BALL, MATCH_MINUTES, MATCH_SECONDS, PITCH, PLAYER, TEAMS } from './config.js';
import { Ball, Player } from './physics.js';
import { clearanceKick, closestToBall, decide, goalCentre, ownGoalCentre } from './ai.js';
import { clamp, distance, mulberry32 } from './rng.js';

const CENTRE = { x: PITCH.marginX + PITCH.width / 2, y: PITCH.marginY + PITCH.height / 2 };

// Starting spots: goalkeeper, two defenders, one midfielder, one forward.
function lineup(team) {
  const dir = TEAMS[team].attackRight ? 1 : -1;
  const gx = PITCH.marginX + (dir === 1 ? 36 : PITCH.width - 36);
  const spots = [
    { role: 'gk', x: gx, y: CENTRE.y },
    { role: 'df', x: CENTRE.x - dir * 300, y: CENTRE.y - 170 },
    { role: 'df', x: CENTRE.x - dir * 300, y: CENTRE.y + 170 },
    { role: 'mf', x: CENTRE.x - dir * 120, y: CENTRE.y },
    { role: 'fw', x: CENTRE.x + dir * 120, y: CENTRE.y - 60 },
  ];
  return spots.map((s, i) => new Player(team, i + 1, s.role, s.x, s.y));
}

export class Match {
  constructor(seed = 20261208) {
    this.rand = mulberry32(seed);
    this.ball = new Ball();
    this.home = lineup('home');
    this.away = lineup('away');
    this.players = [...this.home, ...this.away];
    this.score = { home: 0, away: 0 };
    this.state = 'title'; // title | countdown | play | goal | fulltime | paused
    this.stateTime = 0;
    this.elapsed = 0; // real seconds of play
    this.countdown = 3;
    this.goalScorer = null;
    this.goalFlash = 0;
    this.crowdExcitement = 0;
    this.controlled = this.home.find((p) => p.role === 'mf');
    this.lastEvent = 'Welcome to Pocket Strikers';
    this.shotMode = null;
    this.ball.reset(CENTRE.x, CENTRE.y);
  }

  get allPlayers() {
    return this.players;
  }

  get clockMinutes() {
    return Math.floor((this.elapsed / MATCH_SECONDS) * MATCH_MINUTES);
  }

  get clockText() {
    const total = this.clockMinutes;
    return `${String(total).padStart(2, '0')}:00`;
  }

  get matchOver() {
    return this.state === 'fulltime';
  }

  // --- state changes -------------------------------------------------
  startMatch() {
    this.state = 'countdown';
    this.stateTime = 0;
    this.countdown = 3;
    this.lastEvent = 'Kick-off!';
  }

  kickoff(kickingTeam) {
    for (const p of this.players) p.resetToHome();
    this.ball.reset(CENTRE.x, CENTRE.y);
    const kicker = (kickingTeam === 'home' ? this.home : this.away).find((p) => p.role === 'fw');
    kicker.x = CENTRE.x - (TEAMS[kickingTeam].attackRight ? 24 : -24);
    kicker.y = CENTRE.y;
    this.ball.lastTouch = kicker;
    kicker.hasBall = true;
    this.state = 'countdown';
    this.stateTime = 0;
    this.countdown = 3;
  }

  _goal(scoringTeam) {
    this.score[scoringTeam] += 1;
    this.goalScorer = scoringTeam;
    this.state = 'goal';
    this.stateTime = 0;
    this.goalFlash = 1;
    this.crowdExcitement = 1;
    const name = TEAMS[scoringTeam].name;
    this.lastEvent = `GOAL! ${name} score — ${this.score.home} : ${this.score.away}`;
    return scoringTeam;
  }

  _fullTime() {
    this.state = 'fulltime';
    this.stateTime = 0;
    const winner =
      this.score.home === this.score.away
        ? 'It ends level'
        : `${TEAMS[this.score.home > this.score.away ? 'home' : 'away'].name} win it`;
    this.lastEvent = `Full time — ${winner} ${this.score.home} : ${this.score.away}`;
  }

  restart() {
    this.score = { home: 0, away: 0 };
    this.elapsed = 0;
    this.crowdExcitement = 0;
    this.kickoff('home');
  }

  // --- per-frame update ----------------------------------------------
  update(dt, input, sounds) {
    this.stateTime += dt;
    this.goalFlash = Math.max(0, this.goalFlash - dt * 0.45);
    this.crowdExcitement = Math.max(0, this.crowdExcitement - dt * 0.12);

    if (this.state === 'title') {
      this._idleScene(dt);
      if (input.confirmPressed()) {
        sounds.unlock();
        this.startMatch();
        sounds.whistle();
      }
      return;
    }

    if (this.state === 'paused') {
      if (input.pausePressed() || input.confirmPressed()) this.state = 'play';
      return;
    }

    if (this.state === 'countdown') {
      this.countdown = Math.max(0, 3 - Math.floor(this.stateTime * 1.4));
      if (this.stateTime > 2.2) {
        this.state = 'play';
        this.stateTime = 0;
      }
      return;
    }

    if (this.state === 'goal') {
      this.ball.update(dt * 0.2);
      if (this.stateTime > 2.6) {
        if (this.elapsed >= MATCH_SECONDS) this._fullTime();
        else this.kickoff(this.goalScorer === 'home' ? 'away' : 'home');
      }
      return;
    }

    if (this.state === 'fulltime') {
      this._idleScene(dt);
      if (input.restartPressed() || input.confirmPressed()) this.restart();
      return;
    }

    // --- state === 'play' ---
    if (input.pausePressed()) {
      this.state = 'paused';
      return;
    }
    this.elapsed += dt;
    if (this.elapsed >= MATCH_SECONDS) {
      this.elapsed = MATCH_SECONDS;
      this._fullTime();
      sounds.whistle(true);
      return;
    }

    this._switchControlIfNeeded();
    this._updatePlayers(dt, input, sounds);
    this._separatePlayers();
    this.ball.update(dt);
    this.ball.contain();
    const scorer = this.ball.crossedGoalLine();
    if (scorer) {
      this._goal(scorer);
      sounds.goalCheer();
      sounds.whistle();
    }
  }

  _idleScene(dt) {
    // Gentle drift on the title / full-time screens so the pitch feels alive.
    for (const p of this.players) {
      p.x = p.homeX + Math.sin(this.stateTime * 0.7 + p.number) * 6;
      p.y = p.homeY + Math.cos(this.stateTime * 0.5 + p.number * 2) * 6;
    }
    this.ball.x = CENTRE.x + Math.sin(this.stateTime * 0.4) * 10;
    this.ball.y = CENTRE.y + Math.cos(this.stateTime * 0.3) * 10;
  }

  // The human always controls the closest home outfielder to the ball, so a
  // pass or a tackle never leaves them stranded on the wrong side.
  _switchControlIfNeeded() {
    const { player } = closestToBall(this.home, this.ball);
    if (player && player !== this.controlled) {
      this.controlled = player;
    }
  }

  _updatePlayers(dt, input, sounds) {
    // Goalkeeper save: a fast ball inside the keeper's reach, travelling
    // toward their goal, is parried away instead of flying straight in.
    for (const p of this.players) {
      if (p.role !== 'gk' || p.kickCooldown > 0) continue;
      const d = distance(p.x, p.y, this.ball.x, this.ball.y);
      if (d > PLAYER.radius + BALL.radius + 16 || this.ball.speed <= BALL.minControlSpeed) continue;
      if (this.ball.speed > 720) continue; // a rocket beats the keeper
      const ownGoal = ownGoalCentre(p.team);
      const towardGoal = TEAMS[p.team].attackRight
        ? this.ball.vx > 40
        : this.ball.vx < -40;
      if (!towardGoal) continue;
      const angle =
        Math.atan2(this.ball.y - ownGoal.y, this.ball.x - ownGoal.x) + (this.rand() - 0.5) * 0.7;
      this.ball.kick(angle, Math.min(this.ball.speed * 0.65 + 140, 640), p);
      p.kickCooldown = 0.6;
      this.lastEvent = `${TEAMS[p.team].short} keeper saves!`;
      sounds.bounce();
    }

    // A carried ball belongs to its carrier: opponents cannot simply trap it
    // off them. They must tackle — get tight to the carrier and poke it loose.
    let carrier = this.players.find((p) => p.hasBall) || null;
    if (carrier) {
      for (const foe of this.players) {
        if (foe.team === carrier.team || foe.role === 'gk') continue;
        if (distance(foe.x, foe.y, this.ball.x, this.ball.y) < PLAYER.radius + BALL.radius + 4) {
          if (this.rand() < dt * 0.8) {
            const angle = Math.atan2(foe.y - carrier.y, foe.x - carrier.x) + (this.rand() - 0.5);
            this.ball.kick(angle, 260, foe);
            carrier.hasBall = false;
            carrier.kickCooldown = 0.4;
            foe.kickCooldown = 0.5;
            this.lastEvent = `${TEAMS[foe.team].short} wins it back!`;
            carrier = null;
            break;
          }
        }
      }
    }
    if (carrier) {
      this.ball.lastTouch = carrier;
      this.ball.x = carrier.x + Math.cos(carrier.facing) * (PLAYER.radius + BALL.radius - 2);
      this.ball.y = carrier.y + Math.sin(carrier.facing) * (PLAYER.radius + BALL.radius - 2);
      this.ball.vx = carrier.vx * 0.9;
      this.ball.vy = carrier.vy * 0.9;
    } else {
      // Loose ball: the first player close to a slow ball traps it.
      for (const p of this.players) {
        if (p.canTrap(this.ball)) {
          carrier = p;
          break;
        }
      }
      if (carrier) {
        this.ball.lastTouch = carrier;
        carrier.hasBall = true;
        this.ball.x = carrier.x + Math.cos(carrier.facing) * (PLAYER.radius + BALL.radius - 2);
        this.ball.y = carrier.y + Math.sin(carrier.facing) * (PLAYER.radius + BALL.radius - 2);
        this.ball.vx = carrier.vx * 0.9;
        this.ball.vy = carrier.vy * 0.9;
      } else {
        for (const p of this.players) p.hasBall = false;
      }
    }

    for (const p of this.players) {
      p.aiTimer -= dt;
      if (p.kickCooldown > 0) p.kickCooldown -= dt;
      if (p === this.controlled && this.state === 'play') {
        this._driveHuman(p, dt, input, sounds);
      } else {
        if (p.aiTimer <= 0) {
          p.aiTimer = AI.thinkEvery;
          const team = p.team === 'home' ? this.home : this.away;
          const foes = p.team === 'home' ? this.away : this.home;
          p.aiTarget = decide(p, team, foes, this.ball, this.rand);
        }
        const action = p.aiTarget;
        if (action) {
          p.moveToward(action.move.x, action.move.y, dt, action.sprint);
          if (action.kick && p.hasBall && p.kickCooldown <= 0) {
            this._kick(p, action.kick, sounds);
          }
        }
      }
      // A defender who wins the ball deep clears it upfield.
      if (p.hasBall && p.role === 'df' && p.team !== this.controlled?.team) {
        const ownGoal = ownGoalCentre(p.team);
        if (distance(p.x, p.y, ownGoal.x, ownGoal.y) < 200 && p.kickCooldown <= 0) {
          this._kick(p, clearanceKick(p, this.rand), sounds);
        }
      }
      p.update(dt);
    }
  }

  _driveHuman(p, dt, input, sounds) {
    const move = input.moveVector();
    const sprint = input.sprinting();
    const tx = p.x + move.x * 60;
    const ty = p.y + move.y * 60;
    p.moveToward(tx, ty, dt, sprint);
    if (move.x !== 0 || move.y !== 0) p.facing = Math.atan2(move.y, move.x);

    if (p.hasBall && p.kickCooldown <= 0) {
      if (input.shootPressed()) {
        const goal = goalCentre(p.team);
        // Long shots spray wide; a finish from close in is far more reliable.
        const dist = distance(p.x, p.y, goal.x, goal.y);
        const error = 20 + dist * 0.25;
        const aim = goal.y + (this.rand() - 0.5) * 2 * error;
        const angle = Math.atan2(aim - p.y, goal.x - p.x);
        this._kick(p, { type: 'shoot', angle, power: PLAYER.shootPower }, sounds);
      } else if (input.passPressed()) {
        const mates = this.home.filter((m) => m !== p && m.role !== 'gk');
        let best = null;
        let bestScore = -Infinity;
        for (const mate of mates) {
          const forward = TEAMS.home.attackRight ? mate.x - p.x : p.x - mate.x;
          const score = forward + distance(p.x, p.y, mate.x, mate.y) * -0.4;
          if (score > bestScore) {
            bestScore = score;
            best = mate;
          }
        }
        if (best) {
          const angle = Math.atan2(best.y - p.y, best.x - p.x);
          this._kick(p, { type: 'pass', angle, power: PLAYER.passPower }, sounds);
        }
      }
    }
  }

  _kick(player, kick, sounds) {
    this.ball.kick(kick.angle, kick.power, player);
    player.hasBall = false;
    player.kickCooldown = 0.45;
    if (kick.type === 'shoot') sounds.kick();
    else sounds.pass();
    this.lastEvent =
      kick.type === 'shoot'
        ? `${TEAMS[player.team].short} shoots!`
        : `${TEAMS[player.team].short} ${kick.type === 'pass' ? 'passes' : 'clears'} the ball`;
  }

  _separatePlayers() {
    for (let i = 0; i < this.players.length; i += 1) {
      for (let j = i + 1; j < this.players.length; j += 1) {
        Player.separate(this.players[i], this.players[j]);
      }
    }
  }

  // --- screenshot presets: scripted states of the real match, rendered by
  // the same code that draws live play. No pixels are faked.
  applyShotPreset(mode) {
    this.shotMode = mode;
    if (mode === 'start') {
      this.state = 'title';
      this.stateTime = 0;
      for (const p of this.players) p.resetToHome();
      this.ball.reset(CENTRE.x, CENTRE.y);
      return;
    }
    if (mode === 'play') {
      this.state = 'play';
      this.elapsed = 63 * (MATCH_SECONDS / MATCH_MINUTES);
      this.score = { home: 2, away: 1 };
      this._placeForAttack('home');
      return;
    }
    if (mode === 'goal') {
      this.state = 'goal';
      this.stateTime = 0.6;
      this.score = { home: 3, away: 1 };
      this.goalScorer = 'home';
      this.goalFlash = 1;
      this.crowdExcitement = 1;
      this.elapsed = 78 * (MATCH_SECONDS / MATCH_MINUTES);
      this.ball.reset(PITCH.marginX + PITCH.width + 30, CENTRE.y - 12);
      this.ball.vx = 260;
      this.lastEvent = 'GOAL! Crimson Foxes score — 3 : 1';
      const scorer = this.home.find((p) => p.role === 'fw');
      scorer.x = PITCH.marginX + PITCH.width - 190;
      scorer.y = CENTRE.y + 40;
      return;
    }
    if (mode === 'end') {
      this.state = 'fulltime';
      this.stateTime = 0;
      this.elapsed = MATCH_SECONDS;
      this.score = { home: 3, away: 2 };
      this.lastEvent = 'Full time — Crimson Foxes win it 3 : 2';
      for (const p of this.players) p.resetToHome();
      this.ball.reset(CENTRE.x, CENTRE.y);
    }
  }

  _placeForAttack(team) {
    for (const p of this.players) p.resetToHome();
    const attackers = team === 'home' ? this.home : this.away;
    const defenders = team === 'home' ? this.away : this.home;
    const striker = attackers.find((p) => p.role === 'fw');
    const dir = TEAMS[team].attackRight ? 1 : -1;
    const goalX = dir === 1 ? PITCH.marginX + PITCH.width : PITCH.marginX;
    striker.x = goalX - dir * 210;
    striker.y = CENTRE.y - 46;
    striker.hasBall = true;
    const mid = attackers.find((p) => p.role === 'mf');
    mid.x = striker.x - dir * 150;
    mid.y = CENTRE.y + 90;
    const gk = defenders.find((p) => p.role === 'gk');
    gk.x = goalX + (dir === 1 ? -30 : 30);
    gk.y = CENTRE.y + 20;
    const df = defenders.find((p) => p.role === 'df');
    df.x = goalX - dir * 120;
    df.y = CENTRE.y - 110;
    this.ball.reset(striker.x + dir * 24, striker.y);
    this.ball.lastTouch = striker;
    this.controlled = team === 'home' ? striker : this.controlled;
  }
}
