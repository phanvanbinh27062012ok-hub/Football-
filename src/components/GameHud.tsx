import { useEffect, useRef, useState } from 'react';
import { Pause, Volume2, VolumeX } from 'lucide-react';
import { formatMatchClock } from '../game/rules';
import type { HudSnapshot, TeamData } from '../game/types';

interface GameHudProps {
  homeTeam: TeamData;
  awayTeam: TeamData;
  roundLabel: string;
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onBindMinimap: (canvas: HTMLCanvasElement | null) => void;
  onJoystick: (x: number, y: number) => void;
  onSprint: (active: boolean) => void;
  onRotateLook: (dx: number, dy: number) => void;
  onGroundPass: () => void;
  onThroughBall: () => void;
  onKnockOn: () => void;
  onShotStart: () => void;
  onShotEnd: () => void;
  onCallPass: () => void;
  onTeamPress: () => void;
  onTackle: () => void;
}

export function GameHud({
  homeTeam,
  awayTeam,
  roundLabel,
  hud,
  muted,
  onToggleMute,
  onPause,
  onBindMinimap,
  onJoystick,
  onSprint,
  onRotateLook,
  onGroundPass,
  onThroughBall,
  onKnockOn,
  onShotStart,
  onShotEnd,
  onCallPass,
  onTeamPress,
  onTackle,
}: GameHudProps) {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const lookLastPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    onBindMinimap(minimapRef.current);
    return () => onBindMinimap(null);
  }, [onBindMinimap]);

  const hasBall = hud.possession === 'player';

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    updateJoyFromClient(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoyFromClient(e.clientX, e.clientY);
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setKnobPos({ x: 0, y: 0 });
    onJoystick(0, 0);
  };

  const updateJoyFromClient = (cx: number, cy: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const maxR = rect.width * 0.4;
    let dx = cx - centerX;
    let dy = cy - centerY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobPos({ x: dx, y: dy });
    onJoystick(dx / maxR, dy / maxR);
  };

  const handleLookStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lookLastPos.current.x;
    const dy = e.clientY - lookLastPos.current.y;
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    onRotateLook(dx, dy);
  };

  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current === e.pointerId) {
      lookPointerId.current = null;
    }
  };

  const possLabel =
    hud.possession === 'player'
      ? 'Bạn giữ bóng'
      : hud.possession === 'teammate'
        ? 'Đồng đội'
        : hud.possession === 'opponent'
          ? 'Đối thủ'
          : 'Tranh chấp';

  const ringRadius = 32;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - hud.shotCharge);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden safe-area-hud">
      {/* Right-half touch free swipe-to-look layer */}
      <div
        className="absolute top-0 right-0 bottom-0 left-[44%] pointer-events-auto touch-none-strict"
        onPointerDown={handleLookStart}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookEnd}
        onPointerCancel={handleLookEnd}
        aria-hidden="true"
      />

      {/* TOP LEFT: Broadcast Scoreboard & Match Clock */}
      <div className="absolute top-2.5 left-2.5 sm:top-3.5 sm:left-3.5 flex flex-col gap-1">
        <div
          className="flex items-center rounded-lg overflow-hidden border border-white/15 shadow-lg"
          style={{ backgroundColor: 'rgba(7, 13, 22, 0.88)' }}
        >
          <div className="flex items-center gap-1.5 px-2.5 py-1.5">
            <span
              className="w-2 h-4 rounded-sm"
              style={{ backgroundColor: homeTeam.primaryColor }}
            />
            <span className="font-display font-bold text-sm sm:text-base tracking-wide text-white">
              {homeTeam.shortName}
            </span>
          </div>
          <div
            className={`px-2.5 py-1.5 font-display text-base sm:text-lg font-bold tabular-nums transition-colors ${
              hud.scoreFlash === 'home'
                ? 'bg-emerald-500 text-[#051a0f]'
                : hud.scoreFlash === 'away'
                  ? 'bg-red-500 text-white'
                  : 'bg-slate-800 text-amber-300'
            }`}
          >
            {hud.homeScore} - {hud.awayScore}
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1.5">
            <span className="font-display font-bold text-sm sm:text-base tracking-wide text-white">
              {awayTeam.shortName}
            </span>
            <span
              className="w-2 h-4 rounded-sm"
              style={{ backgroundColor: awayTeam.primaryColor }}
            />
          </div>
          <div className="px-2.5 py-1.5 border-l border-white/10 font-display text-sm sm:text-base font-bold tabular-nums text-emerald-300">
            {formatMatchClock(hud.matchSeconds)}
          </div>
        </div>
        <div className="text-[10px] sm:text-[11px] font-medium text-slate-200 drop-shadow px-1">
          {roundLabel} · {possLabel}
        </div>
        {/* Mobile Stamina Gauge right below scoreboard (zero overlap with touch controls) */}
        <div className="flex sm:hidden items-center gap-1.5 px-1 mt-0.5 w-36">
          <div className="flex-1 h-1.5 rounded-full bg-slate-950/80 border border-white/15 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-100"
              style={{
                width: `${hud.stamina}%`,
                backgroundColor:
                  hud.stamina > 50 ? '#22c55e' : hud.stamina > 25 ? '#eab308' : '#ef4444',
              }}
            />
          </div>
          <span className="text-[10px] font-semibold text-slate-200 tabular-nums drop-shadow">
            {hud.stamina}%
          </span>
        </div>
      </div>

      {/* TOP RIGHT: Mini-map Radar + Utility Icon Buttons */}
      <div className="absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 flex items-start gap-2">
        <div className="flex flex-col gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            className="w-9 h-9 rounded-lg border border-white/15 flex items-center justify-center text-slate-100 hover:bg-slate-800 cursor-pointer"
            style={{ backgroundColor: 'rgba(7, 13, 22, 0.85)' }}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Tạm dừng trận đấu"
            className="w-9 h-9 rounded-lg border border-white/15 flex items-center justify-center text-slate-100 hover:bg-slate-800 cursor-pointer"
            style={{ backgroundColor: 'rgba(7, 13, 22, 0.85)' }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        <div
          className="rounded-lg overflow-hidden border border-white/25 shadow-lg"
          style={{ backgroundColor: 'rgba(7, 13, 22, 0.88)' }}
        >
          <canvas
            ref={minimapRef}
            width={92}
            height={128}
            className="w-[66px] h-[92px] lg:w-[92px] lg:h-[128px] block"
            aria-label="Bản đồ ra-đa sân bóng"
          />
        </div>
      </div>

      {/* Transient Event Banner (Goal / Call Pass / Save) */}
      {hud.bannerText && (
        <div className="absolute top-[19%] left-1/2 -translate-x-1/2 pointer-events-none max-w-[92vw]">
          <div
            className={`px-3.5 py-1.5 rounded-lg font-display font-bold tracking-wider shadow-xl border whitespace-nowrap ${
              hud.bannerKind === 'goal'
                ? 'text-lg sm:text-3xl bg-amber-400 text-[#070d16] border-amber-200'
                : hud.bannerKind === 'danger'
                  ? 'text-sm sm:text-xl bg-red-600 text-white border-red-300'
                  : hud.bannerKind === 'save'
                    ? 'text-xs sm:text-lg bg-sky-500 text-[#041322] border-sky-200'
                    : 'text-xs sm:text-base bg-slate-900/90 text-emerald-300 border-emerald-400/50'
            }`}
          >
            {hud.bannerText}
          </div>
        </div>
      )}

      {/* Subtle Aim Reticle Dot at center */}
      <div
        className="fixed left-1/2 top-[48%] -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full pointer-events-none"
        style={{
          backgroundColor: hasBall ? 'rgba(250,204,21,0.75)' : 'rgba(255,255,255,0.4)',
          boxShadow: '0 0 3px rgba(0,0,0,0.8)',
        }}
        aria-hidden="true"
      />

      {/* BOTTOM LEFT: Virtual Joystick + Sprint Button (side-by-side in landscape!) */}
      <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-5 flex flex-row items-end gap-2.5 sm:gap-3 pointer-events-auto">
        <div
          ref={joyBaseRef}
          onPointerDown={handleJoyStart}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyEnd}
          onPointerCancel={handleJoyEnd}
          className="relative w-22 h-22 sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-full border-2 border-white/25 touch-none-strict flex items-center justify-center"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.42)' }}
          aria-label="Cần điều khiển di chuyển"
        >
          <div className="w-2 h-2 rounded-full bg-white/30" />
          <div
            className="absolute w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/80 border-2 border-slate-900 shadow-md pointer-events-none"
            style={{
              transform: `translate3d(${knobPos.x}px, ${knobPos.y}px, 0)`,
            }}
          />
        </div>

        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            onSprint(true);
          }}
          onPointerUp={() => onSprint(false)}
          onPointerCancel={() => onSprint(false)}
          className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 font-bold text-[11px] leading-tight touch-none-strict cursor-pointer transition-colors ${
            hud.isSprinting
              ? 'bg-amber-400 border-amber-200 text-[#070d16]'
              : 'bg-slate-900/75 border-white/30 text-white'
          }`}
          aria-label="Chạy nước rút"
        >
          Chạy
          <br />
          nhanh
        </button>
      </div>

      {/* BOTTOM CENTER: Compact Stamina Gauge (desktop / landscape only) */}
      <div className="hidden sm:flex absolute bottom-3 left-1/2 -translate-x-1/2 flex-col items-center gap-1 w-44">
        <div className="w-full h-2 rounded-full bg-slate-950/80 border border-white/15 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-100"
            style={{
              width: `${hud.stamina}%`,
              backgroundColor:
                hud.stamina > 50 ? '#22c55e' : hud.stamina > 25 ? '#eab308' : '#ef4444',
            }}
          />
        </div>
        <span className="text-[10px] font-semibold text-slate-200 drop-shadow">
          Thể lực {hud.stamina}%
        </span>
      </div>

      {/* BOTTOM RIGHT: Smart Context-Sensitive Action Buttons */}
      <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-5 pointer-events-auto">
        {hasBall ? (
          /* ON BALL: Sút xoáy (Hold), Chuyền sệt, Chọc khe, Đẩy bóng */
          <div className="relative w-40 h-32 sm:w-44 sm:h-36 lg:w-48 lg:h-40">
            {/* Primary Hold-to-Charge Curved Shot */}
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onShotStart();
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onShotEnd();
              }}
              onPointerCancel={() => onShotEnd()}
              className="absolute bottom-0 right-0 w-[68px] h-[68px] sm:w-[72px] sm:h-[72px] lg:w-20 lg:h-20 rounded-full bg-amber-400 text-[#070d16] font-bold text-xs leading-tight border-2 border-amber-200 shadow-lg flex items-center justify-center touch-none-strict cursor-pointer active:scale-95"
              aria-label="Giữ để sút xoáy"
            >
              {hud.shotCharge > 0 && (
                <svg
                  className="absolute inset-0 -rotate-90 w-full h-full pointer-events-none"
                  viewBox="0 0 72 72"
                >
                  <circle
                    cx="36"
                    cy="36"
                    r={ringRadius}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="5"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
              )}
              <span>
                Sút
                <br />
                xoáy
              </span>
            </button>

            {/* Ground Pass */}
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                onGroundPass();
              }}
              className="absolute bottom-1 right-[82px] sm:right-[92px] w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-sky-500 text-[#041422] font-bold text-[11px] leading-tight border-2 border-sky-200 shadow-md flex items-center justify-center touch-none-strict cursor-pointer active:scale-95"
              aria-label="Chuyền sệt"
            >
              Chuyền
              <br />
              sệt
            </button>

            {/* Through Ball */}
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                onThroughBall();
              }}
              className="absolute bottom-[70px] right-[68px] sm:bottom-[80px] sm:right-[76px] w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-emerald-500 text-[#04160d] font-bold text-[11px] leading-tight border-2 border-emerald-200 shadow-md flex items-center justify-center touch-none-strict cursor-pointer active:scale-95"
              aria-label="Chọc khe"
            >
              Chọc
              <br />
              khe
            </button>

            {/* Knock-on / Dribble Burst */}
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                onKnockOn();
              }}
              className="absolute bottom-[82px] right-0 sm:bottom-[92px] w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-slate-800/90 text-white font-bold text-[10px] leading-tight border-2 border-white/30 shadow-md flex items-center justify-center touch-none-strict cursor-pointer active:scale-95"
              aria-label="Đẩy bóng qua người"
            >
              Đẩy
              <br />
              bóng
            </button>
          </div>
        ) : (
          /* OFF BALL: Xin bóng (Call for Pass), Áp sát (Team Press), Tắc bóng (Tackle) */
          <div className="relative w-40 h-32 sm:w-48 sm:h-36">
            {/* Call for Pass (Primary) */}
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                onCallPass();
              }}
              className={`absolute bottom-0 right-0 w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full font-bold text-xs leading-tight border-2 shadow-lg flex items-center justify-center touch-none-strict cursor-pointer active:scale-95 ${
                hud.callForPassActive
                  ? 'bg-emerald-400 text-[#051a0f] border-white'
                  : 'bg-sky-500 text-[#041422] border-sky-200'
              }`}
              aria-label="Xin bóng từ đồng đội"
            >
              Xin
              <br />
              bóng
            </button>

            {/* Tackle */}
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                onTackle();
              }}
              className="absolute bottom-1 right-[82px] sm:right-[92px] w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-red-600 text-white font-bold text-[11px] leading-tight border-2 border-red-300 shadow-md flex items-center justify-center touch-none-strict cursor-pointer active:scale-95"
              aria-label="Tắc bóng"
            >
              Tắc
              <br />
              bóng
            </button>

            {/* Team Press */}
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                onTeamPress();
              }}
              className={`absolute bottom-[74px] right-[4px] sm:bottom-[86px] w-14 h-14 sm:w-16 sm:h-16 rounded-full font-bold text-[11px] leading-tight border-2 shadow-md flex items-center justify-center touch-none-strict cursor-pointer active:scale-95 ${
                hud.teamPressActive
                  ? 'bg-amber-400 text-[#070d16] border-white'
                  : 'bg-slate-800/90 text-white border-white/30'
              }`}
              aria-label="Gọi đồng đội áp sát"
            >
              Áp
              <br />
              sát
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
