import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  Cpu,
  Loader2,
  Mic,
  PlugZap,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BridgeClinic,
  BridgeReply,
  BridgeTranscript,
  EMPTY_CLINIC,
  fetchHealth,
  getBridgeUrl,
  guardText,
  loadClinic,
  normalizeBridgeUrl,
  saveClinic,
  setBridgeUrl,
  suggestReply,
  transcribeAudio,
} from '../lib/bridge';

type Tab = 'reply' | 'stt' | 'facts';

interface Props {
  tenantId?: string;
  tenantName?: string;
}

const card = 'bg-white rounded-2xl p-5 border border-[#dce3d7] shadow-sm';
const label = 'block text-xs font-bold text-[#3f554e] mb-1.5';
const field =
  'w-full rounded-xl border border-[#dce3d7] bg-[#fdfcf8] px-3 py-2.5 text-sm text-[#173b36] focus:outline-none focus:ring-2 focus:ring-[#9dbfb1]';
const primary =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#214f45] px-4 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50';
const ghost =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#214f45] border border-[#cfdcd6] disabled:opacity-50';

export const DoctorAssistant: React.FC<Props> = ({ tenantId, tenantName }) => {
  const [tab, setTab] = useState<Tab>('reply');

  // ---- bridge connection
  const [bridgeUrl, setBridgeUrlState] = useState<string>(() => getBridgeUrl());
  const [draftUrl, setDraftUrl] = useState<string>(() => getBridgeUrl());
  const [status, setStatus] = useState<'unknown' | 'ok' | 'down' | 'loading'>('unknown');
  const [statusText, setStatusText] = useState('الجسر مش متوصل');

  // ---- fact sheet
  const [clinic, setClinic] = useState<BridgeClinic>(() => {
    const saved = loadClinic(tenantId);
    if (!saved.name && tenantName) saved.name = tenantName;
    return saved;
  });
  const [factsSaved, setFactsSaved] = useState(false);

  // ---- reply
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState<BridgeReply | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  // ---- transcription
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sttBusy, setSttBusy] = useState(false);
  const [transcript, setTranscript] = useState<BridgeTranscript | null>(null);
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [sttError, setSttError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const connected = status === 'ok';

  // ---------------------------------------------------------------- health
  const checkHealth = async (base: string) => {
    if (!base) {
      setStatus('down');
      setStatusText('حدد عنوان الجسر الأول');
      return;
    }
    setStatus('loading');
    setStatusText('بيتحقق…');
    try {
      const h = await fetchHealth(base);
      if (h.reply?.ready) {
        setStatus('ok');
        setStatusText('الموديل جاهز');
      } else if (h.reply?.state === 'loading') {
        setStatus('ok');
        setStatusText('بيحمّل الموديل…');
      } else {
        setStatus('ok');
        setStatusText('الجسر متوصل — الموديل مستني أول طلب');
      }
    } catch (e) {
      setStatus('down');
      setStatusText('مش قادر أوصل للجسر');
    }
  };

  useEffect(() => {
    if (bridgeUrl) void checkHealth(bridgeUrl);
  }, [bridgeUrl]);

  useEffect(() => {
    if (!bridgeUrl) return;
    const id = window.setInterval(() => void checkHealth(bridgeUrl), 20000);
    return () => window.clearInterval(id);
  }, [bridgeUrl]);

  const connect = () => {
    const url = normalizeBridgeUrl(draftUrl);
    setBridgeUrl(url);
    setBridgeUrlState(url);
    setDraftUrl(url);
    void checkHealth(url);
  };

  // ---------------------------------------------------------------- facts
  const updateClinic = (patch: Partial<BridgeClinic>) => {
    const next = { ...clinic, ...patch };
    setClinic(next);
    saveClinic(next, tenantId);
    setFactsSaved(false);
  };

  const updateService = (index: number, patch: Partial<BridgeClinic['services'][number]>) => {
    const services = clinic.services.map((s, i) => (i === index ? { ...s, ...patch } : s));
    updateClinic({ services });
  };

  const addService = () =>
    updateClinic({ services: [...clinic.services, { name: '', price: '', minutes: '' }] });

  const removeService = (index: number) =>
    updateClinic({ services: clinic.services.filter((_, i) => i !== index) });

  // ---------------------------------------------------------------- reply
  const runReply = async () => {
    if (!message.trim()) return;
    setReplyBusy(true);
    setReplyError(null);
    try {
      const result = await suggestReply(bridgeUrl, message.trim(), clinic);
      setReply(result);
      setReplyDraft(result.reply || '');
      void checkHealth(bridgeUrl);
    } catch (e) {
      setReplyError(e instanceof Error ? e.message : 'الطلب فشل');
    } finally {
      setReplyBusy(false);
    }
  };

  // ---------------------------------------------------------------- stt
  const startRecording = async () => {
    setSttError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) window.clearInterval(timerRef.current);
        timerRef.current = null;
        setRecording(false);
        setRecordSeconds(0);
        const blob = new Blob(chunksRef.current, {
          type: chunksRef.current[0]?.type || 'audio/webm',
        });
        void sendAudio(blob);
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch (e) {
      setSttError('مش قادر أفتح المايك. اسمح للمتصفح بالوصول أو ارفع ملف صوت.');
    }
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state === 'recording') rec.stop();
  };

  const sendAudio = async (blob: Blob) => {
    if (blob.size < 800) {
      setSttError('التسجيل قصير أوي');
      return;
    }
    setSttBusy(true);
    setSttError(null);
    try {
      const result = await transcribeAudio(bridgeUrl, blob, 'ar');
      setTranscript(result);
      setTranscriptDraft(result.text || '');
    } catch (e) {
      setSttError(e instanceof Error ? e.message : 'التحويل فشل');
    } finally {
      setSttBusy(false);
    }
  };

  const onFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (file) void sendAudio(file);
  };

  const recheck = async () => {
    try {
      const g = await guardText(bridgeUrl, transcriptDraft);
      setTranscript((prev) => (prev ? { ...prev, guard: g } : prev));
    } catch (e) {
      setSttError(e instanceof Error ? e.message : 'الفحص فشل');
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* ignore */
    }
  };

  // ---------------------------------------------------------------- render
  const tabBtn = (id: Tab, text: string) => (
    <button
      key={id}
      onClick={() => setTab(id)}
      className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
        tab === id ? 'bg-white text-[#214f45] shadow-sm' : 'text-[#4c6058]'
      }`}
    >
      {text}
    </button>
  );

  const statusColor =
    status === 'ok'
      ? 'bg-[#e8f4ee] text-[#2c6650] border-[#cfe6da]'
      : status === 'down'
      ? 'bg-[#fbeae6] text-[#8d3323] border-[#eccfc8]'
      : 'bg-[#f6f2e7] text-[#6d5a26] border-[#e7dfc9]';

  return (
    <div className="space-y-5 font-sans text-[#173b36]" dir="rtl">
      {/* Bridge connection */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-[#f8f6f0] text-[#214f45] flex items-center justify-center">
              <Cpu size={18} />
            </span>
            <div>
              <div className="text-sm font-extrabold">موديل العيادة المحلي</div>
              <div className="text-[11px] text-[#536b60]">
                الرد والتحويل بيشتغلوا على جهاز العيادة، مش على الإنترنت
              </div>
            </div>
          </div>
          <span className={`text-[11px] font-bold px-3 py-1.5 rounded-full border ${statusColor}`}>
            {statusText}
          </span>
        </div>

        <div className="mt-4 space-y-2">
          <input
            className={field}
            placeholder="عنوان الجسر، مثال: http://192.168.1.5:8777"
            value={draftUrl}
            onChange={(e) => setDraftUrl(e.target.value)}
            dir="ltr"
          />
          <div className="flex gap-2">
            <button className={`${primary} flex-1`} onClick={connect}>
              <PlugZap size={16} /> اتصال
            </button>
            <button className={`${ghost} flex-1`} onClick={() => void checkHealth(bridgeUrl)}>
              <RefreshCw size={16} /> فحص
            </button>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-[#536b60]">
          شغّل <code dir="ltr">start.bat</code> على لاب العيادة، وهو هيطبع العنوان اللي تحطه هنا.
          العنوان بيتحفظ على الجهاز ده، ومش بيتبعت لحد.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 rounded-xl bg-[#eae6da] p-1.5">
        {tabBtn('reply', 'اقتراح رد')}
        {tabBtn('stt', 'تحويل كلام')}
        {tabBtn('facts', 'ورقة الحقائق')}
      </div>

      {clinic.services.filter((s) => s.name.trim()).length === 0 && !clinic.hours.trim() && (
        <div className="rounded-xl border border-[#e7dfc9] bg-[#f6f2e7] p-3 text-xs text-[#6d5a26] flex flex-wrap items-center gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span className="flex-1">
            ورقة الحقائق لسه فاضية. الموديل مش هيخترع أسعار ولا مواعيد — هيقول «مش متأكد» ويحوّل
            للاستقبال لحد ما تملأها.
          </span>
          <button
            className="rounded-lg border border-[#d8cba6] bg-white px-3 py-1.5 text-[11px] font-bold text-[#6d5a26]"
            onClick={() => setTab('facts')}
          >
            املأ الورقة
          </button>
        </div>
      )}

      {!connected && (
        <div className="rounded-xl border border-[#e7dfc9] bg-[#f6f2e7] p-3 text-xs text-[#6d5a26] flex items-start gap-2">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            الجسر مش متوصل. الأزرار هتفضل مقفولة لحد ما تحدد عنوان صحيح. الحاسبة والواجهة شغالين
            عادي من غير موديل.
          </span>
        </div>
      )}

      {/* ------------------------------------------------ reply */}
      {tab === 'reply' && (
        <div className="space-y-4">
          <div className={card}>
            <div className="text-sm font-extrabold mb-1">رسالة المريض</div>
            <p className="text-[11px] text-[#536b60] mb-3">
              الصق الرسالة زي ما وصلت. الموديل بيقترح رد، وإنت اللي بتبعت — مفيش حاجة بتتبعت لوحدها.
            </p>
            <textarea
              className={field}
              rows={4}
              placeholder="مثال: عايزة أحجز بكرة الساعة ٧، الكشف بكام؟"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className={primary}
                onClick={() => void runReply()}
                disabled={!connected || replyBusy || !message.trim()}
              >
                {replyBusy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                اقترح رد
              </button>
              <button
                className={ghost}
                onClick={() => {
                  setMessage('');
                  setReply(null);
                  setReplyDraft('');
                  setReplyError(null);
                }}
              >
                <Trash2 size={16} /> مسح
              </button>
            </div>
            {replyError && (
              <div className="mt-3 rounded-xl border border-[#eccfc8] bg-[#fbeae6] p-3 text-xs text-[#8d3323]">
                {replyError}
              </div>
            )}
          </div>

          {reply && (
            <div className={card}>
              <div className="flex flex-wrap gap-2 mb-3">
                {reply.intent && (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#eef3f0] text-[#35564d]">
                    {reply.intent}
                  </span>
                )}
                {reply.handoff === true && (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#fbf1de] text-[#b3762a]">
                    محتاج تدخل منك أو من الاستقبال
                  </span>
                )}
                {reply.handoff === false && (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#e8f4ee] text-[#2c6650]">
                    رد عادي
                  </span>
                )}
                {!reply.parsed && (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#fbeae6] text-[#8d3323]">
                    الصيغة كسرت — راجع النص
                  </span>
                )}
              </div>
              <label className={label}>المسودة (تقدر تعدلها قبل ما تبعتها)</label>
              <textarea
                className={field}
                rows={4}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={ghost} onClick={() => void copy(replyDraft)}>
                  <Clipboard size={16} /> نسخ
                </button>
                <button className={ghost} onClick={() => void runReply()} disabled={replyBusy}>
                  <RefreshCw size={16} /> اقترح تاني
                </button>
              </div>
              <div className="mt-2 text-[11px] text-[#536b60]">
                {[
                  reply.meta?.latency_s != null ? `${reply.meta.latency_s} ثانية` : null,
                  reply.meta?.completion_tokens ? `${reply.meta.completion_tokens} توكن` : null,
                  reply.meta?.tokens_per_s ? `${reply.meta.tokens_per_s} توكن/ث` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------ stt */}
      {tab === 'stt' && (
        <div className="space-y-4">
          <div className={card}>
            <div className="text-sm font-extrabold mb-1">تحويل كلام العيادة</div>
            <p className="text-[11px] text-[#536b60] mb-4">
              سجّل كلام الطبيب أو المريض. النص بيطلع مسودة للمراجعة، والأرقام والأدوية بتتحط في
              قائمة تأكيد قبل ما تعتمدها.
            </p>
            <div className="flex flex-col items-center gap-3 py-2">
              <button
                onClick={() => (recording ? stopRecording() : void startRecording())}
                disabled={!connected || sttBusy}
                className={`w-20 h-20 rounded-full flex items-center justify-center text-white shadow-md disabled:opacity-40 ${
                  recording ? 'bg-[#a4402f] animate-pulse' : 'bg-[#214f45]'
                }`}
              >
                {recording ? <Square size={26} /> : <Mic size={30} />}
              </button>
              <div className="text-xs text-[#536b60]">
                {sttBusy
                  ? 'بيحوّل…'
                  : recording
                  ? `بيتسجل ${String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:${String(
                      recordSeconds % 60
                    ).padStart(2, '0')} — دوس عشان توقف`
                  : 'دوس للتسجيل'}
              </div>
              <label className={`${ghost} cursor-pointer`}>
                <Upload size={16} /> ارفع ملف صوت
                <input type="file" accept="audio/*" className="hidden" onChange={onFile} />
              </label>
            </div>
            {sttError && (
              <div className="mt-3 rounded-xl border border-[#eccfc8] bg-[#fbeae6] p-3 text-xs text-[#8d3323]">
                {sttError}
              </div>
            )}
          </div>

          {transcript && (
            <div className={card}>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#eef3f0] text-[#35564d]">
                  مسودة للمراجعة
                </span>
                {transcript.duration_s ? (
                  <span className="text-[11px] text-[#536b60]">المدة {transcript.duration_s}ث</span>
                ) : null}
                {transcript.elapsed_s ? (
                  <span className="text-[11px] text-[#536b60]">التحويل {transcript.elapsed_s}ث</span>
                ) : null}
              </div>
              <label className={label}>النص (عدّله زي ما تسمعه)</label>
              <textarea
                className={field}
                rows={6}
                value={transcriptDraft}
                onChange={(e) => setTranscriptDraft(e.target.value)}
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={ghost} onClick={() => void recheck()}>
                  <ShieldCheck size={16} /> افحص الأرقام تاني
                </button>
                <button className={ghost} onClick={() => void copy(transcriptDraft)}>
                  <Clipboard size={16} /> نسخ
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(transcript.guard?.checklist || []).length === 0 ? (
                  <span className="text-[11px] px-2.5 py-1.5 rounded-lg bg-[#e8f4ee] border border-[#cfe6da] text-[#2c6650]">
                    مفيش أرقام أو أدوية محتاجة تأكيد
                  </span>
                ) : (
                  (transcript.guard?.checklist || []).map((line, i) => (
                    <span
                      key={i}
                      className="text-[11px] px-2.5 py-1.5 rounded-lg bg-[#f6f2e7] border border-[#e7dfc9] text-[#6d5a26]"
                    >
                      {line}
                    </span>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------ facts */}
      {tab === 'facts' && (
        <div className={card}>
          <div className="text-sm font-extrabold mb-1">ورقة حقائق العيادة</div>
          <p className="text-[11px] text-[#536b60] mb-4">
            دي الحقائق الوحيدة اللي الموديل مسموح يجاوب منها. اللي تسيبه فاضي، الموديل هيقول إنه مش
            متأكد ويحوّل للاستقبال — وده أأمن من إنه يخترع.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={label}>اسم العيادة</label>
              <input
                className={field}
                value={clinic.name}
                onChange={(e) => updateClinic({ name: e.target.value })}
              />
            </div>
            <div>
              <label className={label}>التخصص</label>
              <input
                className={field}
                value={clinic.specialty}
                onChange={(e) => updateClinic({ specialty: e.target.value })}
              />
            </div>
          </div>

          <div className="mt-4">
            <label className={label}>الخدمات والأسعار</label>
            <div className="space-y-2">
              {clinic.services.map((s, i) => (
                <div key={i} className="grid grid-cols-[1fr_90px_70px_36px] gap-2">
                  <input
                    className={field}
                    placeholder="اسم الخدمة"
                    value={s.name}
                    onChange={(e) => updateService(i, { name: e.target.value })}
                  />
                  <input
                    className={field}
                    placeholder="السعر"
                    value={s.price}
                    onChange={(e) => updateService(i, { price: e.target.value })}
                  />
                  <input
                    className={field}
                    placeholder="دقيقة"
                    value={s.minutes}
                    onChange={(e) => updateService(i, { minutes: e.target.value })}
                  />
                  <button
                    className="rounded-xl border border-[#dce3d7] bg-white text-[#a4402f]"
                    onClick={() => removeService(i)}
                    aria-label="احذف"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button className={`${ghost} mt-2`} onClick={addService}>
              + خدمة
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
            <div>
              <label className={label}>المواعيد</label>
              <input
                className={field}
                value={clinic.hours}
                onChange={(e) => updateClinic({ hours: e.target.value })}
                placeholder="السبت–الخميس من ٤ لـ ٩"
              />
            </div>
            <div>
              <label className={label}>العنوان</label>
              <input
                className={field}
                value={clinic.address}
                onChange={(e) => updateClinic({ address: e.target.value })}
              />
            </div>
            <div>
              <label className={label}>قبل الميعاد يجيب</label>
              <input
                className={field}
                value={clinic.prep}
                onChange={(e) => updateClinic({ prep: e.target.value })}
                placeholder="البطاقة، التحاليل القديمة، قائمة الأدوية"
              />
            </div>
            <div>
              <label className={label}>الدفع</label>
              <input
                className={field}
                value={clinic.payment}
                onChange={(e) => updateClinic({ payment: e.target.value })}
                placeholder="كاش في العيادة"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={label}>سياسة التغيير</label>
              <input
                className={field}
                value={clinic.change_policy}
                onChange={(e) => updateClinic({ change_policy: e.target.value })}
                placeholder="تغيير الميعاد مجاني قبل ٢٤ ساعة"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              className={primary}
              onClick={() => {
                saveClinic(clinic, tenantId);
                setFactsSaved(true);
              }}
            >
              <Save size={16} /> حفظ
            </button>
            <button
              className={ghost}
              onClick={() => {
                const reset = { ...EMPTY_CLINIC, name: tenantName || '' };
                setClinic(reset);
                saveClinic(reset, tenantId);
                setFactsSaved(false);
              }}
            >
              <Trash2 size={16} /> تفريغ
            </button>
            {factsSaved && (
              <span className="text-[11px] text-[#2c6650] flex items-center gap-1">
                <CheckCircle2 size={14} /> اتحفظت على الجهاز
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
