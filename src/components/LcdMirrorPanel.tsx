import { useState } from 'react';
import { Monitor, Send, Sun } from 'lucide-react';
import type { DeviceState, LcdMode } from '../types/smartHome';
import { formatLcdLine } from '../utils/smartHomeEngine';

interface LcdMirrorPanelProps {
  device: DeviceState;
  onChangeMode: (mode: LcdMode) => void;
  onToggleBacklight?: () => void;
  onSendCustomText: (line1: string, line2: string) => void;
}

const LCD_MODES: Array<{ id: LcdMode; label: string }> = [
  { id: 'telemetry', label: 'قراءات الحساسات' },
  { id: 'status', label: 'حالة التشغيل' },
  { id: 'security', label: 'الأمان والأبواب' },
  { id: 'custom', label: 'نص مخصص' },
];

export function LcdMirrorPanel({
  device,
  onChangeMode,
  onToggleBacklight,
  onSendCustomText,
}: LcdMirrorPanelProps) {
  const [draftLine1, setDraftLine1] = useState(device.lcdCustomLine1);
  const [draftLine2, setDraftLine2] = useState(device.lcdCustomLine2);
  const [sentNotice, setSentNotice] = useState(false);

  const line1Chars = formatLcdLine(device.lcdLine1).split('');
  const line2Chars = formatLcdLine(device.lcdLine2).split('');
  const on = device.powerOn;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSendCustomText(draftLine1, draftLine2);
    setSentNotice(true);
    window.setTimeout(() => setSentNotice(false), 2000);
  };

  const screenClass = !on
    ? 'bg-slate-950 border-slate-800 text-slate-700'
    : !device.lcdBacklight
      ? 'bg-[#364723] border-[#1f2937] text-[#83a655]'
      : device.alarmActive
        ? 'bg-[#dc2626] border-[#7f1d1d] text-white'
        : 'bg-[#84b049] border-[#1f2937] text-[#11240a]';

  return (
    <section
      aria-label="مرآة شاشة LCD 16x2"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Monitor className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">
            مرآة شاشة LCD 16×2 (I2C 0x27)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="وضع عرض شاشة LCD"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {LCD_MODES.map((m) => {
              const active = device.lcdMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {onToggleBacklight && (
            <button
              type="button"
              onClick={onToggleBacklight}
              aria-pressed={device.lcdBacklight}
              title="تبديل الإضاءة الخلفية للشاشة"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                device.lcdBacklight
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{device.lcdBacklight ? 'إضاءة ON' : 'إضاءة OFF'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Physical HD44780 Hardware Module Casing */}
      <div className="rounded-xl bg-slate-900 p-4 border border-slate-800 shadow-inner">
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-3" dir="ltr">
          <span>HD44780 · 16x2 I2C (0x27)</span>
          <span>
            {!on
              ? 'POWER: OFF'
              : !device.lcdBacklight
                ? 'BACKLIGHT: OFF'
                : device.alarmActive
                  ? 'BACKLIGHT: ALERT'
                  : `BACKLIGHT: ON · CONTRAST ${device.lcdContrast}%`}
          </span>
        </div>

        <div
          data-testid="lcd-display"
          dir="ltr"
          className={`lcd-screen-grid rounded-lg border-4 px-2 sm:px-3 py-3.5 sm:py-4 transition-colors ${screenClass}`}
        >
          <div
            style={{ opacity: on ? Math.max(0.28, device.lcdContrast / 100) : 0.15 }}
            className="grid grid-cols-16 gap-0.5 sm:gap-1 font-mono text-sm sm:text-xl md:text-2xl font-semibold tracking-normal leading-none select-all"
          >
            {line1Chars.map((ch, idx) => (
              <span
                key={`l1-${idx}`}
                className={`h-7 sm:h-9 flex items-center justify-center rounded-[2px] ${
                  device.alarmActive ? 'bg-black/20' : 'bg-black/[0.06]'
                }`}
              >
                {ch === ' ' ? '\u00A0' : ch}
              </span>
            ))}
          </div>
          <div
            style={{ opacity: on ? Math.max(0.28, device.lcdContrast / 100) : 0.15 }}
            className="grid grid-cols-16 gap-0.5 sm:gap-1 font-mono text-sm sm:text-xl md:text-2xl font-semibold tracking-normal leading-none mt-1.5 select-all"
          >
            {line2Chars.map((ch, idx) => (
              <span
                key={`l2-${idx}`}
                className={`h-7 sm:h-9 flex items-center justify-center rounded-[2px] ${
                  device.alarmActive ? 'bg-black/20' : 'bg-black/[0.06]'
                }`}
              >
                {ch === ' ' ? '\u00A0' : ch}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>مطابقة لحظية لما يظهر على شاشة المحاكي ووحدة Wokwi LCD1602</span>
          <span className="font-mono tabular-nums" dir="ltr">
            SDA:GPIO21 · SCL:GPIO22
          </span>
        </div>
      </div>

      {/* Custom LCD Message Sender */}
      <form onSubmit={handleSubmit} className="pt-4 border-t border-slate-100 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700">
            إرسال رسالة مخصصة إلى شاشة الـESP32 (أحرف إنجليزية / أرقام، حتى 16 حرفاً لكل سطر)
          </span>
          {sentNotice && (
            <span className="text-xs font-semibold text-emerald-700">
              تم الإرسال إلى الشاشة
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <label htmlFor="lcd-line-1" className="font-semibold">
                السطر الأول (Line 1)
              </label>
              <span className="font-mono tabular-nums text-slate-400" dir="ltr">
                {draftLine1.length}/16
              </span>
            </div>
            <input
              id="lcd-line-1"
              type="text"
              maxLength={16}
              dir="ltr"
              value={draftLine1}
              onChange={(e) => setDraftLine1(e.target.value)}
              placeholder="SMART HOME ESP32"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <label htmlFor="lcd-line-2" className="font-semibold">
                السطر الثاني (Line 2)
              </label>
              <span className="font-mono tabular-nums text-slate-400" dir="ltr">
                {draftLine2.length}/16
              </span>
            </div>
            <input
              id="lcd-line-2"
              type="text"
              maxLength={16}
              dir="ltr"
              value={draftLine2}
              onChange={(e) => setDraftLine2(e.target.value)}
              placeholder="WELCOME HOME"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="submit"
            disabled={!on}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>إرسال إلى الشاشة</span>
          </button>
        </div>
      </form>
    </section>
  );
}
