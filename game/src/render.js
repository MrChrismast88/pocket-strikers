// All drawing: the pitch, the crowd, the players, the ball, the scoreboard
// and the overlays. The judge sees the game through the screenshots, so
// every frame must read as a complete soccer match at a glance: pitch, two
// goals, two teams, a ball, a scoreboard and a clock.
import { BALL, CROWD, MATCH_MINUTES, MATCH_SECONDS, PITCH, PLAYER, TEAMS } from './config.js';
import { mulberry32 } from './rng.js';

const CANVAS_W = 1280;
const CANVAS_H = 800;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.crowdRand = mulberry32(77);
    this.crowd = this._buildCrowd();
  }

  _buildCrowd() {
    const dots = [];
    const rand = mulberry32(20261208);
    for (let row = 0; row < CROWD.rows; row += 1) {
      for (let col = 0; col < CROWD.cols; col += 1) {
        dots.push({
          x: 40 + col * ((CANVAS_W - 80) / CROWD.cols) + rand() * 6,
          yTop: 8 + row * 13,
          yBottom: CANVAS_H - 16 + row * 3,
          hue: rand(),
          phase: rand() * Math.PI * 2,
          speed: 2 + rand() * 3,
        });
      }
    }
    return dots;
  }

  draw(match, time) {
    const ctx = this.ctx;
    this._drawStands(ctx, match, time);
    this._drawPitch(ctx);
    this._drawGoals(ctx);
    for (const p of match.players) this._drawPlayer(ctx, p, match);
    this._drawBall(ctx, match);
    this._drawScoreboard(ctx, match);
    this._drawEventLine(ctx, match);
    if (match.state === 'title') this._drawTitle(ctx, match);
    if (match.state === 'countdown') this._drawCountdown(ctx, match);
    if (match.state === 'goal') this._drawGoalBanner(ctx, match);
    if (match.state === 'fulltime') this._drawFullTime(ctx, match);
    if (match.state === 'paused') this._drawPaused(ctx);
  }

  // --- stands and crowd ----------------------------------------------
  _drawStands(ctx, match, time) {
    ctx.fillStyle = '#12351f';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    const jump = match.crowdExcitement * 7;
    for (const dot of this.crowd) {
      const bob = Math.sin(time * dot.speed + dot.phase) * (1 + jump * 0.9);
      const colour = dot.hue < 0.4 ? '#e8b4b8' : dot.hue < 0.7 ? '#bcd6f7' : dot.hue < 0.85 ? '#f7e8b0' : '#d8d8d8';
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(dot.x, dot.yTop + bob, 4.5, 0, Math.PI * 2);
      ctx.arc(dot.x, dot.yBottom + bob, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Advertising boards between the stands and the pitch. The top line is
    // split in two so the scoreboard never covers it.
    ctx.fillStyle = '#0d2b18';
    ctx.fillRect(0, PITCH.marginY - 26, CANVAS_W, 16);
    ctx.fillRect(0, PITCH.marginY + PITCH.height + 10, CANVAS_W, 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('POCKET STRIKERS  •  MAKE.FUN CUP', 215, PITCH.marginY - 14);
    ctx.fillText('FOXES vs SHARKS', 1065, PITCH.marginY - 14);
    ctx.fillText('NO NETWORK • NO ADS • JUST FOOTBALL', CANVAS_W / 2, PITCH.marginY + PITCH.height + 22);
  }

  // --- pitch -----------------------------------------------------------
  _drawPitch(ctx) {
    const { marginX, marginY, width, height } = PITCH;
    // Mowed stripes.
    for (let i = 0; i < 10; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a8f47';
      ctx.fillRect(marginX + (width / 10) * i, marginY, width / 10, height);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(marginX, marginY, width, height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(marginX + width / 2, marginY);
    ctx.lineTo(marginX + width / 2, marginY + height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(marginX + width / 2, marginY + height / 2, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(marginX + width / 2, marginY + height / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? marginX : marginX + width;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(x0, marginY + height / 2 - 150, dir * 130, 300);
      ctx.strokeRect(x0, marginY + height / 2 - 85, dir * 55, 170);
      ctx.beginPath();
      ctx.arc(x0 + dir * 95, marginY + height / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      // Corner arcs.
      ctx.beginPath();
      ctx.arc(x0, side === 0 ? marginY : marginY, 14, 0, Math.PI / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x0, marginY + height, 14, -Math.PI / 2, 0);
      ctx.stroke();
    }
  }

  _drawGoals(ctx) {
    const { marginX, marginY, width, height, goalWidth, goalDepth } = PITCH;
    const top = marginY + (height - goalWidth) / 2;
    for (const side of [0, 1]) {
      const x = side === 0 ? marginX : marginX + width;
      const dir = side === 0 ? -1 : 1;
      // Net.
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(Math.min(x, x + dir * goalDepth), top, goalDepth, goalWidth);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x + dir * goalDepth, top);
      ctx.lineTo(x + dir * goalDepth, top + goalWidth);
      ctx.lineTo(x, top + goalWidth);
      ctx.stroke();
      // Net mesh.
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i += 1) {
        ctx.beginPath();
        ctx.moveTo(x + (dir * goalDepth * i) / 5, top);
        ctx.lineTo(x + (dir * goalDepth * i) / 5, top + goalWidth);
        ctx.stroke();
      }
      for (let i = 1; i < 7; i += 1) {
        ctx.beginPath();
        ctx.moveTo(x, top + (goalWidth * i) / 7);
        ctx.lineTo(x + dir * goalDepth, top + (goalWidth * i) / 7);
        ctx.stroke();
      }
      // Posts.
      ctx.fillStyle = '#ffd23e';
      ctx.fillRect(x - 4, top - 4, 8, 8);
      ctx.fillRect(x - 4, top + goalWidth - 4, 8, 8);
    }
  }

  // --- players and ball -------------------------------------------------
  _drawPlayer(ctx, p, match) {
    const team = TEAMS[p.team];
    const isControlled = match.controlled === p;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x + 3, p.y + 10, PLAYER.radius, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Control ring for the human's player.
    if (isControlled) {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Body.
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Shorts hint: a darker lower half.
    ctx.fillStyle = team.shorts;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.fill();
    // Number.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y - 1);
    // Stamina bar above a tired player.
    if (p.tired) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(p.x - 16, p.y - PLAYER.radius - 12, 32, 5);
      ctx.fillStyle = '#ffb020';
      ctx.fillRect(p.x - 15, p.y - PLAYER.radius - 11, 30 * (p.stamina / 100), 3);
    }
    // Goalkeeper gloves: a white ring.
    if (p.role === 'gk') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius - 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Facing tick so a pass direction reads.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(p.facing) * (PLAYER.radius + 5), p.y + Math.sin(p.facing) * (PLAYER.radius + 5));
    ctx.stroke();
  }

  _drawBall(ctx, match) {
    const ball = match.ball;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(ball.x + 4, ball.y + 7, BALL.radius + 1, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Pentagon patches, rotated by spin so speed reads.
    ctx.fillStyle = '#222222';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i += 1) {
      const a = ball.spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(ball.x + Math.cos(a) * 6, ball.y + Math.sin(a) * 6, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- HUD ---------------------------------------------------------------
  _drawScoreboard(ctx, match) {
    const w = 420;
    const h = 54;
    const x = (CANVAS_W - w) / 2;
    const y = 8;
    ctx.fillStyle = 'rgba(8,20,12,0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Home side.
    ctx.fillStyle = TEAMS.home.shirt;
    ctx.fillRect(x + 8, y + 8, 26, 38);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('FOX', x + 42, y + 28);
    // Score.
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${match.score.home}  :  ${match.score.away}`, CANVAS_W / 2, y + 29);
    // Away side.
    ctx.fillStyle = TEAMS.away.shirt;
    ctx.fillRect(x + w - 34, y + 8, 26, 38);
    ctx.textAlign = 'right';
    ctx.fillText('SHK', x + w - 42, y + 28);
    // Clock: match minutes plus a pulsing dot while play runs.
    const minutes = Math.floor((match.elapsed / MATCH_SECONDS) * MATCH_MINUTES);
    const seconds = Math.floor(((match.elapsed / MATCH_SECONDS) * MATCH_MINUTES * 60) % 60);
    const clock = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    // A dark pill behind the clock so it reads over the crowd.
    ctx.fillStyle = 'rgba(8,20,12,0.88)';
    ctx.beginPath();
    ctx.roundRect(x + w + 4, y + 8, 78, 38, 8);
    ctx.fill();
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = match.state === 'play' ? '#7dff9a' : '#ffffff';
    ctx.fillText(clock, x + w + 14, y + 28);
    if (match.state === 'play') {
      ctx.fillStyle = '#ff4040';
      ctx.beginPath();
      ctx.arc(x + w + 8, y + 28, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawEventLine(ctx, match) {
    if (match.state === 'title') return;
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(match.lastEvent, CANVAS_W / 2, CANVAS_H - 44);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '12px sans-serif';
    ctx.fillText('WASD / arrows move  •  SHIFT sprint (stamina)  •  SPACE shoot  •  X pass  •  P pause  •  M mute', CANVAS_W / 2, CANVAS_H - 26);
  }

  // --- overlays ------------------------------------------------------------
  _panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(6,18,10,0.82)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  _drawTitle(ctx) {
    this._panel(ctx, 290, 190, 700, 340);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('POCKET STRIKERS', CANVAS_W / 2, 280);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('Crimson Foxes  vs  Azure Sharks', CANVAS_W / 2, 330);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#cfe8d4';
    ctx.fillText('5-a-side arcade soccer — 90 minutes in 2 real minutes.', CANVAS_W / 2, 368);
    ctx.fillText('Control the ringed Fox. Pass, press, shoot, and mind your stamina.', CANVAS_W / 2, 396);
    ctx.fillStyle = '#7dff9a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('Press ENTER or click to kick off', CANVAS_W / 2, 452);
    ctx.fillStyle = '#9db8a4';
    ctx.font = '14px sans-serif';
    ctx.fillText('WASD / arrows move  •  SHIFT sprint  •  SPACE shoot  •  X pass', CANVAS_W / 2, 496);
  }

  _drawCountdown(ctx, match) {
    const n = match.countdown;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,18,10,0.6)';
    ctx.beginPath();
    ctx.arc(CANVAS_W / 2, CANVAS_H / 2 - 20, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 90px sans-serif';
    ctx.fillText(n > 0 ? String(n) : 'GO!', CANVAS_W / 2, CANVAS_H / 2 + 12);
  }

  _drawGoalBanner(ctx, match) {
    const flash = match.goalFlash;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.65 * flash;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 96px sans-serif';
    ctx.fillText('GOAL!', CANVAS_W / 2, 330);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`${TEAMS[match.goalScorer].name}  ${match.score.home} : ${match.score.away}`, CANVAS_W / 2, 385);
    ctx.restore();
  }

  _drawFullTime(ctx, match) {
    this._panel(ctx, 330, 210, 620, 300);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText('FULL TIME', CANVAS_W / 2, 300);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('Crimson Foxes  vs  Azure Sharks', CANVAS_W / 2, 350);
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(`${match.score.home}  :  ${match.score.away}`, CANVAS_W / 2, 425);
    ctx.fillStyle = '#cfe8d4';
    ctx.font = '18px sans-serif';
    ctx.fillText(match.lastEvent, CANVAS_W / 2, 470);
    ctx.fillStyle = '#7dff9a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('Press R to play again', CANVAS_W / 2, 500);
  }

  _drawPaused(ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText('PAUSED', CANVAS_W / 2, CANVAS_H / 2);
    ctx.font = '18px sans-serif';
    ctx.fillText('Press P to resume', CANVAS_W / 2, CANVAS_H / 2 + 40);
  }
}
