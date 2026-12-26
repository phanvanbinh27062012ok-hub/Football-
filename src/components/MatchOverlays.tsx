import { ChevronRight, Home, Play, RotateCcw, Trophy } from 'lucide-react';
import type { MatchResultSummary } from '../game/types';
import { TeamCrest } from './TeamCrest';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onReturnLobby: () => void;
}

export function PauseModal({ onResume, onRestart, onReturnLobby }: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-label="Tạm dừng trận đấu"
    >
      <div className="w-full max-w-xs rounded-2xl border border-white/15 bg-[#0b1322] p-5 text-center shadow-2xl space-y-4">
        <h2 className="font-display text-2xl font-bold text-white tracking-wide">TẠM DỪNG</h2>
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04160d] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Tiếp tục
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Đá lại trận này
          </button>
          <button
            type="button"
            onClick={onReturnLobby}
            className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white font-semibold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Về sảnh chờ
          </button>
        </div>
      </div>
    </div>
  );
}

interface MatchResultModalProps {
  result: MatchResultSummary;
  onNextMatch: () => void;
  onReturnLobby: () => void;
}

export function MatchResultModal({ result, onNextMatch, onReturnLobby }: MatchResultModalProps) {
  const userWon = result.homeGoals > result.awayGoals || (result.homeGoals === result.awayGoals && result.wonByPenalty);
  const draw = result.homeGoals === result.awayGoals && !result.wonByPenalty;
  const passPct =
    result.stats.passesAttempted > 0
      ? Math.round((result.stats.passesCompleted / result.stats.passesAttempted) * 100)
      : 0;

  const isChampion = result.tournamentStatus === 'champion';
  const isEliminated = result.tournamentStatus === 'eliminated';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="Kết quả trận đấu"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0b1322] p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="text-center">
          <div className="text-xs text-slate-400 font-medium">{result.roundLabel}</div>
          <h2 className="font-display text-3xl font-bold mt-1 tracking-wide text-white flex items-center justify-center gap-2">
            {isChampion && <Trophy className="w-7 h-7 text-amber-400" />}
            {isChampion
              ? 'VÔ ĐỊCH GIẢI ĐẤU!'
              : isEliminated
                ? 'DỪNG BƯỚC'
                : userWon
                  ? 'CHIẾN THẮNG!'
                  : draw
                    ? 'HÒA NHAU'
                    : 'THẤT BẠI'}
          </h2>
          {result.wonByPenalty && (
            <div className="text-xs text-amber-300 mt-0.5">Phân định trên chấm luân lưu 11m</div>
          )}
        </div>

        {/* Scoreline */}
        <div className="flex items-center justify-between gap-3 py-3 px-4 rounded-xl bg-slate-950/70 border border-white/10">
          <div className="flex flex-col items-center gap-1.5 flex-1">
            <TeamCrest team={result.homeTeam} size={42} />
            <span className="text-xs font-bold text-white truncate max-w-[100px]">{result.homeTeam.name}</span>
          </div>
          <div className="font-display text-4xl font-bold tabular-nums text-amber-300 px-2">
            {result.homeGoals} - {result.awayGoals}
          </div>
          <div className="flex flex-col items-center gap-1.5 flex-1">
            <TeamCrest team={result.awayTeam} size={42} />
            <span className="text-xs font-bold text-white truncate max-w-[100px]">{result.awayTeam.name}</span>
          </div>
        </div>

        {/* Player Lock Match Stats */}
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-slate-900/80 border border-white/8 p-2.5">
            <div className="font-display text-xl font-bold tabular-nums text-emerald-400">
              {result.stats.goals}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Bàn thắng</div>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/8 p-2.5">
            <div className="font-display text-xl font-bold tabular-nums text-sky-400">
              {result.stats.assists}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Kiến tạo</div>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/8 p-2.5">
            <div className="font-display text-xl font-bold tabular-nums text-amber-300">
              {result.stats.shotsOnTarget}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Trúng đích</div>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-white/8 p-2.5">
            <div className="font-display text-xl font-bold tabular-nums text-slate-100">
              {passPct}%
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Chuyền</div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2">
          {!isChampion && !isEliminated && (
            <button
              type="button"
              data-start="true"
              onClick={onNextMatch}
              className="h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04160d] font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              Trận tiếp theo
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onReturnLobby}
            className="h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm flex items-center justify-center gap-2 border border-white/10 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Về sảnh chờ & bảng đấu
          </button>
        </div>
      </div>
    </div>
  );
}
