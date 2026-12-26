export type GameScreen = 'title' | 'playing' | 'paused' | 'gameover';

export type PlayerPosition = 'ST' | 'CAM' | 'RW';

export type TournamentMode = 'champions' | 'worldcup';

export type KnockoutRound = 'group' | 'qf' | 'sf' | 'final' | 'champion' | 'eliminated';

export type PossessionState = 'player' | 'teammate' | 'opponent' | 'loose';

export interface TeamData {
  id: string;
  name: string;
  shortName: string;
  mode: TournamentMode;
  stars: number; // 3 | 3.5 | 4 | 4.5 | 5
  ovr: number;
  att: number;
  mid: number;
  def: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  gkColor: string;
  badgeStyle: 'solid' | 'stripes' | 'split' | 'sash';
}

export interface GroupStanding {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  pts: number;
}

export interface GroupData {
  id: string; // 'A' | 'B' | 'C' | 'D'
  teamIds: string[];
  standings: GroupStanding[];
  matches: ScheduledMatch[];
}

export interface ScheduledMatch {
  id: string;
  homeId: string;
  awayId: string;
  homeGoals: number | null;
  awayGoals: number | null;
  round: 'group' | 'qf' | 'sf' | 'final';
  played: boolean;
}

export interface TournamentState {
  mode: TournamentMode;
  userTeamId: string;
  position: PlayerPosition;
  groups: GroupData[];
  knockout: {
    qf: ScheduledMatch[];
    sf: ScheduledMatch[];
    final: ScheduledMatch[];
  };
  currentRound: KnockoutRound;
  groupMatchIndex: number; // 0..2 for user
  nextOpponentId: string | null;
  lastResult: {
    userGoals: number;
    oppGoals: number;
    opponentId: string;
    round: 'group' | 'qf' | 'sf' | 'final';
    wonByPenalty?: boolean;
  } | null;
}

export interface MatchStats {
  goals: number;
  assists: number;
  shotsOnTarget: number;
  passesCompleted: number;
  passesAttempted: number;
  tacklesWon: number;
}

export interface MatchResultSummary {
  homeTeam: TeamData;
  awayTeam: TeamData;
  homeGoals: number;
  awayGoals: number;
  wonByPenalty: boolean;
  roundLabel: string;
  stats: MatchStats;
  tournamentStatus: KnockoutRound;
}

export interface HudSnapshot {
  homeScore: number;
  awayScore: number;
  matchSeconds: number; // 0..150 real seconds -> mapped to 0'..90'
  possession: PossessionState;
  stamina: number; // 0..100
  shotCharge: number; // 0..1
  callForPassActive: boolean;
  teamPressActive: boolean;
  bannerText: string | null;
  bannerKind: 'goal' | 'info' | 'save' | 'danger' | null;
  isSprinting: boolean;
  scoreFlash: 'home' | 'away' | null;
}

export interface AIStats {
  speed: number;
  sprintSpeed: number;
  passAccuracy: number; // 0..1
  shotAccuracy: number; // 0..1
  shotPower: number;
  decisionInterval: number; // seconds
  pressAggression: number; // 0..1
  gkReaction: number; // 0..1
  gkReach: number; // meters
  interceptionRadius: number;
}
