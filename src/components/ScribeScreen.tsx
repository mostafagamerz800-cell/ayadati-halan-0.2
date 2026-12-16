import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Square, ShieldCheck, Trash2, ArrowRight, Sun } from "lucide-react";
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
 * The review is deliberately strict. The engine test scored about 81% word accuracy, turned a
 * glucose reading of 240 into 42 every time it tried, and established nothing about doses. So
 * every number and every dose in the draft is its own thing the doctor must tick, one by one, and
 * each answer is shown next to the question it answers, because a negation only means something
 * against the question that was asked.
 *
 * A recording has to survive a real visit, so the screen says out loud what the browser is doing:
 * the wake lock is requested and re-requested, a hidden tab is called out instead of recording
 * quietly, and a microphone that goes away mid-visit stops cleanly with what was captured kept.
 */

const CONSENT_KEY = "ayadati.scribe.consent.v1";

type Stage = "checking" | "down" | "ready";
type WakeState = "idle" | "held" | "refused" | "lost";
type WakeSentinel = { release: () => Promise<void>; addEventListener: (type: string, fn: () => void) => void };

const consentLines = [
  "اللي بيتسجل: صوت الزيارة من مايك الجهاز، من لحظة ما تدوس تسجيل لحد ما توقف.",
  `فين بيروح: للجسر اللي شغال على الجهاز ده (${BRIDGE_BASE}). مفيش حاجة بتتبعت للإنترنت ولا لأي سيرفر بره.`,
  "الجسر بيكتب التسجيل في ملف مؤقت على الجهاز، وبيشيله بعد التحويل، وكمان لو التحويل فشل بخطأ. اللي مش مضمون: لو البرنامج اتقفل فجأة أو الجهاز فصل في نص التحويل، الملف المؤقت ممكن يفضل على القرص، ومحدش بيشيله غيرك.",
  "التطبيق نفسه بيمسك التسجيل في ذاكرة الصفحة لحد ما النص يرجع، وبعدها بيرميه. مفيش صوت بيتحفظ في المتصفح: لو قفلت الصفحة أو عملت تحديث، التسجيل بيروح.",
  "اللي بيشوفه: الطبيب اللي داخل بحسابه على الجهاز ده. النص مش بيتحفظ في ملف المريض من نفسه.",
  "النص مسودة من الماكينة: دقة الكلام حوالي ٨١٪ في اختباراتهم، والأرقام والجرعات مش مضمونة، ولازم تراجعها وتعتمدها بنفسك.",
  "المسح: زرار «امسح» بيشيل النص من الشاشة، والصوت بيترمي من ذاكرة الصفحة، ومفيش نسخة محفوظة عندنا.",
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
  const [wakeState, setWakeState] = useState<WakeState>("idle");
  const [hiddenDuring, setHiddenDuring] = useState(false);
  const [micLost, setMicLost] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const ticker = useRef<number | null>(null);
  const recordingRef = useRef(false);
  const wakeRef = useRef<WakeSentinel | null>(null);
  const finalizedRef = useRef(false);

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

  /** Ask the browser to keep the screen on. It can refuse, and then the screen says so. */
  const holdScreenAwake = async () => {
    const api = (navigator as Navigator & { wakeLock?: { request: (kind: "screen") => Promise<WakeSentinel> } }).wakeLock;
    if (!api || typeof api.request !== "function") {
      setWakeState("refused");
      return;
    }
    try {
      const sentinel = await api.request("screen");
      wakeRef.current = sentinel;
      setWakeState("held");
      // The browser can drop it on its own (a hidden tab does). Say so instead of assuming.
      sentinel.addEventListener("release", () => {
        if (recordingRef.current) setWakeState("lost");
      });
    } catch {
      setWakeState("refused");
    }
  };

  const dropScreenAwake = () => {
    const held = wakeRef.current;
    wakeRef.current = null;
    setWakeState("idle");
    if (held) void held.release().catch(() => {});
  };

  // A hidden tab is where a visit recording dies: the browser throttles the page and the wake
  // lock is released. Come back and it is re-requested, and the doctor is told it happened.
  useEffect(() => {
    const onVisibility = () => {
      if (!recordingRef.current) return;
      if (document.visibilityState === "hidden") {
        setHiddenDuring(true);
        return;
      }
      void holdScreenAwake();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const open = useMemo(
    () => visits.filter((row) => String(row.status || "") === "confirmed" && !(row as { cancelledAt?: number }).cancelledAt),
    [visits],
  );
  const chosen = open.find((row) => row.id === visitId) || null;

  // Every number and dose in what the doctor is looking at right now, not in what the engine said.
  const items = useMemo(() => draftItems(draft), [draft]);
  const unchecked = items.filter((item) => !checked[item.key]);
  const segments = transcript?.segments || [];

  /** Send whatever audio was captured, once, and show the draft it comes back with. */
  const finalize = async (type: string) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    if (ticker.current) window.clearInterval(ticker.current);
    const audio = new Blob(chunks.current, { type: type || "audio/webm" });
    // The audio now lives only in this request. Drop the recorded chunks so nothing keeps a copy
    // in the page's memory once the transcript is what matters.
    chunks.current = [];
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

  const start = async () => {
    setError("");
    setApproved(false);
    setTranscript(null);
    setDraft("");
    setChecked({});
    setHiddenDuring(false);
    setMicLost(false);
    finalizedRef.current = false;
    chunks.current = [];
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("المتصفح ما قدرش يفتح المايك. اسمح للموقع بالمايك من إعدادات المتصفح وجرّب تاني.");
      return;
    }
    const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "" });
    rec.ondataavailable = (event) => {
      if (event.data.size) chunks.current.push(event.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      void finalize(rec.mimeType || "audio/webm");
    };
    // If the microphone goes away mid-visit (permission withdrawn, device unplugged), stop the
    // recording cleanly and keep what was already captured instead of pretending it is running.
    stream.getAudioTracks().forEach((track) => {
      track.addEventListener("ended", () => {
        setMicLost(true);
        setError("المايك اتقفل في نص التسجيل. وقفنا التسجيل وحفظنا اللي اتسجل قبله، وراجعه قبل ما تعتمد.");
        recordingRef.current = false;
        setRecording(false);
        dropScreenAwake();
        if (rec.state !== "inactive") rec.stop();
        else void finalize(rec.mimeType || "audio/webm");
      });
    });
    recorder.current = rec;
    // A chunk every second means a recording that is cut short still has audio to transcribe.
    rec.start(1000);
    recordingRef.current = true;
    setRecording(true);
    setSeconds(0);
    void holdScreenAwake();
    ticker.current = window.setInterval(() => setSeconds((value) => value + 1), 1000);
  };

  const stop = () => {
    recordingRef.current = false;
    setRecording(false);
    dropScreenAwake();
    if (!recorder.current || recorder.current.state === "inactive") {
      void finalize(recorder.current?.mimeType || "audio/webm");
      return;
    }
    recorder.current.stop();
  };

  const discard = () => {
    chunks.current = [];
    setTranscript(null);
    setDraft("");
    setChecked({});
    setApproved(false);
    setError("");
    setMicLost(false);
    setHiddenDuring(false);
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
          <>
            <p role="status" id="scribe-recording-line">
              بنسجل... <bdi>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</bdi>
            </p>
            <p className="field-hint" id="scribe-keep-open">
              سيب التاب قدامك والشاشة مفتوحة لحد ما تخلص. لو خرجت من التاب، المتصفح ممكن يوقّف التسجيل.
            </p>
            <p
              className={wakeState === "held" ? "field-hint" : "auth-alert"}
              role={wakeState === "held" ? "status" : "alert"}
              id="scribe-wake-line"
            >
              {wakeState === "held" && (
                <>
                  <Sun size={14} /> الشاشة مش هتقفل أثناء التسجيل.
                </>
              )}
              {wakeState === "refused" && (
                <>المتصفح رفض إنه يسيب الشاشة صاحية. الشاشة ممكن تقفل لوحدها والتسجيل يقف، فخليك ماسك الجهاز أو خلي الشاشة قدامك.</>
              )}
              {wakeState === "lost" && (
                <>
                  الشاشة بقت ممكن تقفل تاني (المتصفح لغى الإذن، غالبًا لأنك خرجت من التاب). رجّع التاب لقدام وتأكد إن التسجيل لسه شغال.
                  <button className="text-link" type="button" id="scribe-wake-retry" onClick={() => void holdScreenAwake()}>
                    حاول تاني
                  </button>
                </>
              )}
              {wakeState === "idle" && <>بنحاول نمنع الشاشة إنها تقفل...</>}
            </p>
          </>
        )}
        {hiddenDuring && (
          <div className="auth-alert" role="alert" id="scribe-hidden-warning">
            <p>
              خرجت من التاب أثناء التسجيل. المتصفح ممكن يكون وقّف الصوت أو بعّده عن المايك في الوقت ده،
              فالتسجيل مش مضمون من اللحظة دي. راجع المسودة كويس، ولو الزيارة لسه مكملة الأفضل تسجل من جديد.
            </p>
          </div>
        )}
        {micLost && (
          <div className="auth-alert" role="alert" id="scribe-mic-lost">
            <p>
              المايك اتقفل في نص التسجيل (إذن اتشال أو الجهاز اتفصل). وقفنا التسجيل بنفسه، واللي اتسجل
              قبله محفوظ وجاي في المسودة تحت — بس الجزء اللي بعده مش موجود.
            </p>
          </div>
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
