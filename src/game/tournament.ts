import { getTeamById, getTeamsByMode } from './teams';
import type {
  GroupData,
  GroupStanding,
  KnockoutRound,
  PlayerPosition,
  ScheduledMatch,
  TournamentMode,
  TournamentState,
} from './types';

const STORAGE_PREFIX = 'sanco3d_tournament_v1_';

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/**
 * Simulates a match between two AI teams using their real Attack/Midfield/Defense/OVR ratings.
 */
export function simulateAIMatch(homeId: string, awayId: string, allowDraw: boolean): { homeGoals: number; awayGoals: number } {
  const home = getTeamById(homeId);
  const away = getTeamById(awayId);
  const diff = (home.ovr - away.ovr) * 0.085;
  const homeLambda = Math.max(0.45, 1.55 + diff + (home.att - away.def) * 0.03);
  const awayLambda = Math.max(0.45, 1.45 - diff + (away.att - home.def) * 0.03);

  const sampleGoals = (lambda: number) => {
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= Math.random();
    } while (p > L && k < 7);
    return Math.max(0, k - 1);
  };

  let homeGoals = sampleGoals(homeLambda);
  let awayGoals = sampleGoals(awayLambda);
  if (!allowDraw && homeGoals === awayGoals) {
    const homeWinProb = Math.min(0.8, Math.max(0.2, 0.5 + (home.ovr - away.ovr) * 0.03));
    if (Math.random() < homeWinProb) homeGoals++;
    else awayGoals++;
  }
  return { homeGoals, awayGoals };
}

export function createGroupMatches(teamIds: string[], groupId: string): ScheduledMatch[] {
  const [a, b, c, d] = teamIds;
  return [
    { id: `${groupId}-1`, homeId: a, awayId: b, homeGoals: null, awayGoals: null, round: 'group', played: false },
    { id: `${groupId}-2`, homeId: c, awayId: d, homeGoals: null, awayGoals: null, round: 'group', played: false },
    { id: `${groupId}-3`, homeId: a, awayId: c, homeGoals: null, awayGoals: null, round: 'group', played: false },
    { id: `${groupId}-4`, homeId: b, awayId: d, homeGoals: null, awayGoals: null, round: 'group', played: false },
    { id: `${groupId}-5`, homeId: a, awayId: d, homeGoals: null, awayGoals: null, round: 'group', played: false },
    { id: `${groupId}-6`, homeId: b, awayId: c, homeGoals: null, awayGoals: null, round: 'group', played: false },
  ];
}

export function computeGroupStandings(group: GroupData): GroupStanding[] {
  const map = new Map<string, GroupStanding>();
  for (const teamId of group.teamIds) {
    map.set(teamId, { teamId, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, pts: 0 });
  }
  for (const m of group.matches) {
    if (!m.played || m.homeGoals === null || m.awayGoals === null) continue;
    const h = map.get(m.homeId);
    const a = map.get(m.awayId);
    if (!h || !a) continue;
    h.played++;
    a.played++;
    h.gf += m.homeGoals;
    h.ga += m.awayGoals;
    a.gf += m.awayGoals;
    a.ga += m.homeGoals;
    if (m.homeGoals > m.awayGoals) {
      h.won++;
      h.pts += 3;
      a.lost++;
    } else if (m.homeGoals < m.awayGoals) {
      a.won++;
      a.pts += 3;
      h.lost++;
    } else {
      h.drawn++;
      a.drawn++;
      h.pts += 1;
      a.pts += 1;
    }
  }
  return Array.from(map.values()).sort((x, y) => {
    if (y.pts !== x.pts) return y.pts - x.pts;
    const gdY = y.gf - y.ga;
    const gdX = x.gf - x.ga;
    if (gdY !== gdX) return gdY - gdX;
    if (y.gf !== x.gf) return y.gf - x.gf;
    return getTeamById(y.teamId).ovr - getTeamById(x.teamId).ovr;
  });
}

export function findNextUserGroupMatch(state: TournamentState): ScheduledMatch | null {
  for (const g of state.groups) {
    if (!g.teamIds.includes(state.userTeamId)) continue;
    return g.matches.find((m) => !m.played && (m.homeId === state.userTeamId || m.awayId === state.userTeamId)) ?? null;
  }
  return null;
}

export function createTournament(
  mode: TournamentMode,
  userTeamId: string,
  position: PlayerPosition,
  seed = Date.now()
): TournamentState {
  const allTeams = getTeamsByMode(mode);
  const userTeam = allTeams.find((t) => t.id === userTeamId) ?? allTeams[0];
  const others = seededShuffle(
    allTeams.filter((t) => t.id !== userTeam.id),
    seed
  );
  const ordered = [userTeam, ...others];
  const groupIds = ['A', 'B', 'C', 'D'];
  const groups: GroupData[] = groupIds.map((gid, idx) => {
    const teamIds = ordered.slice(idx * 4, idx * 4 + 4).map((t) => t.id);
    const matches = createGroupMatches(teamIds, gid);
    const group: GroupData = { id: gid, teamIds, matches, standings: [] };
    group.standings = computeGroupStandings(group);
    return group;
  });

  const firstOpponentId = groups[0].matches[0].awayId;

  return {
    mode,
    userTeamId: userTeam.id,
    position,
    groups,
    knockout: { qf: [], sf: [], final: [] },
    currentRound: 'group',
    groupMatchIndex: 0,
    nextOpponentId: firstOpponentId,
    lastResult: null,
  };
}

export function recordUserMatchResult(
  prev: TournamentState,
  userGoals: number,
  oppGoals: number
): { state: TournamentState; wonByPenalty: boolean } {
  const state: TournamentState = JSON.parse(JSON.stringify(prev));
  let wonByPenalty = false;

  if (state.currentRound === 'group') {
    const userGroup = state.groups.find((g) => g.teamIds.includes(state.userTeamId))!;
    const userMatch = userGroup.matches.find(
      (m) => !m.played && (m.homeId === state.userTeamId || m.awayId === state.userTeamId)
    );
    if (userMatch) {
      const oppId = userMatch.homeId === state.userTeamId ? userMatch.awayId : userMatch.homeId;
      userMatch.homeGoals = userMatch.homeId === state.userTeamId ? userGoals : oppGoals;
      userMatch.awayGoals = userMatch.awayId === state.userTeamId ? userGoals : oppGoals;
      userMatch.played = true;
      state.lastResult = { userGoals, oppGoals, opponentId: oppId, round: 'group' };
    }

    // Simulate one matchday across all groups for unplayed matches up to this round
    for (const g of state.groups) {
      const playedCountForGroup = g.id === userGroup.id ? state.groupMatchIndex + 1 : state.groupMatchIndex + 1;
      const targetPlayed = Math.min(6, playedCountForGroup * 2);
      let currentPlayed = g.matches.filter((m) => m.played).length;
      for (const m of g.matches) {
        if (currentPlayed >= targetPlayed) break;
        if (m.played) continue;
        if (m.homeId === state.userTeamId || m.awayId === state.userTeamId) continue;
        const sim = simulateAIMatch(m.homeId, m.awayId, true);
        m.homeGoals = sim.homeGoals;
        m.awayGoals = sim.awayGoals;
        m.played = true;
        currentPlayed++;
      }
      g.standings = computeGroupStandings(g);
    }

    state.groupMatchIndex += 1;
    const nextGroupMatch = findNextUserGroupMatch(state);
    if (nextGroupMatch) {
      state.nextOpponentId = nextGroupMatch.homeId === state.userTeamId ? nextGroupMatch.awayId : nextGroupMatch.homeId;
    } else {
      // Ensure all remaining group matches are played
      for (const g of state.groups) {
        for (const m of g.matches) {
          if (!m.played) {
            const sim = simulateAIMatch(m.homeId, m.awayId, true);
            m.homeGoals = sim.homeGoals;
            m.awayGoals = sim.awayGoals;
            m.played = true;
          }
        }
        g.standings = computeGroupStandings(g);
      }
      // Build Quarter-Finals (A1 vs B2, C1 vs D2, B1 vs A2, D1 vs C2)
      const [gA, gB, gC, gD] = state.groups;
      state.knockout.qf = [
        { id: 'qf-1', homeId: gA.standings[0].teamId, awayId: gB.standings[1].teamId, homeGoals: null, awayGoals: null, round: 'qf', played: false },
        { id: 'qf-2', homeId: gC.standings[0].teamId, awayId: gD.standings[1].teamId, homeGoals: null, awayGoals: null, round: 'qf', played: false },
        { id: 'qf-3', homeId: gB.standings[0].teamId, awayId: gA.standings[1].teamId, homeGoals: null, awayGoals: null, round: 'qf', played: false },
        { id: 'qf-4', homeId: gD.standings[0].teamId, awayId: gC.standings[1].teamId, homeGoals: null, awayGoals: null, round: 'qf', played: false },
      ];
      const userQF = state.knockout.qf.find((m) => m.homeId === state.userTeamId || m.awayId === state.userTeamId);
      if (userQF) {
        state.currentRound = 'qf';
        state.nextOpponentId = userQF.homeId === state.userTeamId ? userQF.awayId : userQF.homeId;
      } else {
        state.currentRound = 'eliminated';
        state.nextOpponentId = null;
      }
    }
    return { state, wonByPenalty };
  }

  // Knockout rounds: qf -> sf -> final -> champion
  const round = state.currentRound;
  if (round === 'qf' || round === 'sf' || round === 'final') {
    const list = state.knockout[round];
    const userMatch = list.find((m) => m.homeId === state.userTeamId || m.awayId === state.userTeamId);
    let userWon = userGoals > oppGoals;
    if (userGoals === oppGoals) {
      const oppId = userMatch
        ? userMatch.homeId === state.userTeamId
          ? userMatch.awayId
          : userMatch.homeId
        : state.userTeamId;
      const winProb = Math.min(0.75, Math.max(0.35, 0.52 + (getTeamById(state.userTeamId).ovr - getTeamById(oppId).ovr) * 0.015));
      userWon = Math.random() < winProb;
      wonByPenalty = true;
    }

    if (userMatch) {
      const oppId = userMatch.homeId === state.userTeamId ? userMatch.awayId : userMatch.homeId;
      userMatch.homeGoals = userMatch.homeId === state.userTeamId ? userGoals : oppGoals;
      userMatch.awayGoals = userMatch.awayId === state.userTeamId ? userGoals : oppGoals;
      userMatch.played = true;
      state.lastResult = { userGoals, oppGoals, opponentId: oppId, round, wonByPenalty };
    }

    const winners: string[] = [];
    for (const m of list) {
      if (!m.played) {
        const sim = simulateAIMatch(m.homeId, m.awayId, false);
        m.homeGoals = sim.homeGoals;
        m.awayGoals = sim.awayGoals;
        m.played = true;
      }
      if (m.homeId === state.userTeamId || m.awayId === state.userTeamId) {
        winners.push(userWon ? state.userTeamId : m.homeId === state.userTeamId ? m.awayId : m.homeId);
      } else {
        winners.push((m.homeGoals ?? 0) >= (m.awayGoals ?? 0) ? m.homeId : m.awayId);
      }
    }

    if (!userWon) {
      state.currentRound = 'eliminated';
      state.nextOpponentId = null;
      return { state, wonByPenalty };
    }

    if (round === 'qf') {
      state.knockout.sf = [
        { id: 'sf-1', homeId: winners[0], awayId: winners[1], homeGoals: null, awayGoals: null, round: 'sf', played: false },
        { id: 'sf-2', homeId: winners[2], awayId: winners[3], homeGoals: null, awayGoals: null, round: 'sf', played: false },
      ];
      const userSF = state.knockout.sf.find((m) => m.homeId === state.userTeamId || m.awayId === state.userTeamId)!;
      state.currentRound = 'sf';
      state.nextOpponentId = userSF.homeId === state.userTeamId ? userSF.awayId : userSF.homeId;
    } else if (round === 'sf') {
      state.knockout.final = [
        { id: 'final-1', homeId: winners[0], awayId: winners[1], homeGoals: null, awayGoals: null, round: 'final', played: false },
      ];
      const f = state.knockout.final[0];
      state.currentRound = 'final';
      state.nextOpponentId = f.homeId === state.userTeamId ? f.awayId : f.homeId;
    } else if (round === 'final') {
      state.currentRound = 'champion';
      state.nextOpponentId = null;
    }
  }

  return { state, wonByPenalty };
}

export function getRoundLabel(round: KnockoutRound, groupMatchIndex = 0): string {
  switch (round) {
    case 'group':
      return `Vòng bảng · Lượt ${Math.min(3, groupMatchIndex + 1)}/3`;
    case 'qf':
      return 'Tứ kết';
    case 'sf':
      return 'Bán kết';
    case 'final':
      return 'Chung kết';
    case 'champion':
      return 'Vô địch';
    case 'eliminated':
      return 'Đã dừng bước';
  }
}

export function saveTournament(state: TournamentState): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + state.mode, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function loadTournament(mode: TournamentMode): TournamentState | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + mode);
    if (!raw) return null;
    return JSON.parse(raw) as TournamentState;
  } catch {
    return null;
  }
}

export function clearTournament(mode: TournamentMode): void {
  try {
    localStorage.removeItem(STORAGE_PREFIX + mode);
  } catch {
    // ignore
  }
}
