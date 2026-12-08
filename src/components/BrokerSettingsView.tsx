import { useMemo, useState } from 'react';
import { Check, Copy, RefreshCw, Save, Shuffle } from 'lucide-react';
import type { BrokerConfig, BrokerPresetId, TransportPreference } from '../types/smartHome';
import {
  BROKER_PRESETS,
  buildTopics,
  generateSafePrefix,
  sanitizePrefix,
} from '../utils/smartHomeEngine';

interface BrokerSettingsViewProps {
  config: BrokerConfig;
  onSaveConfig: (next: BrokerConfig) => void;
  onReconnect: () => void;
}

const TRANSPORT_OPTIONS: Array<{ id: TransportPreference; label: string; hint: string }> = [
  { id: 'auto', label: 'تلقائي (مستحسن)', hint: 'يجرب Vite Proxy ثم Direct WSS ثم HTTP Bridge' },
  { id: 'vite-proxy', label: 'Vite WebSocket Proxy', hint: 'يستخدم مسارات /mqtt-* المحلية' },
  { id: 'direct-wss', label: 'WSS مباشر من المتصفح', hint: 'اتصال مباشر بعنوان البروكر wss://' },
  { id: 'http-bridge', label: 'HTTP Bridge (server.mjs)', hint: 'جسر /api/mqtt/* للشبكات المقيدة' },
];

export function BrokerSettingsView({
  config,
  onSaveConfig,
  onReconnect,
}: BrokerSettingsViewProps) {
  const [draft, setDraft] = useState<BrokerConfig>(config);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedTopic, setCopiedTopic] = useState<string | null>(null);
  const [validationError, setValidationError] = useState('');

  const topics = useMemo(() => buildTopics(draft.prefix), [draft.prefix]);

  const handleSelectPreset = (presetId: BrokerPresetId) => {
    const found = BROKER_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setDraft((prev) => ({
      ...prev,
      preset: presetId,
      wsUrl: presetId === 'custom' ? prev.wsUrl : found.wsUrl,
      tcpHost: presetId === 'custom' ? prev.tcpHost : found.tcpHost,
      tcpPort: presetId === 'custom' ? prev.tcpPort : found.tcpPort,
      proxyPath: found.proxyPath,
    }));
  };

  const handleGeneratePrefix = () => {
    const fresh = generateSafePrefix();
    setDraft((prev) => ({ ...prev, prefix: fresh }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedPrefix = sanitizePrefix(draft.prefix);
    const trimmedWs = draft.wsUrl.trim();
    const trimmedTcp = draft.tcpHost.trim();

    if (!trimmedWs.startsWith('ws://') && !trimmedWs.startsWith('wss://')) {
      setValidationError('يجب أن يبدأ رابط WebSocket بـ wss:// أو ws://');
      return;
    }
    if (!trimmedTcp) {
      setValidationError('يرجى إدخال عنوان TCP Host لاستخدامه داخل ملف config.h في Wokwi.');
      return;
    }

    setValidationError('');
    const next: BrokerConfig = {
      ...draft,
      prefix: cleanedPrefix,
      wsUrl: trimmedWs,
      tcpHost: trimmedTcp,
      tcpPort: Math.max(1, Math.min(65535, Number(draft.tcpPort) || 1883)),
    };
    setDraft(next);
    onSaveConfig(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTopic(key);
      window.setTimeout(() => setCopiedTopic(null), 1500);
    } catch {
      // ignore clipboard error in restricted context
    }
  };

  const topicRows: Array<{ label: string; dir: string; topic: string }> = [
    { label: 'قراءات جميع الحساسات (ESP32 → Web)', dir: 'SUB', topic: topics.telemetry },
    { label: 'حالة الاتصال LWT (ESP32 → Web)', dir: 'SUB', topic: topics.status },
    { label: 'تأكيد مرحل التكييف CH1 (ESP32 → Web)', dir: 'SUB', topic: topics.relayState },
    { label: 'تأكيد صمام المياه CH2 (ESP32 → Web)', dir: 'SUB', topic: topics.valveState },
    { label: 'تأكيد قفل الباب Servo (ESP32 → Web)', dir: 'SUB', topic: topics.doorState },
    { label: 'تأكيد سرعة المروحة PWM (ESP32 → Web)', dir: 'SUB', topic: topics.fanState },
    { label: 'تأكيد الإضاءة الذكية RGB (ESP32 → Web)', dir: 'SUB', topic: topics.rgbState },
    { label: 'أمر مرحل التكييف (Web → ESP32)', dir: 'PUB', topic: topics.relaySet },
    { label: 'أمر صمام المياه (Web → ESP32)', dir: 'PUB', topic: topics.valveSet },
    { label: 'أمر فتح/قفل الباب Servo (Web → ESP32)', dir: 'PUB', topic: topics.doorSet },
    { label: 'أمر سرعة المروحة PWM/AUTO (Web → ESP32)', dir: 'PUB', topic: topics.fanSet },
    { label: 'أمر الإضاءة الذكية RGB JSON (Web → ESP32)', dir: 'PUB', topic: topics.rgbSet },
    { label: 'أمر الإنذار والصافرة (Web → ESP32)', dir: 'PUB', topic: topics.alarmSet },
    { label: 'تغيير وضع التشغيل Profile (Web → ESP32)', dir: 'PUB', topic: topics.profileSet },
    { label: 'إعدادات الثرموستات JSON (Web → ESP32)', dir: 'PUB', topic: topics.thermostatSet },
    { label: 'إرسال نص/إضاءة إلى LCD (Web → ESP32)', dir: 'PUB', topic: topics.lcdSet },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Settings Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">إعدادات البروكر والـMQTT Prefix</h2>
          {savedNotice && (
            <span className="text-xs font-bold text-emerald-700">
              تم حفظ الإعدادات وتحديث ملف config.h تلقائياً
            </span>
          )}
        </div>

        {/* Broker Presets */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-slate-600">اختيار بروكر MQTT</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {BROKER_PRESETS.map((preset) => {
              const active = draft.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  aria-pressed={active}
                  className={`text-right p-3 rounded-lg border transition-colors cursor-pointer flex flex-col gap-1 ${
                    active
                      ? 'bg-blue-50 border-blue-600 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="text-xs font-bold">{preset.label}</span>
                  <span className="text-[11px] text-slate-500 leading-relaxed">{preset.note}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Unique Prefix */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="mqtt-prefix-input" className="text-xs font-semibold text-slate-600">
            معرّف القناة الخاص بك (MQTT_PREFIX)
          </label>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              id="mqtt-prefix-input"
              type="text"
              dir="ltr"
              value={draft.prefix}
              onChange={(e) => setDraft((prev) => ({ ...prev, prefix: e.target.value }))}
              placeholder="shd-myhome-01"
              className="flex-1 min-w-0 px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
            <button
              type="button"
              onClick={handleGeneratePrefix}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>توليد Prefix عشوائي آمن</span>
            </button>
          </div>
          <p className="text-xs text-slate-500">
            يُستخدم لعزل جهازك على البروكر العام ويُحقن تلقائياً داخل ملف <span className="font-mono">config.h</span> في تبويب ملفات Wokwi.
          </p>
        </div>

        {/* WSS & TCP fields */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-12 flex flex-col gap-1">
            <label htmlFor="broker-ws-url" className="text-xs font-semibold text-slate-600">
              عنوان المتصفح (WebSocket WSS URL)
            </label>
            <input
              id="broker-ws-url"
              type="text"
              dir="ltr"
              value={draft.wsUrl}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, wsUrl: e.target.value, preset: 'custom', proxyPath: '' }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>

          <div className="sm:col-span-8 flex flex-col gap-1">
            <label htmlFor="broker-tcp-host" className="text-xs font-semibold text-slate-600">
              عنوان ESP32 في Wokwi (TCP Host)
            </label>
            <input
              id="broker-tcp-host"
              type="text"
              dir="ltr"
              value={draft.tcpHost}
              onChange={(e) => setDraft((prev) => ({ ...prev, tcpHost: e.target.value }))}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>

          <div className="sm:col-span-4 flex flex-col gap-1">
            <label htmlFor="broker-tcp-port" className="text-xs font-semibold text-slate-600">
              منفذ TCP Port
            </label>
            <input
              id="broker-tcp-port"
              type="number"
              dir="ltr"
              value={draft.tcpPort}
              onChange={(e) => setDraft((prev) => ({ ...prev, tcpPort: Number(e.target.value) }))}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>
        </div>

        {/* Transport Preference */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="transport-select" className="text-xs font-semibold text-slate-600">
            قناة النقل (Transport)
          </label>
          <select
            id="transport-select"
            value={draft.transport}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, transport: e.target.value as TransportPreference }))
            }
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
          >
            {TRANSPORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label} — {opt.hint}
              </option>
            ))}
          </select>
        </div>

        {/* Optional Auth */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-col gap-1">
            <label htmlFor="mqtt-username" className="text-xs font-semibold text-slate-600">
              اسم المستخدم (اختياري)
            </label>
            <input
              id="mqtt-username"
              type="text"
              dir="ltr"
              value={draft.username}
              onChange={(e) => setDraft((prev) => ({ ...prev, username: e.target.value }))}
              placeholder="اختياري للبروكر العام"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="mqtt-password" className="text-xs font-semibold text-slate-600">
              كلمة المرور (اختياري)
            </label>
            <input
              id="mqtt-password"
              type="password"
              dir="ltr"
              value={draft.password}
              onChange={(e) => setDraft((prev) => ({ ...prev, password: e.target.value }))}
              placeholder="••••••••"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>
        </div>

        {validationError && (
          <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {validationError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onReconnect}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>إعادة الاتصال</span>
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>حفظ الإعدادات</span>
          </button>
        </div>
      </form>

      {/* Live Topic Map Reference */}
      <section
        aria-label="خريطة مسارات MQTT"
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900">خريطة المسارات (MQTT Topics)</h2>
          <p className="text-xs text-slate-500 mt-1">
            تتحدث جميع المسارات تلقائياً فور تغيير الـPrefix، وتطابق ملف <span className="font-mono">topics.h</span>.
          </p>
        </div>

        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {topicRows.map((row) => (
            <div key={row.topic} className="py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-700 flex items-center gap-2">
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      row.dir === 'PUB' ? 'text-blue-700' : 'text-emerald-700'
                    }`}
                  >
                    {row.dir}
                  </span>
                  <span className="truncate">{row.label}</span>
                </div>
                <div className="text-xs font-mono text-slate-500 truncate mt-0.5" dir="ltr">
                  {row.topic}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void copyText(row.topic, row.topic)}
                aria-label={`نسخ المسار ${row.topic}`}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0 cursor-pointer"
              >
                {copiedTopic === row.topic ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
