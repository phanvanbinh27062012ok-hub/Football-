import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkGoalScored,
  computeAIStats,
  computeMagnusAcceleration,
  computeStaminaDelta,
  formatMatchClock,
  getFormationSlots,
  PITCH_HALF_L,
} from './rules';
import { getTeamById, getTeamsByMode } from './teams';
import { createTournament, recordUserMatchResult } from './tournament';

test('OVR scaling boosts 5-star team AI stats over 3-star team', () => {
  const fiveStar = computeAIStats(getTeamById('rma')); // 89 OVR
  const threeStar = computeAIStats(getTeamById('bru')); // 71 OVR
  assert.ok(fiveStar.sprintSpeed > threeStar.sprintSpeed);
  assert.ok(fiveStar.passAccuracy > threeStar.passAccuracy);
  assert.ok(fiveStar.shotAccuracy > threeStar.shotAccuracy);
  assert.ok(fiveStar.gkReaction > threeStar.gkReaction);
  assert.ok(fiveStar.gkReach > threeStar.gkReach);
  assert.ok(fiveStar.decisionInterval < threeStar.decisionInterval);
});

test('both Champions League and World Cup have 16 teams with 3 to 5 stars', () => {
  const clubs = getTeamsByMode('champions');
  const nations = getTeamsByMode('worldcup');
  assert.equal(clubs.length, 16);
  assert.equal(nations.length, 16);
  assert.ok(clubs.some((t) => t.stars === 5) && clubs.some((t) => t.stars === 3));
  assert.ok(nations.some((t) => t.stars === 5) && nations.some((t) => t.stars === 3));
});

test('goal detection triggers accurately for home (+Z) and away (-Z) goals', () => {
  assert.equal(checkGoalScored(0, 1.0, PITCH_HALF_L + 0.5), 'home');
  assert.equal(checkGoalScored(0, 1.0, -PITCH_HALF_L - 0.5), 'away');
  // Hit above crossbar or wide of post
  assert.equal(checkGoalScored(0, 3.0, PITCH_HALF_L + 0.5), null);
  assert.equal(checkGoalScored(4.5, 1.0, PITCH_HALF_L + 0.5), null);
  // Still in play
  assert.equal(checkGoalScored(0, 0.5, PITCH_HALF_L - 1), null);
});

test('Magnus curve acceleration acts perpendicular to horizontal velocity', () => {
  const acc = computeMagnusAcceleration(0, 20, 1.5);
  assert.ok(Math.abs(acc.az) < 0.0001);
  assert.ok(acc.ax < 0);
  const dot = 0 * acc.ax + 20 * acc.az;
  assert.ok(Math.abs(dot) < 0.001);
});

test('stamina drains while sprinting and recovers otherwise', () => {
  assert.ok(computeStaminaDelta(true, true, 1) < 0);
  assert.ok(computeStaminaDelta(false, true, 1) > 0);
  assert.ok(computeStaminaDelta(false, false, 1) > computeStaminaDelta(false, true, 1));
});

test('7v7 formation assigns player slot and 6 AI teammates for every role', () => {
  for (const role of ['ST', 'CAM', 'RW'] as const) {
    const { playerSlot, aiSlots } = getFormationSlots(true, role);
    assert.equal(aiSlots.length, 6);
    assert.ok(playerSlot.number > 0);
  }
  const away = getFormationSlots(false);
  assert.equal(away.aiSlots.length, 7);
});

test('tournament group stage advances top 2 into knockout bracket through final', () => {
  let t = createTournament('champions', 'rma', 'ST', 42);
  assert.equal(t.groups.length, 4);
  assert.equal(t.currentRound, 'group');

  // Win all 3 group matches decisively
  for (let i = 0; i < 3; i++) {
    t = recordUserMatchResult(t, 3, 0).state;
  }
  assert.equal(t.currentRound, 'qf');
  assert.equal(t.knockout.qf.length, 4);

  t = recordUserMatchResult(t, 2, 0).state;
  assert.equal(t.currentRound, 'sf');
  assert.equal(t.knockout.sf.length, 2);

  t = recordUserMatchResult(t, 2, 1).state;
  assert.equal(t.currentRound, 'final');
  assert.equal(t.knockout.final.length, 1);

  t = recordUserMatchResult(t, 1, 0).state;
  assert.equal(t.currentRound, 'champion');
  assert.equal(t.nextOpponentId, null);
});

test('match clock maps real seconds cleanly onto 00:00..90:00', () => {
  assert.equal(formatMatchClock(0), '00:00');
  assert.equal(formatMatchClock(75), '45:00');
  assert.equal(formatMatchClock(150), '90:00');
});
