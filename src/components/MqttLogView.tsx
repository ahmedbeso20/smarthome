import { useMemo, useState } from 'react';
import { Search, Send, Trash2 } from 'lucide-react';
import type { LogCategory, MqttLogEntry } from '../types/smartHome';
import { buildTopics } from '../utils/smartHomeEngine';

interface MqttLogViewProps {
  logs: readonly MqttLogEntry[];
  prefix: string;
  onClearLogs: () => void;
  onPublishCustom: (topic: string, payload: string, retain: boolean) => void;
}

const FILTERS: Array<{ id: 'all' | LogCategory; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'telemetry', label: 'القراءات' },
  { id: 'command', label: 'الأوامر' },
  { id: 'alert', label: 'التنبيهات' },
  { id: 'system', label: 'الاتصال' },
];

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-GB', { hour12: false });
}

export function MqttLogView({
  logs,
  prefix,
  onClearLogs,
  onPublishCustom,
}: MqttLogViewProps) {
  const topics = useMemo(() => buildTopics(prefix), [prefix]);
  const [filter, setFilter] = useState<'all' | LogCategory>('all');
  const [query, setQuery] = useState('');
  const [topicOverride, setTopicOverride] = useState<{ prefix: string; value: string } | null>(null);
  const [pubPayload, setPubPayload] = useState('ON');
  const [pubRetain, setPubRetain] = useState(false);

  const pubTopic = topicOverride && topicOverride.prefix === prefix ? topicOverride.value : topics.relaySet;
  const setPubTopic = (value: string) => setTopicOverride({ prefix, value });

  const quickCommands = useMemo(
    () => [
      { label: 'تشغيل التكييف', topic: topics.relaySet, payload: 'ON' },
      { label: 'فتح الباب Servo', topic: topics.doorSet, payload: 'OPEN' },
      { label: 'قفل الباب Servo', topic: topics.doorSet, payload: 'LOCK' },
      { label: 'مروحة 80%', topic: topics.fanSet, payload: '80' },
      { label: 'غلق صمام المياه', topic: topics.valveSet, payload: 'CLOSE' },
      { label: 'إضاءة RGB دافئة', topic: topics.rgbSet, payload: '{"on":true,"r":255,"g":196,"b":120,"brightness":85}' },
      { label: 'اختبار الصافرة', topic: topics.alarmSet, payload: 'TEST' },
      { label: 'وضع المغادرة', topic: topics.profileSet, payload: 'away' },
    ],
    [topics],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (filter !== 'all' && entry.category !== filter) return false;
      if (!q) return true;
      return (
        entry.topic.toLowerCase().includes(q) ||
        entry.payload.toLowerCase().includes(q)
      );
    });
  }, [logs, filter, query]);

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    const t = pubTopic.trim();
    if (!t) return;
    onPublishCustom(t, pubPayload, pubRetain);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Custom MQTT Publisher */}
      <section
        aria-label="نشر رسالة MQTT تجريبية"
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">نشر رسالة MQTT مباشرة (Publish)</h2>
          <span className="text-xs text-slate-500">
            يُرسل عبر البروكر في الوضع الحي، ويُنفّذ فوراً على كل أجهزة المحاكي الافتراضي في وضع المحاكاة
          </span>
        </div>

        {/* Quick Hardware MQTT Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {quickCommands.map((qc) => (
            <button
              key={qc.label}
              type="button"
              onClick={() => {
                setPubTopic(qc.topic);
                setPubPayload(qc.payload);
              }}
              className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
            >
              {qc.label}
            </button>
          ))}
        </div>

        <form onSubmit={handlePublish} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5 flex flex-col gap-1">
            <label htmlFor="pub-topic" className="text-xs font-semibold text-slate-600">
              المسار (Topic)
            </label>
            <input
              id="pub-topic"
              type="text"
              dir="ltr"
              value={pubTopic}
              onChange={(e) => setPubTopic(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>

          <div className="md:col-span-4 flex flex-col gap-1">
            <label htmlFor="pub-payload" className="text-xs font-semibold text-slate-600">
              المحتوى (Payload)
            </label>
            <input
              id="pub-payload"
              type="text"
              dir="ltr"
              value={pubPayload}
              onChange={(e) => setPubPayload(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>

          <div className="md:col-span-3 flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={pubRetain}
                onChange={(e) => setPubRetain(e.target.checked)}
                className="accent-blue-700 w-4 h-4"
              />
              <span>Retain</span>
            </label>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>نشر الرسالة</span>
            </button>
          </div>
        </form>
      </section>

      {/* Live Stream Table */}
      <section
        aria-label="سجل رسائل MQTT والأحداث"
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">سجل الرسائل والأحداث الحية</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500" dir="ltr">
              {filtered.length} / {logs.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="تصفية سجل الرسائل"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {FILTERS.map((f) => {
                const active = filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="بحث في السجل"
                placeholder="ابحث بالمسار أو المحتوى..."
                className="pr-8 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white w-52"
              />
            </div>

            <button
              type="button"
              onClick={onClearLogs}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>مسح السجل</span>
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg">
            <p className="text-sm font-semibold text-slate-700">لا توجد رسائل مطابقة حالياً</p>
            <p className="text-xs text-slate-500 mt-1">
              جرّب تغيير عامل التصفية أو تنفيذ أمر تحكم من لوحة التحكم أو محاكي الهاردوير.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-2.5 px-3 whitespace-nowrap">الوقت</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">الاتجاه</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">المسار (Topic)</th>
                  <th className="py-2.5 px-3">المحتوى (Payload)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap" dir="ltr">
                      {formatTime(entry.ts)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-semibold">
                      <span
                        className={
                          entry.category === 'alert'
                            ? 'text-rose-700'
                            : entry.direction === 'tx'
                              ? 'text-blue-700'
                              : entry.direction === 'rx'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                        }
                      >
                        {entry.direction === 'tx'
                          ? 'إرسال TX'
                          : entry.direction === 'rx'
                            ? 'استقبال RX'
                            : 'نظام'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap" dir="ltr">
                      {entry.topic}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 break-all" dir="ltr">
                      {entry.payload}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
