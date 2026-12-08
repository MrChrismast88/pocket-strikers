// Team intelligence: where each AI player runs, when it chases, passes or
// shoots, and how the goalkeeper reads the ball. The human's team uses the
// same brain for the four players the human is not controlling.
import { AI, BALL, PITCH, PLAYER, TEAMS } from './config.js';
import { angleTo, clamp, distance, pick } from './rng.js';

// Formation slots as fractions of the pitch, from the team's own goal.
// Attack direction is folded in by the caller (home attacks right).
const FORMATION = {
  gk: { x: 0.04, y: 0.5 },
  df: { x: 0.22, y: 0.5 },
  mf: { x: 0.45, y: 0.5 },
  fw: { x: 0.68, y: 0.5 },
};

const ROLE_LANES = {
  gk: [0.5],
  df: [0.28, 0.72],
  mf: [0.3, 0.7],
  fw: [0.25, 0.75],
};

export function formationSpot(team, role, laneIndex, ballX) {
  const base = FORMATION[role];
  const lanes = ROLE_LANES[role];
  const lane = lanes[laneIndex % lanes.length];
  // The whole shape slides toward the ball so the team stays compact.
  const shift = (ballX - (PITCH.marginX + PITCH.width / 2)) / PITCH.width;
  const fx = clamp(base.x + shift * 0.22, 0.03, 0.9);
  const fy = lane + (base.y - lane) * 0.3;
  const x = team === 'home'
    ? PITCH.marginX + fx * PITCH.width
    : PITCH.marginX + (1 - fx) * PITCH.width;
  return { x, y: PITCH.marginY + fy * PITCH.height };
}

export function goalCentre(team) {
  // The goal the team attacks.
  const attacksRight = TEAMS[team].attackRight;
  return {
    x: attacksRight ? PITCH.marginX + PITCH.width : PITCH.marginX,
    y: PITCH.marginY + PITCH.height / 2,
  };
}

export function ownGoalCentre(team) {
  const attacksRight = TEAMS[team].attackRight;
  return {
    x: attacksRight ? PITCH.marginX : PITCH.marginX + PITCH.width,
    y: PITCH.marginY + PITCH.height / 2,
  };
}

// Pick the outfield player on a team closest to the ball.
export function closestToBall(players, ball) {
  let best = null;
  let bestDist = Infinity;
  for (const p of players) {
    if (p.role === 'gk') continue;
    const d = distance(p.x, p.y, ball.x, ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return { player: best, distance: bestDist };
}

// One AI decision tick for a single player. Returns an action the match
// loop executes: move target, and optionally a kick (pass / shoot / clear).
export function decide(player, teammates, opponents, ball, rand) {
  const myGoal = ownGoalCentre(player.team);
  const theirGoal = goalCentre(player.team);
  const ballDist = distance(player.x, player.y, ball.x, ball.y);
  const teamHasBall = ball.lastTouch && ball.lastTouch.team === player.team;
  const iHaveBall = ball.lastTouch === player;

  // --- Goalkeeper: stay on the line, shuffle with the ball, dive out only
  // when a slow ball rolls into the box. A fast ball heading at the goal is
  // read early: sprint to where it will cross the line.
  if (player.role === 'gk') {
    const guardX = myGoal.x + (TEAMS[player.team].attackRight ? 26 : -26);
    const guardY = clamp(ball.y, PITCH.marginY + PITCH.height * 0.32, PITCH.marginY + PITCH.height * 0.68);
    const towardGoal = TEAMS[player.team].attackRight ? ball.vx > 200 : ball.vx < -200;
    if (towardGoal && ball.speed > 280) {
      const t = (myGoal.x - ball.x) / ball.vx;
      if (t > 0 && t < 1.2) {
        const yCross = clamp(
          ball.y + ball.vy * t,
          PITCH.marginY + 30,
          PITCH.marginY + PITCH.height - 30,
        );
        return { move: { x: guardX, y: yCross }, sprint: true, kick: null };
      }
    }
    if (ballDist < 120 && ball.speed < 260 && teamHasBall === false) {
      return { move: { x: ball.x, y: ball.y }, sprint: true, kick: null };
    }
    return { move: { x: guardX, y: guardY }, sprint: false, kick: null };
  }

  // --- With the ball: dribble upfield, pass when pressed, shoot in range.
  if (iHaveBall) {
    const goalDist = distance(player.x, player.y, theirGoal.x, theirGoal.y);
    const nearestOpponent = opponents.reduce(
      (best, o) => Math.min(best, distance(player.x, player.y, o.x, o.y)),
      Infinity,
    );
    if (goalDist < AI.shootDistance && player.kickCooldown <= 0) {
      const aim = theirGoal.y + (rand() - 0.5) * PITCH.goalWidth * 0.9;
      return {
        move: { x: player.x, y: player.y },
        sprint: false,
        kick: { type: 'shoot', angle: angleTo(player.x, player.y, theirGoal.x, aim), power: PLAYER.shootPower },
      };
    }
    if (nearestOpponent < 55 && teammates.length > 1 && rand() < AI.passChance) {
      const mate = bestPassTarget(player, teammates, opponents, rand);
      if (mate) {
        return {
          move: { x: player.x, y: player.y },
          sprint: false,
          kick: { type: 'pass', angle: angleTo(player.x, player.y, mate.x, mate.y), power: PLAYER.passPower },
        };
      }
    }
    // Dribble toward goal with a little sidestep so runs are not straight lines.
    const jitter = (rand() - 0.5) * AI.dribbleJitter * PITCH.height;
    return {
      move: { x: theirGoal.x, y: clamp(theirGoal.y + jitter, PITCH.marginY + 30, PITCH.marginY + PITCH.height - 30) },
      sprint: ballDist < 1,
      kick: null,
    };
  }

  // --- Chasing: the closest outfielder presses the ball carrier.
  const { player: chaser } = closestToBall(
    teammates.filter((t) => t.role !== 'gk'),
    ball,
  );
  if (chaser === player && ballDist < AI.pressDistance * 1.6) {
    return { move: { x: ball.x, y: ball.y }, sprint: ballDist > 90, kick: null };
  }

  // --- Off the ball: if our team has it, make a run; otherwise hold shape.
  if (teamHasBall) {
    const spot = formationSpot(player.team, player.role, player.number, ball.x);
    // Forwards push beyond the ball; midfielders offer a passing lane.
    const push = player.role === 'fw' ? 0.16 : player.role === 'mf' ? 0.07 : 0;
    const dir = TEAMS[player.team].attackRight ? 1 : -1;
    return {
      move: { x: clamp(spot.x + dir * push * PITCH.width, PITCH.marginX, PITCH.marginX + PITCH.width), y: spot.y },
      sprint: false,
      kick: null,
    };
  }
  const spot = formationSpot(player.team, player.role, player.number, ball.x);
  return { move: spot, sprint: false, kick: null };
}

function bestPassTarget(player, teammates, opponents, rand) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate === player || mate.role === 'gk') continue;
    const forward = TEAMS[player.team].attackRight
      ? mate.x - player.x
      : player.x - mate.x;
    if (forward < -30) continue; // never pass backwards into trouble
    const oppNear = opponents.reduce(
      (min, o) => Math.min(min, distance(mate.x, mate.y, o.x, o.y)),
      Infinity,
    );
    const score = forward * 0.6 + oppNear * 0.8 + rand() * 60;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// A clearance kick for a defender under pressure: upfield and wide.
export function clearanceKick(player, rand) {
  const dir = TEAMS[player.team].attackRight ? 1 : -1;
  const targetX = player.x + dir * 420;
  const targetY = clamp(player.y + (rand() - 0.5) * 420, PITCH.marginY + 40, PITCH.marginY + PITCH.height - 40);
  return { type: 'clear', angle: angleTo(player.x, player.y, targetX, targetY), power: PLAYER.kickPower };
}
