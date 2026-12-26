import type { AIStats, PlayerPosition, TeamData } from './types';

// Standard scaled 7v7 pitch dimensions (meters)
export const PITCH_WIDTH = 42; // X: -21..21
export const PITCH_HALF_W = PITCH_WIDTH / 2;
export const PITCH_LENGTH = 64; // Z: -32..32
export const PITCH_HALF_L = PITCH_LENGTH / 2;

export const GOAL_WIDTH = 6.2; // X: -3.1..3.1
export const GOAL_HALF_W = GOAL_WIDTH / 2;
export const GOAL_HEIGHT = 2.45;
export const GOAL_DEPTH = 2.2;
export const BALL_RADIUS = 0.22;

export const MATCH_REAL_DURATION_SEC = 150; // 2m30s real time -> 90' match clock

/**
 * Computes concrete AI movement, accuracy, pressing, and GK attributes
 * directly from the team's Attack/Midfield/Defense/OVR ratings (range ~70..92).
 */
export function computeAIStats(team: TeamData): AIStats {
  const ovrNorm = clamp((team.ovr - 68) / 24, 0, 1); // 68 -> 0, 92 -> 1
  const attNorm = clamp((team.att - 68) / 25, 0, 1);
  const midNorm = clamp((team.mid - 68) / 25, 0, 1);
  const defNorm = clamp((team.def - 68) / 25, 0, 1);

  return {
    speed: 4.5 + ovrNorm * 1.45,
    sprintSpeed: 6.4 + ovrNorm * 1.95,
    passAccuracy: 0.7 + midNorm * 0.26,
    shotAccuracy: 0.62 + attNorm * 0.31,
    shotPower: 17.5 + attNorm * 6.5,
    decisionInterval: 0.68 - midNorm * 0.34,
    pressAggression: 0.38 + defNorm * 0.52,
    gkReaction: 0.42 + defNorm * 0.48,
    gkReach: 1.05 + defNorm * 0.55,
    interceptionRadius: 1.0 + defNorm * 0.48,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function computeStaminaDelta(
  isSprinting: boolean,
  isMoving: boolean,
  dt: number
): number {
  if (isSprinting && isMoving) return -18 * dt;
  if (isMoving) return 5.5 * dt;
  return 13 * dt;
}

/**
 * Checks if the ball has crossed either goal line cleanly inside the posts and crossbar.
 * Home team (user) defends -Z goal and attacks +Z goal.
 */
export function checkGoalScored(
  x: number,
  y: number,
  z: number
): 'home' | 'away' | null {
  if (Math.abs(x) < GOAL_HALF_W - BALL_RADIUS * 0.3 && y < GOAL_HEIGHT - BALL_RADIUS * 0.25) {
    if (z > PITCH_HALF_L + BALL_RADIUS * 0.45) {
      return 'home'; // User's team scores at +Z goal
    }
    if (z < -PITCH_HALF_L - BALL_RADIUS * 0.45) {
      return 'away'; // Opponent scores at -Z goal
    }
  }
  return null;
}

/**
 * Computes Magnus-style lateral acceleration vector (ax, az) for a curving shot.
 * spin > 0 bends right relative to velocity; spin < 0 bends left.
 */
export function computeMagnusAcceleration(
  vx: number,
  vz: number,
  spin: number
): { ax: number; az: number } {
  const speed = Math.hypot(vx, vz);
  if (speed < 0.5 || Math.abs(spin) < 0.01) return { ax: 0, az: 0 };
  const nx = -vz / speed;
  const nz = vx / speed;
  const k = 1.85; // calibrated curve feel for 64m pitch
  return {
    ax: nx * spin * k * clamp(speed / 16, 0.3, 1.5),
    az: nz * spin * k * clamp(speed / 16, 0.3, 1.5),
  };
}

export function formatMatchClock(matchSeconds: number): string {
  const ratio = clamp(matchSeconds / MATCH_REAL_DURATION_SEC, 0, 1);
  const minute = Math.floor(ratio * 90);
  const sec = Math.floor((ratio * 90 - minute) * 60);
  return `${String(minute).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export interface FormationSlot {
  role: 'GK' | 'DEF' | 'MID' | 'WNG' | 'ST';
  number: number;
  baseX: number;
  baseZ: number; // for home team attacking +Z
}

/**
 * Returns the 7v7 formation slots for a team.
 * For the home team, one slot is replaced by the human player's chosen position.
 */
export function getFormationSlots(
  isHome: boolean,
  userPosition: PlayerPosition = 'ST'
): { playerSlot: FormationSlot; aiSlots: FormationSlot[] } {
  const fullFormation: FormationSlot[] = [
    { role: 'GK', number: 1, baseX: 0, baseZ: -29.2 },
    { role: 'DEF', number: 4, baseX: -7.5, baseZ: -17.5 },
    { role: 'DEF', number: 5, baseX: 7.5, baseZ: -17.5 },
    { role: 'MID', number: 8, baseX: -7.2, baseZ: -5.5 },
    { role: 'MID', number: 10, baseX: 0, baseZ: -2.0 },
    { role: 'WNG', number: 7, baseX: 11.5, baseZ: 4.5 },
    { role: 'ST', number: 9, baseX: 0, baseZ: 10.5 },
  ];

  const mirror = (s: FormationSlot): FormationSlot =>
    isHome ? { ...s } : { ...s, baseX: -s.baseX, baseZ: -s.baseZ };

  if (!isHome) {
    return {
      playerSlot: mirror(fullFormation[6]),
      aiSlots: fullFormation.map(mirror),
    };
  }

  let playerIndex = 6;
  if (userPosition === 'CAM') playerIndex = 4;
  else if (userPosition === 'RW') playerIndex = 5;

  const playerSlot = { ...fullFormation[playerIndex] };
  const aiSlots = fullFormation.filter((_, i) => i !== playerIndex).map((s) => ({ ...s }));
  return { playerSlot, aiSlots };
}

/**
 * Computes tactical target position for an AI outfielder based on ball location & team possession.
 */
export function computeTacticalTarget(
  slot: FormationSlot,
  isHome: boolean,
  ballX: number,
  ballZ: number,
  teamHasBall: boolean
): { x: number; z: number } {
  const attackDir = isHome ? 1 : -1;
  const shiftZ = clamp(ballZ * 0.48, -14, 14);
  const shiftX = clamp(ballX * 0.32, -8, 8);

  let pushZ = 0;
  if (slot.role === 'DEF') {
    pushZ = teamHasBall ? 5.5 * attackDir : -3.5 * attackDir;
  } else if (slot.role === 'MID') {
    pushZ = teamHasBall ? 7.5 * attackDir : -3.0 * attackDir;
  } else if (slot.role === 'WNG') {
    pushZ = teamHasBall ? 9.5 * attackDir : -1.5 * attackDir;
  } else if (slot.role === 'ST') {
    pushZ = teamHasBall ? 10.0 * attackDir : 0;
  }

  const targetX = clamp(slot.baseX + shiftX, -PITCH_HALF_W + 2.5, PITCH_HALF_W - 2.5);
  const targetZ = clamp(slot.baseZ + shiftZ + pushZ, -PITCH_HALF_L + 3.2, PITCH_HALF_L - 3.2);
  return { x: targetX, z: targetZ };
}
