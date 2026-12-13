import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Copy,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Server,
  FileText,
  Upload,
  ClipboardList,
  HelpCircle,
  ShieldCheck,
} from 'lucide-react';
import { parseTranscriptDeterministically, StructuredDraft } from '../utils/rulesParser';

/**
 * Local transcription tab (عيادتي حالًا).
 *
 * Audio is recorded in 12-second chunks and sent to a transcription server
 * running on the clinic PC itself (http://127.0.0.1:8765, faster-whisper
 * large-v3 hybrid). Audio never leaves the device and is not stored by the
 * server. Output is a DRAFT: the physician must review numbers, medication
 * names, doses and negations before saving anything to a patient file.
 *
 * Server package: ayadati_transcribe (start_server_large.bat /
 * start_server_fast.bat). Tested 2026-12-12 on real Egyptian-dialect speech.
 */

const SERVER = 'http://127.0.0.1:8765';
const CHUNK_MS = 12000;

type ServerState = 'unknown' | 'online' | 'offline';

type ScribeFlag = { level: string; what: string };
type ScribeResult = {
  ok: boolean;
  specialty: string;
  fields: Record<string, string | null>;
  field_labels: Record<string, string>;
  missing_fields: string[];
  follow_up_questions: string[];
  flags: ScribeFlag[];
  corrected_text: string;
  raw_text: string;
  fill_rate: string;
  note_text: string;
  asr_s: number;
  total_s: number;
  draft_only: boolean;
};

const SPECIALTIES: Array<[string, string]> = [
  ['pediatrics', 'أطفال'],
  ['internal', 'باطنة'],
  ['obgyn', 'نسا وتوليد'],
  ['orthopedics', 'عظام'],
];

export const LocalTranscribeTab: React.FC = () => {
  const [serverState, setServerState] = useState<ServerState>('unknown');
  const [modelName, setModelName] = useState<string>('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [pendingChunks, setPendingChunks] = useState(0);
  const [draft, setDraft] = useState('');
  const [structured, setStructured] = useState<StructuredDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Scribe v2 state
  const [specialty, setSpecialty] = useState('pediatrics');
  const [scribeBusy, setScribeBusy] = useState(false);
  const [scribeResult, setScribeResult] = useState<ScribeResult | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [approved, setApproved] = useState(false);
  const [noteCopied, setNoteCopied] = useState(false);
  const [isScribeRecording, setIsScribeRecording] = useState(false);
  const scribeRecorderRef = useRef<MediaRecorder | null>(null);
  const scribeStreamRef = useRef<MediaStream | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chunkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef(false);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const checkServer = async () => {
    try {
      const r = await fetch(`${SERVER}/health`);
      const j = await r.json();
      if (j.ok) {
        setServerState('online');
        setModelName(String(j.model || ''));
        return true;
      }
      throw new Error('bad health');
    } catch {
      setServerState('offline');
      return false;
    }
  };

  useEffect(() => {
    checkServer();
    return () => stopRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendChunk = async (blob: Blob) => {
    if (!blob || blob.size < 2000) return; // near-silence
    setPendingChunks((n) => n + 1);
    try {
      const r = await fetch(`${SERVER}/transcribe`, { method: 'POST', body: blob });
      const j = await r.json();
      if (j.ok && j.text) {
        setDraft((prev) => (prev && !prev.endsWith('\n') ? prev + ' ' : prev) + j.text);
      } else if (!j.ok) {
        setError(`خطأ من سيرفر التفريغ: ${j.error || 'غير معروف'}`);
      }
    } catch {
      setServerState('offline');
      setError('انقطع الاتصال بسيرفر التفريغ المحلي. تأكد إن start_server شغال على جهاز العيادة.');
    } finally {
      setPendingChunks((n) => Math.max(0, n - 1));
    }
  };

  const startChunk = () => {
    const stream = streamRef.current;
    if (!stream) return;
    const parts: BlobPart[] = [];
    const recorder = new MediaRecorder(stream);
    recorderRef.current = recorder;
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(parts, { type: recorder.mimeType });
      queueRef.current = queueRef.current.then(() => sendChunk(blob));
      if (recordingRef.current) startChunk();
    };
    recorder.start();
    chunkTimerRef.current = setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, CHUNK_MS);
  };

  const startRecording = async () => {
    setError(null);
    if (!(await checkServer())) {
      setError('سيرفر التفريغ المحلي مش شغال. شغّل start_server_large.bat (أو start_server_fast.bat) على جهاز العيادة الأول.');
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('المتصفح منع استخدام الميكروفون. اسمح بالميكروفون وحاول تاني.');
      return;
    }
    recordingRef.current = true;
    setIsRecording(true);
    setRecordSeconds(0);
    timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    startChunk();
  };

  const stopRecording = () => {
    recordingRef.current = false;
    setIsRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
    if (chunkTimerRef.current) clearTimeout(chunkTimerRef.current);
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const sendToScribe = async (blob: Blob) => {
    setError(null);
    if (!(await checkServer())) {
      setError('سيرفر التفريغ المحلي مش شغال. شغّل start_server_large.bat على جهاز العيادة الأول، وبعدين اضغط إعادة فحص.');
      return;
    }
    setScribeBusy(true);
    setApproved(false);
    try {
      const r = await fetch(`${SERVER}/scribe?specialty=${specialty}`, { method: 'POST', body: blob });
      const j = await r.json();
      if (j.ok) {
        setScribeResult(j as ScribeResult);
        setNoteDraft((j as ScribeResult).note_text || '');
      } else {
        setError(`خطأ من سيرفر السكرايب: ${j.error || 'غير معروف'}`);
      }
    } catch {
      setServerState('offline');
      setError('انقطع الاتصال بسيرفر التفريغ المحلي أثناء المعالجة. تأكد إن السيرفر شغال وحاول تاني.');
    } finally {
      setScribeBusy(false);
    }
  };

  const onUploadAudio = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void sendToScribe(file);
  };

  const startScribeRecording = async () => {
    setError(null);
    if (!(await checkServer())) {
      setError('سيرفر التفريغ المحلي مش شغال. شغّل start_server_large.bat على جهاز العيادة الأول.');
      return;
    }
    try {
      scribeStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('المتصفح منع استخدام الميكروفون. اسمح بالميكروفون وحاول تاني.');
      return;
    }
    const parts: BlobPart[] = [];
    const recorder = new MediaRecorder(scribeStreamRef.current);
    scribeRecorderRef.current = recorder;
    recorder.ondataavailable = (ev) => parts.push(ev.data);
    recorder.onstop = () => {
      scribeStreamRef.current?.getTracks().forEach((t) => t.stop());
      scribeStreamRef.current = null;
      const blob = new Blob(parts, { type: recorder.mimeType });
      if (blob.size > 2000) void sendToScribe(blob);
    };
    recorder.start();
    setIsScribeRecording(true);
  };

  const stopScribeRecording = () => {
    setIsScribeRecording(false);
    if (scribeRecorderRef.current && scribeRecorderRef.current.state === 'recording') {
      scribeRecorderRef.current.stop();
    }
  };

  const copyApprovedNote = async () => {
    await navigator.clipboard.writeText(noteDraft);
    setNoteCopied(true);
    setTimeout(() => setNoteCopied(false), 2000);
  };

  const classify = () => {
    setStructured(parseTranscriptDeterministically(draft));
  };

  const copyDraft = async () => {
    await navigator.clipboard.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const mm = String(Math.floor(recordSeconds / 60)).padStart(2, '0');
  const ss = String(recordSeconds % 60).padStart(2, '0');

  const sections: Array<[string, StructuredDraft[keyof StructuredDraft]]> = structured
    ? [
        ['الشكوى', structured.complaints],
        ['النفي', structured.negated],
        ['تعليمات الطبيب', structured.clinicianInstructions],
        ['التحاليل والأشعة', structured.tests],
        ['الأدوية', structured.medications],
        ['غير مصنّف', structured.unclassified],
      ]
    : [];

  return (
    <div dir="rtl" className="bg-white p-6 rounded-2xl shadow-sm border border-[#dce3d7] space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-lg font-bold text-[#173b36] flex items-center gap-2">
            <Mic size={20} className="text-[#214f45]" />
            تفريغ الزيارة محليًا (مسودة للمراجعة)
          </h3>
          <p className="text-xs text-[#536b60]/80 mt-1">
            الصوت بيتفرّغ على جهاز العيادة نفسه ومبيطلعش بره الجهاز ولا بيتخزن.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold">
          <Server size={15} className="text-[#214f45]" />
          {serverState === 'online' && (
            <span className="text-emerald-700 flex items-center gap-1">
              <CheckCircle2 size={14} /> السيرفر شغال{modelName ? ` — ${modelName}` : ''}
            </span>
          )}
          {serverState === 'offline' && <span className="text-red-600">السيرفر مش شغال على الجهاز</span>}
          {serverState === 'unknown' && <span className="text-[#536b60]">بيتحقق من السيرفر...</span>}
          <button
            onClick={checkServer}
            className="px-3 py-1.5 rounded-lg border border-[#dce3d7] text-[#214f45] hover:bg-[#f8f6f0] cursor-pointer"
          >
            إعادة فحص
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        {!isRecording ? (
          <button
            onClick={startRecording}
            className="px-5 py-2.5 rounded-xl bg-[#214f45] text-white font-bold flex items-center gap-2 cursor-pointer hover:bg-[#173b36]"
          >
            <Mic size={17} /> ابدأ تسجيل الزيارة
          </button>
        ) : (
          <button
            onClick={stopRecording}
            className="px-5 py-2.5 rounded-xl bg-red-600 text-white font-bold flex items-center gap-2 cursor-pointer hover:bg-red-700"
          >
            <Square size={16} /> وقّف التسجيل
          </button>
        )}
        {isRecording && (
          <span className="text-sm font-bold text-red-600 flex items-center gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
            بيسجّل {mm}:{ss} — النص بيظهر كل ١٢ ثانية
          </span>
        )}
        {pendingChunks > 0 && (
          <span className="text-xs text-[#536b60] flex items-center gap-1.5">
            <Loader2 size={14} className="animate-spin" /> بيفرّغ {pendingChunks} جزء...
          </span>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm flex items-start gap-2">
          <AlertTriangle size={17} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="نص الزيارة هيظهر هنا جزء جزء أثناء الكلام... تقدر تعدّل عليه مباشرة."
        className="w-full min-h-56 bg-[#f8f6f0] border border-[#dce3d7] rounded-xl p-4 text-base leading-8 text-[#173b36] outline-none focus:border-[#214f45]"
      />

      <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-xs flex items-start gap-2">
        <AlertTriangle size={15} className="shrink-0 mt-0.5" />
        <span>
          دي مسودة تلقائية: راجع خصوصًا <b>الأرقام وأسماء الأدوية والجرعات والنفي</b> قبل ما تحفظ أي
          حاجة في ملف المريض. مفيش حفظ تلقائي.
        </span>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={classify}
          disabled={!draft.trim()}
          className="px-4 py-2 rounded-xl bg-[#214f45] text-white text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-40"
        >
          <FileText size={15} /> صنّف المسودة (شكوى / نفي / أدوية / تحاليل)
        </button>
        <button
          onClick={copyDraft}
          disabled={!draft.trim()}
          className="px-4 py-2 rounded-xl border border-[#dce3d7] text-[#214f45] text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-40"
        >
          <Copy size={15} /> {copied ? 'اتنسخ ✓' : 'نسخ النص'}
        </button>
        <button
          onClick={() => {
            setDraft('');
            setStructured(null);
          }}
          disabled={!draft}
          className="px-4 py-2 rounded-xl border border-[#dce3d7] text-red-600 text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-40"
        >
          <Trash2 size={15} /> مسح
        </button>
      </div>

      {structured && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {sections.map(([label, items]) => (
            <div key={label} className="border border-[#dce3d7] rounded-xl p-4 bg-[#f8f6f0]">
              <h4 className="text-sm font-extrabold text-[#214f45] mb-2">
                {label} ({items.length})
              </h4>
              {items.length === 0 ? (
                <p className="text-xs text-[#536b60]/70">—</p>
              ) : (
                <ul className="space-y-1.5 text-sm text-[#173b36] leading-6">
                  {items.map((it) => (
                    <li key={it.id}>• {it.extractedText}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          <p className="md:col-span-2 text-[11px] text-[#536b60]/80">
            التصنيف ده قواعد كلمات مفتاحية مش ذكاء اصطناعي — راجعه قبل الاعتماد عليه.
          </p>
        </div>
      )}

      <hr className="border-[#dce3d7]" />

      {/* ---------- Scribe v2: structured note ---------- */}
      <div className="space-y-4">
        <div>
          <h4 className="text-base font-bold text-[#173b36] flex items-center gap-2">
            <ClipboardList size={18} className="text-[#214f45]" />
            سكرايب: ملاحظة منظمة من تسجيل الزيارة كاملًا
          </h4>
          <p className="text-xs text-[#536b60]/80 mt-1">
            سجّل الزيارة كلها أو ارفع ملف صوت، وهيطلع سجل منظم بقالب التخصص: الحقول اللي اتقالت
            بس، والناقص بيظهر ناقص ومبيتخترعش، مع أسئلة متابعة وتنبيهات أرقام وأدوية للمراجعة.
            مفيش حفظ تلقائي — الاعتماد بتوقيعك.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <label className="text-sm font-bold text-[#214f45] flex items-center gap-2">
            التخصص
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="border border-[#dce3d7] rounded-lg px-3 py-2 bg-white text-sm cursor-pointer"
            >
              {SPECIALTIES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {!isScribeRecording ? (
            <button
              onClick={startScribeRecording}
              disabled={scribeBusy || isRecording}
              className="px-5 py-2.5 rounded-xl bg-[#214f45] text-white font-bold flex items-center gap-2 cursor-pointer hover:bg-[#173b36] disabled:opacity-40"
            >
              <Mic size={17} /> سجّل زيارة كاملة للسكرايب
            </button>
          ) : (
            <button
              onClick={stopScribeRecording}
              className="px-5 py-2.5 rounded-xl bg-red-600 text-white font-bold flex items-center gap-2 cursor-pointer hover:bg-red-700"
            >
              <Square size={16} /> وقّف وابعث للسكرايب
            </button>
          )}
          <label className="px-4 py-2.5 rounded-xl border border-[#dce3d7] text-[#214f45] text-sm font-bold flex items-center gap-2 cursor-pointer hover:bg-[#f8f6f0]">
            <Upload size={15} /> ارفع ملف صوت
            <input type="file" accept="audio/*" className="hidden" onChange={onUploadAudio} disabled={scribeBusy} />
          </label>
          {scribeBusy && (
            <span className="text-xs text-[#536b60] flex items-center gap-1.5">
              <Loader2 size={14} className="animate-spin" /> السكرايب بيفرّغ ويهيكل على الجهاز... ممكن
              ياخد وقت على جهاز ضعيف
            </span>
          )}
        </div>

        {scribeResult && (
          <div className="space-y-4">
            <p className="text-sm font-bold text-[#214f45]">
              الحقول المعبّأة من كلام الزيارة: {scribeResult.fill_rate} — الناقص:{' '}
              {scribeResult.missing_fields.length} (زمن المعالجة {scribeResult.total_s} ثانية)
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Object.entries(scribeResult.fields).map(([key, value]) => (
                <div
                  key={key}
                  className={`border rounded-xl p-4 ${value ? 'border-[#dce3d7] bg-[#f8f6f0]' : 'border-red-200 bg-red-50'}`}
                >
                  <h5 className="text-sm font-extrabold text-[#214f45] mb-1">
                    {scribeResult.field_labels[key] || key}
                  </h5>
                  {value ? (
                    <p className="text-sm text-[#173b36] leading-6">{value}</p>
                  ) : (
                    <p className="text-sm text-red-600 font-bold">غير مذكور — لم يُخترع</p>
                  )}
                </div>
              ))}
            </div>

            {scribeResult.flags.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                <h5 className="text-sm font-extrabold text-amber-800 flex items-center gap-2 mb-2">
                  <AlertTriangle size={15} /> تنبيهات لازم تراجعها (أرقام / أدوية)
                </h5>
                <ul className="space-y-1.5 text-sm text-amber-900 leading-6">
                  {scribeResult.flags.map((f, i) => (
                    <li key={i} className={f.level === 'danger' ? 'text-red-700 font-bold' : ''}>
                      • {f.what}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {scribeResult.follow_up_questions.length > 0 && (
              <div className="border border-[#dce3d7] rounded-xl p-4 bg-white">
                <h5 className="text-sm font-extrabold text-[#214f45] flex items-center gap-2 mb-2">
                  <HelpCircle size={15} /> أسئلة متابعة عن اللي ماتقالش
                </h5>
                <ul className="space-y-1.5 text-sm text-[#173b36] leading-6">
                  {scribeResult.follow_up_questions.map((q, i) => (
                    <li key={i}>• {q}</li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <h5 className="text-sm font-extrabold text-[#214f45] mb-2">
                مسودة الملاحظة (قابلة للتعديل قبل الاعتماد)
              </h5>
              <textarea
                value={noteDraft}
                onChange={(e) => {
                  setNoteDraft(e.target.value);
                  setApproved(false);
                }}
                className="w-full min-h-64 bg-[#f8f6f0] border border-[#dce3d7] rounded-xl p-4 text-base leading-8 text-[#173b36] outline-none focus:border-[#214f45]"
              />
              <details className="mt-2 text-xs text-[#536b60]">
                <summary className="cursor-pointer font-bold">النص بعد التصحيح / النص الخام</summary>
                <p className="mt-2 leading-6">{scribeResult.corrected_text}</p>
                <p className="mt-2 leading-6 opacity-70">{scribeResult.raw_text}</p>
              </details>
            </div>

            <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-xs flex items-start gap-2">
              <ShieldCheck size={15} className="shrink-0 mt-0.5" />
              <span>
                دي مسودة: راجع <b>الأرقام وأسماء الأدوية والجرعات والنفي</b> والحقول الناقصة قبل
                الاعتماد. مفيش أي حفظ في ملف المريض من هنا — الاعتماد والنسخ قرارك.
              </span>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <label className="text-sm font-bold text-[#173b36] flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => setApproved(e.target.checked)}
                  className="w-4 h-4 cursor-pointer"
                />
                راجعت المسودة وأعتمدها
              </label>
              <button
                onClick={copyApprovedNote}
                disabled={!approved || !noteDraft.trim()}
                className="px-4 py-2 rounded-xl bg-[#214f45] text-white text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Copy size={15} /> {noteCopied ? 'اتنسخت ✓' : 'نسخ الملاحظة المعتمدة'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
