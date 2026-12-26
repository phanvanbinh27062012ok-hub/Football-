import { useState } from 'react';
import { ChevronRight, RotateCcw, Shield, Star, Trophy, X } from 'lucide-react';
import { POSITION_LABELS, getTeamById, getTeamsByMode } from '../game/teams';
import { getRoundLabel } from '../game/tournament';
import type { PlayerPosition, TeamData, TournamentMode, TournamentState } from '../game/types';
import { TeamCrest } from './TeamCrest';

interface LobbyProps {
  mode: TournamentMode;
  selectedTeamId: string;
  position: PlayerPosition;
  tournament: TournamentState;
  onModeChange: (mode: TournamentMode) => void;
  onSelectTeam: (teamId: string) => void;
  onSelectPosition: (pos: PlayerPosition) => void;
  onStartMatch: () => void;
  onResetTournament: () => void;
}

function renderStars(stars: number) {
  const full = Math.floor(stars);
  const half = stars - full >= 0.5;
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-400" aria-label={`${stars} sao`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className="w-3 h-3"
          fill={i < full ? 'currentColor' : i === full && half ? 'rgba(251,191,36,0.45)' : 'none'}
          strokeWidth={1.8}
        />
      ))}
    </span>
  );
}

function StatBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(15, Math.min(100, ((value - 60) / 35) * 100));
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-xs text-slate-400">{label}</span>
      <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{
            width: `${pct}%`,
            backgroundColor: value >= 86 ? '#22c55e' : value >= 79 ? '#eab308' : '#38bdf8',
          }}
        />
      </div>
      <span className="w-7 text-right text-xs font-semibold tabular-nums text-slate-100">{value}</span>
    </div>
  );
}

export function Lobby({
  mode,
  selectedTeamId,
  position,
  tournament,
  onModeChange,
  onSelectTeam,
  onSelectPosition,
  onStartMatch,
  onResetTournament,
}: LobbyProps) {
  const [showBracket, setShowBracket] = useState(false);

  const teams = getTeamsByMode(mode);
  const userTeam: TeamData = getTeamById(selectedTeamId);
  const opponentTeam: TeamData = tournament.nextOpponentId
    ? getTeamById(tournament.nextOpponentId)
    : teams.find((t) => t.id !== userTeam.id) ?? teams[0];

  const isTournamentDone =
    tournament.currentRound === 'champion' || tournament.currentRound === 'eliminated';

  const userGroup =
    tournament.groups.find((g) => g.teamIds.includes(tournament.userTeamId)) ?? tournament.groups[0];

  return (
    <div className="lobby-shell fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5 lg:p-6 bg-gradient-to-b from-[#070d16]/75 via-[#070d16]/50 to-[#070d16]/90 overflow-y-auto lobby-scroll safe-area-hud">
      {/* Top compact emblem & mode switch */}
      <div className="flex flex-wrap items-center justify-between gap-2 max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-400 text-[#070d16] flex items-center justify-center shadow-lg">
            <svg viewBox="0 0 24 24" className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="9.5" />
              <polygon points="12,7 16.5,10.2 14.8,15.5 9.2,15.5 7.5,10.2" fill="currentColor" />
            </svg>
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-white leading-none">
              SÂN CỎ 3D
            </h1>
            <p className="lobby-header-sub text-[11px] sm:text-xs text-slate-300 mt-0.5">
              Bóng đá góc nhìn thứ nhất · 7v7
            </p>
          </div>
        </div>

        {/* Tournament Mode Segmented Control */}
        <div
          className="flex items-center gap-1 p-1 rounded-xl border border-white/10"
          style={{ backgroundColor: 'rgba(10, 18, 32, 0.88)' }}
          role="tablist"
          aria-label="Chọn giải đấu"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'champions'}
            onClick={() => onModeChange('champions')}
            className={`px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              mode === 'champions'
                ? 'bg-sky-500 text-[#061224]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Cúp CLB châu Âu
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'worldcup'}
            onClick={() => onModeChange('worldcup')}
            className={`px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              mode === 'worldcup'
                ? 'bg-amber-400 text-[#09121e]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Vô địch Quốc gia
          </button>
        </div>
      </div>

      {/* Main Split Lobby Workspace */}
      <div className="lobby-grid max-w-6xl w-full mx-auto grid grid-cols-1 md:grid-cols-12 gap-3 lg:gap-4 my-3 items-stretch">
        {/* Left: Team Roster Selector (7 cols) */}
        <section
          className="lobby-roster-panel md:col-span-7 rounded-2xl border border-white/10 p-3 sm:p-4 flex flex-col max-h-[340px] md:max-h-[520px]"
          style={{ backgroundColor: 'rgba(9, 16, 29, 0.84)' }}
        >
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-100">
              {mode === 'champions' ? 'Chọn Câu lạc bộ (16 đội)' : 'Chọn Đội tuyển Quốc gia (16 đội)'}
            </h2>
            <span className="text-[11px] text-slate-400">3★ – 5★</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 overflow-y-auto lobby-scroll pr-1">
            {teams.map((t) => {
              const active = t.id === selectedTeamId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTeam(t.id)}
                  className={`flex flex-col items-center gap-1 p-1.5 sm:p-2 rounded-xl border text-center transition-all cursor-pointer ${
                    active
                      ? 'border-amber-400 bg-amber-400/15 text-white'
                      : 'border-white/8 bg-slate-900/65 text-slate-200 hover:border-white/25 hover:bg-slate-800/80'
                  }`}
                >
                  <TeamCrest team={t} size={28} />
                  <div className="w-full min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold truncate">{t.name}</div>
                    <div className="flex items-center justify-center gap-1 mt-0.5 text-[10px] sm:text-[11px] text-slate-400">
                      <span className="tabular-nums font-bold text-slate-100">{t.ovr}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-400">{t.stars}★</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Position, Selected Team OVR, Next Fixture & Start CTA (5 cols) */}
        <section
          className="lobby-detail-panel md:col-span-5 rounded-2xl border border-white/10 p-3.5 sm:p-4 flex flex-col justify-between gap-3 overflow-y-auto lobby-scroll"
          style={{ backgroundColor: 'rgba(9, 16, 29, 0.88)' }}
        >
          {/* Selected Team Stats */}
          <div>
            <div className="lobby-stats-compact flex items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <TeamCrest team={userTeam} size={46} />
                <div className="min-w-0">
                  <div className="text-lg font-bold text-white truncate">{userTeam.name}</div>
                  <div className="flex items-center gap-2 mt-0.5">
                    {renderStars(userTeam.stars)}
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-300">Bảng {userGroup?.id ?? 'A'}</span>
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[11px] text-slate-400">Tổng OVR</div>
                <div className="font-display text-4xl font-bold leading-none text-amber-400 tabular-nums">
                  {userTeam.ovr}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 mt-3">
              <StatBar label="Công" value={userTeam.att} />
              <StatBar label="Giữa" value={userTeam.mid} />
              <StatBar label="Thủ" value={userTeam.def} />
            </div>

            {/* Position Selector */}
            <div className="lobby-pos-block mt-4">
              <div className="text-xs text-slate-400 mb-1.5">Vị trí nhập vai (Cố định 1 cầu thủ)</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['ST', 'CAM', 'RW'] as PlayerPosition[]).map((pos) => {
                  const info = POSITION_LABELS[pos];
                  const active = position === pos;
                  return (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => onSelectPosition(pos)}
                      className={`lobby-pos-btn p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-white'
                          : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">{info.code}</div>
                      <div className="text-[10px] leading-tight mt-0.5 text-slate-200 truncate">
                        {info.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Upcoming Fixture & Actions */}
          <div className="lobby-footer-cta pt-3 border-t border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-300 font-medium inline-flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                {getRoundLabel(tournament.currentRound, tournament.groupMatchIndex)}
              </span>
              <button
                type="button"
                onClick={() => setShowBracket(true)}
                className="text-sky-300 hover:text-sky-200 font-medium cursor-pointer whitespace-nowrap"
              >
                Xem bảng đấu
              </button>
            </div>

            {!isTournamentDone ? (
              <div className="lobby-fixture-row flex items-center justify-between gap-2 py-2 px-3 rounded-xl bg-slate-950/60 border border-white/8">
                <div className="flex items-center gap-2 min-w-0">
                  <TeamCrest team={userTeam} size={24} />
                  <span className="text-xs font-bold truncate">{userTeam.shortName}</span>
                  <span className="text-[11px] text-slate-400 tabular-nums">{userTeam.ovr}</span>
                </div>
                <span className="text-xs font-bold text-slate-400">VS</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] text-slate-400 tabular-nums">{opponentTeam.ovr}</span>
                  <span className="text-xs font-bold truncate">{opponentTeam.shortName}</span>
                  <TeamCrest team={opponentTeam} size={24} />
                </div>
              </div>
            ) : (
              <div className="py-2.5 px-3 rounded-xl bg-slate-950/70 border border-amber-400/40 text-center text-xs font-semibold text-amber-300">
                {tournament.currentRound === 'champion'
                  ? `Chúc mừng! ${userTeam.name} đã vô địch!`
                  : 'Giải đấu đã kết thúc. Bấm Giải mới để chinh phục lại!'}
              </div>
            )}

            <div className="flex items-center gap-2">
              {isTournamentDone ? (
                <button
                  type="button"
                  onClick={onResetTournament}
                  className="lobby-start-btn flex-1 h-12 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#070d16] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Khởi tạo giải mới
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    data-start="true"
                    onClick={onStartMatch}
                    className="lobby-start-btn flex-1 h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04140b] font-bold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-lg"
                  >
                    Vào trận
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onResetTournament}
                    title="Tạo giải mới"
                    aria-label="Tạo giải mới"
                    className="lobby-start-btn h-12 px-3 rounded-xl border border-white/15 bg-slate-900/70 hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom flat control hint */}
      <div className="lobby-hint-bar max-w-6xl w-full mx-auto text-center text-[11px] text-slate-400">
        Điện thoại (Màn hình ngang): Joystick trái di chuyển · Vuốt phải xoay góc nhìn · Nút thông minh tự đổi theo bóng &nbsp;·&nbsp; Máy tính: WASD · Shift chạy · F xin bóng/chuyền · G áp sát/chọc khe · Space giữ sút xoáy / tắc bóng
      </div>

      {/* Group Stage & Knockout Bracket Modal */}
      {showBracket && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label="Bảng đấu và nhánh loại trực tiếp"
        >
          <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto lobby-scroll rounded-2xl border border-white/15 bg-[#0b1322] p-4 sm:p-5">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  {mode === 'champions' ? 'Cúp CLB châu Âu' : 'Vô địch Quốc gia'} — Bảng đấu & Vòng loại
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng bảng đấu"
                onClick={() => setShowBracket(false)}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {tournament.groups.map((g) => (
                <div key={g.id} className="rounded-xl border border-white/10 bg-slate-950/60 p-3">
                  <div className="text-xs font-bold text-amber-400 mb-2">Bảng {g.id}</div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-400 border-b border-white/10">
                        <th className="text-left pb-1 font-normal">Đội</th>
                        <th className="text-center pb-1 font-normal w-7">Tr</th>
                        <th className="text-center pb-1 font-normal w-9">HS</th>
                        <th className="text-right pb-1 font-normal w-8">Điểm</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.standings.map((s, idx) => {
                        const team = getTeamById(s.teamId);
                        const isMe = s.teamId === tournament.userTeamId;
                        const gd = s.gf - s.ga;
                        return (
                          <tr
                            key={s.teamId}
                            className={`border-b border-white/5 last:border-0 ${
                              isMe ? 'text-amber-300 font-semibold' : idx < 2 ? 'text-emerald-300' : 'text-slate-300'
                            }`}
                          >
                            <td className="py-1.5 truncate max-w-[130px]">{idx + 1}. {team.name}</td>
                            <td className="py-1.5 text-center tabular-nums">{s.played}</td>
                            <td className="py-1.5 text-center tabular-nums">{gd > 0 ? `+${gd}` : gd}</td>
                            <td className="py-1.5 text-right tabular-nums font-bold">{s.pts}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>

            {(tournament.knockout.qf.length > 0 || tournament.knockout.sf.length > 0) && (
              <div className="mt-4 pt-4 border-t border-white/10 space-y-3">
                <div className="text-xs font-bold text-sky-300">Vòng loại trực tiếp</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  {(['qf', 'sf', 'final'] as const).map((r) => {
                    const list = tournament.knockout[r];
                    if (list.length === 0) return null;
                    const label = r === 'qf' ? 'Tứ kết' : r === 'sf' ? 'Bán kết' : 'Chung kết';
                    return (
                      <div key={r} className="space-y-1.5">
                        <div className="text-[11px] text-slate-400 font-semibold">{label}</div>
                        {list.map((m) => {
                          const h = getTeamById(m.homeId);
                          const a = getTeamById(m.awayId);
                          return (
                            <div
                              key={m.id}
                              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-white/8"
                            >
                              <span className="truncate">{h.shortName}</span>
                              <span className="tabular-nums font-bold text-amber-300">
                                {m.played ? `${m.homeGoals} - ${m.awayGoals}` : 'vs'}
                              </span>
                              <span className="truncate">{a.shortName}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
