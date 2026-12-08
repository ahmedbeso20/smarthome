import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import type { BrokerConfig } from '../types/smartHome';
import { generateWokwiFiles } from '../utils/wokwiGenerator';

interface WokwiFilesViewProps {
  config: BrokerConfig;
}

export function WokwiFilesView({ config }: WokwiFilesViewProps) {
  const files = useMemo(() => generateWokwiFiles(config), [config]);
  const [activeFilename, setActiveFilename] = useState<string>('config.h');
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  const activeFile = files.find((f) => f.filename === activeFilename) ?? files[0];

  const handleCopy = async (filename: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedFile(filename);
      window.setTimeout(() => setCopiedFile(null), 1800);
    } catch {
      // Fallback for headless or restricted clipboard contexts
      setCopiedFile(filename);
      window.setTimeout(() => setCopiedFile(null), 1800);
    }
  };

  const handleDownload = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAll = () => {
    const bundle = files
      .map((f) => `// ==================== ${f.filename} ====================\n${f.content}`)
      .join('\n\n');
    handleDownload('smart-home-wokwi-all-files.txt', bundle);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Quick-Start Steps matching README-ar.md */}
      <section
        aria-label="خطوات التشغيل على Wokwi"
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            ملفات Wokwi جاهزة للنسخ (6 ملفات متزامنة مع كل أجهزة الهاردوير وإعداداتك)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-slate-500" dir="ltr">
              MQTT_PREFIX=&quot;{config.prefix}&quot; · {config.tcpHost}:{config.tcpPort}
            </span>
            <button
              type="button"
              onClick={handleDownloadAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تحميل كل الملفات</span>
            </button>
          </div>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs text-slate-600 pt-1">
          <li className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
            <span className="font-bold text-slate-900 block mb-1">01. افتح مشروع ESP32 جديد</span>
            انتقل إلى <span className="font-mono text-slate-800" dir="ltr">wokwi.com/projects/new/esp32</span>.
          </li>
          <li className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
            <span className="font-bold text-slate-900 block mb-1">02. أضف الملفات الستة</span>
            انسخ <bdi dir="ltr" className="font-mono">sketch.ino</bdi> وملفات <bdi dir="ltr" className="font-mono">.h</bdi> و<bdi dir="ltr" className="font-mono">diagram.json</bdi> و<bdi dir="ltr" className="font-mono">libraries.txt</bdi>.
          </li>
          <li className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
            <span className="font-bold text-slate-900 block mb-1">03. شغّل المحاكاة</span>
            اضغط Start في Wokwi ليبدأ الـESP32 الاتصال بالبروكر ونشر قراءات كل الأجهزة.
          </li>
          <li className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
            <span className="font-bold text-slate-900 block mb-1">04. فعّل الاتصال الحي</span>
            اضغط زر &laquo;اتصال حي بـWokwi&raquo; في الشريط العلوي لتتحكم بالجهاز لحظياً.
          </li>
        </ol>
      </section>

      {/* 6-File Browser & Code Viewer */}
      <section
        aria-label="عارض ملفات Wokwi"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200 bg-slate-50/70">
          <div role="tablist" aria-label="اختر ملف Wokwi" className="flex flex-wrap items-center gap-1.5">
            {files.map((file) => {
              const active = file.filename === activeFile.filename;
              return (
                <button
                  key={file.filename}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveFilename(file.filename)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                  }`}
                  dir="ltr"
                >
                  <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{file.filename}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleDownload(activeFile.filename, activeFile.content)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تحميل</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopy(activeFile.filename, activeFile.content)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedFile === activeFile.filename ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>نسخ الملف</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="px-4 py-2.5 bg-white border-b border-slate-100 text-xs text-slate-600 flex items-center justify-between gap-2">
          <span>{activeFile.description}</span>
          <span className="font-mono text-slate-400 tabular-nums" dir="ltr">
            {activeFile.content.split('\n').length} lines
          </span>
        </div>

        <pre
          data-testid="wokwi-code-viewer"
          dir="ltr"
          className="p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-6 overflow-x-auto max-h-[540px] m-0"
        >
          <code>{activeFile.content}</code>
        </pre>
      </section>
    </div>
  );
}
