import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { Lobby } from './components/Lobby';
import { MatchResultModal, PauseModal } from './components/MatchOverlays';
import { RotatePrompt } from './components/RotatePrompt';
import { SoccerEngine } from './game/engine';
import { getTeamById, getTeamsByMode } from './game/teams';
import {
  clearTournament,
  createTournament,
  getRoundLabel,
  loadTournament,
  recordUserMatchResult,
  saveTournament,
} from './game/tournament';
import type {
  GameScreen,
  HudSnapshot,
  MatchResultSummary,
  MatchStats,
  PlayerPosition,
  TournamentMode,
  TournamentState,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  homeScore: 0,
  awayScore: 0,
  matchSeconds: 0,
  possession: 'loose',
  stamina: 100,
  shotCharge: 0,
  callForPassActive: false,
  teamPressActive: false,
  bannerText: null,
  bannerKind: null,
  isSprinting: false,
  scoreFlash: null,
};

function getInitialTournament(mode: TournamentMode): TournamentState {
  const saved = loadTournament(mode);
  if (saved) return saved;
  const defaultTeam = getTeamsByMode(mode)[0].id;
  const created = createTournament(mode, defaultTeam, 'ST');
  saveTournament(created);
  return created;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SoccerEngine | null>(null);

  const [mode, setMode] = useState<TournamentMode>('champions');
  const [tournament, setTournament] = useState<TournamentState>(() => getInitialTournament('champions'));
  const [screen, setScreen] = useState<GameScreen>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);
  const [matchResult, setMatchResult] = useState<MatchResultSummary | null>(null);

  const tournamentRef = useRef(tournament);
  tournamentRef.current = tournament;
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const userTeam = getTeamById(tournament.userTeamId);
  const opponentTeam = tournament.nextOpponentId
    ? getTeamById(tournament.nextOpponentId)
    : getTeamsByMode(mode).find((t) => t.id !== userTeam.id) ?? userTeam;

  // Keep body data-state synced for shell/testability
  useEffect(() => {
    document.body.dataset.state = screen;
  }, [screen]);

  // Mount Three.js engine ONCE inside isolated sibling div
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new SoccerEngine(el, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onMatchEnd: (homeGoals: number, awayGoals: number, stats: MatchStats) => {
        const cur = tournamentRef.current;
        const oppId = cur.nextOpponentId ?? getTeamsByMode(cur.mode).find((t) => t.id !== cur.userTeamId)!.id;
        const prevRoundLabel = getRoundLabel(cur.currentRound, cur.groupMatchIndex);
        const { state: updated, wonByPenalty } = recordUserMatchResult(cur, homeGoals, awayGoals);
        saveTournament(updated);
        setTournament(updated);
        setMatchResult({
          homeTeam: getTeamById(cur.userTeamId),
          awayTeam: getTeamById(oppId),
          homeGoals,
          awayGoals,
          wonByPenalty,
          roundLabel: prevRoundLabel,
          stats,
          tournamentStatus: updated.currentRound,
        });
        setScreen('gameover');
      },
    });

    engineRef.current = engine;

    const initT = tournamentRef.current;
    const initHome = getTeamById(initT.userTeamId);
    const initAway = initT.nextOpponentId
      ? getTeamById(initT.nextOpponentId)
      : getTeamsByMode(initT.mode).find((t) => t.id !== initHome.id)!;
    engine.configureMatch(initT.mode, initHome, initAway, initT.position);

    // Support ?autostart=1 to jump directly into active gameplay
    if (window.location.search.includes('autostart=1')) {
      engine.startMatch();
      setScreen('playing');
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Re-configure engine pitch/kits whenever lobby selection changes
  useEffect(() => {
    if (!engineRef.current || screen !== 'title') return;
    engineRef.current.configureMatch(tournament.mode, userTeam, opponentTeam, tournament.position);
  }, [tournament.mode, tournament.userTeamId, tournament.nextOpponentId, tournament.position, screen, userTeam, opponentTeam]);

  const handleStartMatch = useCallback(() => {
    const t = tournamentRef.current;
    if (t.currentRound === 'champion' || t.currentRound === 'eliminated') return;
    const eng = engineRef.current;
    if (!eng) return;
    const home = getTeamById(t.userTeamId);
    const away = t.nextOpponentId
      ? getTeamById(t.nextOpponentId)
      : getTeamsByMode(t.mode).find((x) => x.id !== home.id)!;
    eng.configureMatch(t.mode, home, away, t.position);
    eng.startMatch();
    // Try locking supported mobile browsers to landscape mode cleanly
    try {
      const orient = window.screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      orient?.lock?.('landscape')?.catch?.(() => {});
    } catch {
      // ignore unsupported orientation lock
    }
    (document.activeElement as HTMLElement | null)?.blur?.();
    setMatchResult(null);
    setScreen('playing');
  }, []);

  // Keyboard shortcuts for Title Start, Pause (P/Esc), Mute (M)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') {
        if (engineRef.current) setMuted(engineRef.current.toggleMute());
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        if (screenRef.current === 'playing') {
          engineRef.current?.setScreen('paused');
          setScreen('paused');
        } else if (screenRef.current === 'paused') {
          engineRef.current?.setScreen('playing');
          setScreen('playing');
        }
      } else if (screenRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        if (document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault();
          handleStartMatch();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleStartMatch]);

  const handleModeChange = (nextMode: TournamentMode) => {
    setMode(nextMode);
    const nextT = getInitialTournament(nextMode);
    setTournament(nextT);
  };

  const handleSelectTeam = (teamId: string) => {
    // Switching team starts a fresh bracket for that team
    const fresh = createTournament(mode, teamId, tournament.position);
    saveTournament(fresh);
    setTournament(fresh);
  };

  const handleSelectPosition = (pos: PlayerPosition) => {
    const updated = { ...tournament, position: pos };
    saveTournament(updated);
    setTournament(updated);
  };

  const handleResetTournament = () => {
    clearTournament(mode);
    const fresh = createTournament(mode, tournament.userTeamId, tournament.position);
    saveTournament(fresh);
    setTournament(fresh);
  };

  const handlePause = () => {
    engineRef.current?.setScreen('paused');
    setScreen('paused');
  };

  const handleResume = () => {
    engineRef.current?.setScreen('playing');
    setScreen('playing');
  };

  const handleRestartMatch = () => {
    handleStartMatch();
  };

  const handleReturnLobby = () => {
    engineRef.current?.setScreen('title');
    setMatchResult(null);
    setScreen('title');
  };

  const handleToggleMute = () => {
    if (!engineRef.current) return;
    setMuted(engineRef.current.toggleMute());
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#070d16]">
      {/* Isolated WebGL Canvas Container */}
      <div
        ref={mountRef}
        data-testid="soccer-canvas"
        className="absolute inset-0 w-full h-full"
      />

      {screen === 'title' && (
        <Lobby
          mode={mode}
          selectedTeamId={tournament.userTeamId}
          position={tournament.position}
          tournament={tournament}
          onModeChange={handleModeChange}
          onSelectTeam={handleSelectTeam}
          onSelectPosition={handleSelectPosition}
          onStartMatch={handleStartMatch}
          onResetTournament={handleResetTournament}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && (
        <GameHud
          homeTeam={userTeam}
          awayTeam={opponentTeam}
          roundLabel={getRoundLabel(tournament.currentRound, tournament.groupMatchIndex)}
          hud={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onBindMinimap={(c) => engineRef.current?.setMinimapCanvas(c)}
          onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)}
          onSprint={(active) => engineRef.current?.setSprint(active)}
          onRotateLook={(dx, dy) => engineRef.current?.rotateLook(dx, dy)}
          onGroundPass={() => engineRef.current?.triggerGroundPass()}
          onThroughBall={() => engineRef.current?.triggerThroughBall()}
          onKnockOn={() => engineRef.current?.triggerKnockOn()}
          onShotStart={() => engineRef.current?.startShotCharge()}
          onShotEnd={() => engineRef.current?.releaseShotCharge()}
          onCallPass={() => engineRef.current?.triggerCallForPass()}
          onTeamPress={() => engineRef.current?.triggerTeamPress()}
          onTackle={() => engineRef.current?.triggerTackle()}
        />
      )}

      {screen === 'paused' && (
        <PauseModal
          onResume={handleResume}
          onRestart={handleRestartMatch}
          onReturnLobby={handleReturnLobby}
        />
      )}

      {screen === 'gameover' && matchResult && (
        <MatchResultModal
          result={matchResult}
          onNextMatch={handleStartMatch}
          onReturnLobby={handleReturnLobby}
        />
      )}

      <RotatePrompt />
    </div>
  );
}
