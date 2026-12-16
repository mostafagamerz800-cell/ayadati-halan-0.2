import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Square, ShieldCheck, Trash2, ArrowRight } from "lucide-react";
import { pilotBookings, pilotClinicId, pilotSubscribe } from "../lib/pilotBackend";
import {
  BRIDGE_BASE,
  bridgeHealth,
  draftItems,
  isQuestion,
  transcribe,
  type BridgeHealth,
  type Transcript,
} from "../lib/scribe";
import "./pilot.css";

/**
 * السكرايب: the doctor records the visit, the bridge on this machine turns it into Arabic text,
 * and the doctor reviews a draft and approves it. Nothing is sent anywhere else, and nothing is
 * written into a patient's record from here: the approved draft is the doctor's to use.
 *
 * The review step is deliberately strict. The engine test scored about 81% word accuracy, turned
 * a glucose reading of 240 into 42 every time it tried, and established nothing about doses. So
 * every number and every dose in the draft is its own thing the doctor must tick, one by one, and
 * each answer is shown next to the question it answers, because a negation only means something
 * against the question that was asked.
 */

const CONSENT_KEY = "ayadati.scribe.consent.v1";

type Stage = "checking" | "down" | "ready";

const consentLines = [
  "اللي بيتسجل: صوت الزيارة من مايك الجهاز، من لحظة ما تدوس تسجيل لحد ما توقف.",
  `فين بيروح: للجسر اللي شغال على الجهاز ده (${BRIDGE_BASE}). مفيش حاجة بتتبعت للإنترنت ولا لأي سيرفر بره.`,
  "الصوت بيتحوّل لنص على الجهاز، والملف المؤقت اللي بيتكتب عليه بيتشال بعد التحويل.",
  "اللي بيشوفه: الطبيب اللي داخل بحسابه على الجهاز ده. النص مش بيتحفظ في ملف المريض من نفسه.",
  "النص مسودة من الماكينة: دقة الكلام حوالي ٨١٪ في اختباراتهم، والأرقام والجرعات مش مضمونة، ولازم تراجعها وتعتمدها بنفسك.",
  "المسح: زرار «امسح» بيشيل النص من الشاشة، ومفيش نسخة تانية محفوظة عندنا.",
];

export function ScribeScreen({ onBack }: { onBack: () => void }) {
  const [accepted, setAccepted] = useState(() => {
    try {
      return window.localStorage.getItem(CONSENT_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [stage, setStage] = useState<Stage>("checking");
  const [health, setHealth] = useState<BridgeHealth | null>(null);
  const [visitId, setVisitId] = useState("");
  const [visits, setVisits] = useState(() => pilotBookings());
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const [draft, setDraft] = useState("");
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const ticker = useRef<number | null>(null);

  const checkBridge = async () => {
    setStage("checking");
    setError("");
    try {
      const next = await bridgeHealth();
      setHealth(next);
      setStage("ready");
    } catch {
      setHealth(null);
      setStage("down");
    }
  };

  useEffect(() => {
    if (!accepted) return;
    void checkBridge();
    const stop = pilotSubscribe(() => setVisits(pilotBookings()));
    return () => {
      stop();
      if (ticker.current) window.clearInterval(ticker.current);
    };
  }, [accepted]);

  const open = useMemo(
    () => visits.filter((row) => String(row.status || "") === "confirmed" && !(row as { cancelledAt?: number }).cancelledAt),
    [visits],
  );
  const chosen = open.find((row) => row.id === visitId) || null;

  // Every number and dose in what the doctor is looking at right now, not in what the engine said.
  const items = useMemo(() => draftItems(draft), [draft]);
  const unchecked = items.filter((item) => !checked[item.key]);
  const segments = transcript?.segments || [];

  const start = async () => {
    setError("");
    setApproved(false);
    setTranscript(null);
    setDraft("");
    setChecked({});
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "" });
      chunks.current = [];
      rec.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (ticker.current) window.clearInterval(ticker.current);
        const audio = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
        if (!audio.size) {
          setError("التسجيل طلع فاضي. جرّب تاني وتكلم قريب من المايك.");
          setBusy(false);
          return;
        }
        setBusy(true);
        try {
          const result = await transcribe(audio);
          setTranscript(result);
          setDraft(String(result.text || "").trim());
        } catch (err) {
          setError(
            (err as Error).name === "AbortError"
              ? "الجسر خد وقت طويل وما ردّش. الزيارة الطويلة بتاخد وقت على المعالج، جرّب تقسمها."
              : "الجسر ما ردّش على التسجيل. اتأكد إنه لسه شغال على الجهاز ده.",
          );
        } finally {
          setBusy(false);
        }
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
      setSeconds(0);
      ticker.current = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    } catch {
      setError("المتصفح ما قدرش يفتح المايك. اسمح للموقع بالمايك من إعدادات المتصفح وجرّب تاني.");
    }
  };

  const stop = () => {
    if (!recorder.current || recorder.current.state === "inactive") return;
    recorder.current.stop();
    setRecording(false);
  };

  const discard = () => {
    setTranscript(null);
    setDraft("");
    setChecked({});
    setApproved(false);
    setError("");
  };

  const shell = (children: React.ReactNode) => (
    <div className="clinic-site" dir="rtl">
      <main className="clinic-section">
        <div className="clinic-container directory-container">
          <button className="text-link" onClick={onBack}>
            <ArrowRight size={18} />
            رجوع
          </button>
          <div className="section-heading">
            <span className="eyebrow">السكرايب</span>
            <h1>سكرايب الزيارة</h1>
            <p className="field-hint" id="scribe-local-note">
              كل حاجة بتحصل على الجهاز ده: الصوت والنص مش بيخرجوا منه. العنوان اللي التطبيق بيكلمه:{" "}
              <bdi>{BRIDGE_BASE}</bdi>
            </p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );

  if (!accepted)
    return shell(
      <section className="directory-clinic-page" id="scribe-consent">
        <h2>قبل أول تسجيل</h2>
        <ul className="scribe-consent-list">
          {consentLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <button
          className="clinic-button primary"
          id="scribe-consent-accept"
          type="button"
          onClick={() => {
            try {
              window.localStorage.setItem(CONSENT_KEY, "1");
            } catch {
              /* a blocked storage still lets the doctor go on for this session */
            }
            setAccepted(true);
          }}
        >
          <ShieldCheck size={18} /> فهمت، ابدأ
        </button>
      </section>,
    );

  if (stage === "checking")
    return shell(
      <p role="status" id="scribe-checking">
        بنشوف الجسر شغال على الجهاز ده...
      </p>,
    );

  if (stage === "down")
    return shell(
      <section className="directory-empty" id="scribe-bridge-down">
        <h2>الجسر مش شغال على الجهاز ده</h2>
        <p>
          التطبيق جرّب يكلم <bdi>{BRIDGE_BASE}</bdi> وما لقاش رد. شغّل برنامج الجسر على نفس الجهاز
          (دوس على ملف التشغيل بتاعه وسيبه مفتوح)، وبعدين اضغط «جرّب تاني».
        </p>
        <p className="field-hint">
          ولو الجسر شغال فعلًا، يبقى المتصفح مانع الموقع يكلم جهازك: من إعدادات الموقع في المتصفح
          اسمح بالوصول للأجهزة اللي على الشبكة، وبعدين «جرّب تاني». التطبيق مش بيعرف يفرّق بين
          الحالتين من جوه، عشان كده بيقول الاتنين.
        </p>
        <button className="clinic-button primary" type="button" id="scribe-retry" onClick={() => void checkBridge()}>
          جرّب تاني
        </button>
      </section>,
    );

  if (recording || busy || transcript)
    return shell(
      <section className="directory-clinic-page" id="scribe-session">
        <h2>{chosen ? `زيارة: ${chosen.name}` : "زيارة"}</h2>
        {recording && (
          <p role="status" id="scribe-recording-line">
            بنسجل... <bdi>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</bdi>
          </p>
        )}
        {busy && (
          <p role="status" id="scribe-busy-line">
            الجسر بيحوّل التسجيل لنص على الجهاز...
          </p>
        )}
        {!recording && !busy && transcript && (
          <>
            <div className="scribe-warning" role="alert" id="scribe-warning">
              <strong>دي مسودة من الماكينة، مش نص موثوق زي ما هو.</strong>
              <p>
                دقة الكلام حوالي ٨١٪ في اختباراتهم، والجرعات مش متأكد منها خالص. في اختبار عندهم قراءة
                سكر ٢٤٠ طلعت ٤٢ في كل المحاولات. راجع كل رقم وكل جرعة بنفسك.
              </p>
            </div>

            {segments.length > 0 && (
              <div className="scribe-segments" id="scribe-segments">
                <h3>اللي اتقال، بالترتيب</h3>
                <ol>
                  {segments.map((segment, index) => {
                    const question = isQuestion(segment.text);
                    const previous = index > 0 ? segments[index - 1] : null;
                    return (
                      <li key={`${segment.start}-${index}`} className={question ? "is-question" : "is-answer"}>
                        <span className="scribe-tag">{question ? "سؤال" : "رد"}</span>
                        <span>{segment.text}</span>
                        {!question && previous && isQuestion(previous.text) && (
                          <em className="scribe-pair">رد على: {previous.text}</em>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            <p className="field-hint">مسودة من الجسر. راجعها وصحّحها قبل أي اعتماد.</p>
            <textarea
              id="scribe-draft"
              value={draft}
              rows={8}
              onChange={(event) => {
                setDraft(event.target.value);
                // A changed draft is a new draft: nothing stays confirmed across an edit.
                setChecked({});
                setApproved(false);
              }}
            />

            {items.length > 0 && (
              <div className="scribe-confirm" id="scribe-confirm">
                <h3>
                  أكد كل رقم وكل جرعة بنفسك ({items.length - unchecked.length}/{items.length})
                </h3>
                <ul>
                  {items.map((item) => (
                    <li key={item.key}>
                      <label htmlFor={`confirm-${item.key}`}>
                        <input
                          id={`confirm-${item.key}`}
                          type="checkbox"
                          checked={!!checked[item.key]}
                          onChange={(event) => {
                            setChecked((current) => ({ ...current, [item.key]: event.target.checked }));
                            setApproved(false);
                          }}
                        />
                        <span className="scribe-item-kind">{item.kind === "dose" ? "جرعة" : "رقم"}</span>
                        <bdi className="scribe-item-value">{item.value}</bdi>
                        <span className="field-hint">{item.context}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {Array.isArray(transcript.guard?.checklist) && transcript.guard!.checklist!.length > 0 && (
              <div className="scribe-guard" id="scribe-guard">
                <h3>الجسر كمان نبه على</h3>
                <ul>
                  {transcript.guard!.checklist!.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="scribe-actions">
              <button
                className="clinic-button primary"
                type="button"
                id="scribe-approve"
                disabled={!draft.trim() || unchecked.length > 0 || approved}
                onClick={() => setApproved(true)}
              >
                راجعت كل رقم واعتمدت المسودة
              </button>
              <button className="text-link" type="button" id="scribe-discard" onClick={discard}>
                <Trash2 size={16} /> امسح
              </button>
            </div>
            {unchecked.length > 0 && (
              <p className="field-hint" id="scribe-unchecked">
                فاضل {unchecked.length} حاجة تأكدها قبل الاعتماد.
              </p>
            )}
            {approved && (
              <p role="status" id="scribe-approved">
                المسودة معتمدة عندك. انسخها لملف المريض بنفسك، ومفيش حاجة اتحفظت عندنا.
              </p>
            )}
          </>
        )}
        {error && (
          <p className="auth-alert" role="alert" id="scribe-error">
            {error}
          </p>
        )}
        <div className="scribe-actions">
          {recording ? (
            <button className="clinic-button primary" type="button" id="scribe-stop" onClick={stop}>
              <Square size={16} /> وقف التسجيل
            </button>
          ) : (
            !busy && (
              <button className="clinic-button" type="button" id="scribe-restart" onClick={() => void start()}>
                <Mic size={16} /> سجّل من جديد
              </button>
            )
          )}
        </div>
      </section>,
    );

  return shell(
    <section className="directory-clinic-page" id="scribe-pick-visit">
      <h2>اختار الزيارة</h2>
      {open.length === 0 ? (
        <p className="directory-empty" id="scribe-no-visits">
          مفيش زيارة مؤكدة في الطابور دلوقتي. السكرايب بيسجل زيارة موجودة، عشان النص يتربط بمريض.
        </p>
      ) : (
        <>
          <label className="directory-filter" htmlFor="scribe-visit">
            <span>الزيارة</span>
            <select id="scribe-visit" value={visitId} onChange={(event) => setVisitId(event.target.value)}>
              <option value="">اختار زيارة من الطابور</option>
              {open.map((row) => (
                <option key={row.id} value={row.id}>
                  {`${row.name || "مريض"} · ${row.date || ""} ${row.turn ? `· دور ${row.turn}` : ""}`}
                </option>
              ))}
            </select>
          </label>
          <button
            className="clinic-button primary"
            type="button"
            id="scribe-start"
            disabled={!chosen}
            onClick={() => void start()}
          >
            <Mic size={18} /> ابدأ التسجيل
          </button>
          {!chosen && (
            <p className="field-hint" id="scribe-need-visit">
              التسجيل مش بيبدأ قبل ما تختار الزيارة.
            </p>
          )}
        </>
      )}
      {health?.stt && (
        <p className="field-hint" id="scribe-stt-state">
          حالة تحويل الكلام على الجهاز: <bdi>{health.stt.state}</bdi>
        </p>
      )}
      {error && (
        <p className="auth-alert" role="alert" id="scribe-error">
          {error}
        </p>
      )}
    </section>,
  );
}

export const scribeClinic = pilotClinicId;
