import { useState } from 'react';
import { RotateCw } from 'lucide-react';

/**
 * Friendly overlay encouraging mobile users holding their phone vertically
 * to rotate to landscape mode for the best first-person soccer experience.
 * Automatically hidden in landscape orientation or desktop viewports.
 */
export function RotatePrompt() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div
      className="portrait-rotate-only fixed inset-0 z-50 flex-col items-center justify-center p-6 text-center bg-[#070d16]/95"
      role="dialog"
      aria-modal="true"
      aria-label="Khuyên dùng màn hình ngang"
    >
      <div className="w-16 h-16 rounded-2xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center mb-4">
        <RotateCw className="w-8 h-8" />
      </div>
      <h2 className="font-display text-2xl font-bold text-white tracking-wide">
        Xoay ngang điện thoại
      </h2>
      <p className="text-sm text-slate-300 mt-2 max-w-[280px] leading-relaxed">
        Chế độ màn hình ngang giúp bạn quan sát rộng toàn sân, điều khiển joystick và sút bóng thoải mái hơn.
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="mt-5 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
      >
        Vẫn tiếp tục màn hình dọc
      </button>
    </div>
  );
}
