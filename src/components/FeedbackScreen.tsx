import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { sentToday, submitFeedback } from '../lib/feedback';
import { ThemeToggle } from './ThemeToggle';
import './secure-portals.css';

const screens = [
  { id: 'patient', label: 'بوابة المريض' },
  { id: 'directory', label: 'دليل العيادات' },
  { id: 'messages', label: 'الرسائل' },
  { id: 'other', label: 'مكان تاني' },
];

/** Where a patient tells us how the site treated them: rating, words, and a way to reach them. */
export function FeedbackScreen({ onBack }: { onBack: () => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [contact, setContact] = useState('');
  const [screen, setScreen] = useState('patient');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [already, setAlready] = useState(false);

  useEffect(() => {
    // A visitor who just sent it from an anonymous session is signed out again, which
    // remounts this screen: keep the thank-you rather than showing an empty form.
    const key = 'ayadati.feedback.sent';
    const today = new Date().toISOString().slice(0, 10);
    if (window.localStorage.getItem(key) === today) {
      setDone(true);
      setAlready(true);
    }
    void sentToday().then((row) => {
      if (row) {
        setAlready(true);
        setRating(row.rating || 0);
        setComment(row.comment || '');
      }
    });
  }, []);

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await submitFeedback({ rating, comment, contact, screen });
      setDone(true);
      setAlready(true);
      window.localStorage.setItem('ayadati.feedback.sent', new Date().toISOString().slice(0, 10));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'الإرسال ما تمش. حاول تاني.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pilot-app">
      <ThemeToggle />
      <main className="portal-session-status" dir="rtl" lang="ar" style={{ maxWidth: 620, margin: '0 auto' }}>
        <h1>رأيك في الموقع</h1>
        <p>
          كلمة منك بتفرق: قولنا التقييم، وإيه اللي زعل أو عجبك. مش لازم اسمك ولا رقمك، وكل
          حقل اختياري غير التقييم أو التعليق (واحد منهم على الأقل).
        </p>
        {already && !done && <p role="status">إنت بعت رأيك النهاردة قبل كده، وأي إرسال جديد بيحدّثه.</p>}
        {done && <p role="status">وصلنا رأيك، شكرًا. اتسجل باسم حسابك النهاردة ومش هيتكرر بالغلط.</p>}
        <form
          className="auth-form clinic-request-form"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <label id="rating-label">التقييم</label>
          <div role="group" aria-labelledby="rating-label" style={{ display: 'flex', gap: 6 }}>
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                aria-label={`${value} من 5`}
                aria-pressed={rating === value}
                className="portal-button"
                onClick={() => setRating(value)}
                style={{ background: rating >= value ? '#f59e0b' : undefined, color: rating >= value ? '#111' : undefined }}
              >
                <Star size={16} />
                {value}
              </button>
            ))}
          </div>
          <label htmlFor="feedback-comment">تعليقك</label>
          <textarea
            id="feedback-comment"
            maxLength={600}
            rows={5}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="مثال: الحجز سهل، بس عايز أشوف الميعاد الفاضي أسرع."
            className="auth-input-wrap"
            style={{ width: '100%', padding: 12, borderRadius: 12, border: '1px solid #cbd5e1' }}
          />
          <label htmlFor="feedback-contact">تحب نتواصل معاك؟ (اختياري)</label>
          <div className="auth-input-wrap">
            <input
              id="feedback-contact"
              dir="ltr"
              maxLength={120}
              value={contact}
              onChange={(event) => setContact(event.target.value)}
              placeholder="موبايل أو إيميل"
            />
          </div>
          <label htmlFor="feedback-screen">إنت بتتكلم عن أنهي شاشة؟</label>
          <div className="auth-input-wrap">
            <select id="feedback-screen" value={screen} onChange={(event) => setScreen(event.target.value)}>
              {screens.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          {error && (
            <div className="auth-alert" role="alert">
              <p>{error}</p>
            </div>
          )}
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? 'جارٍ الإرسال...' : 'ابعت رأيك'}
          </button>
        </form>
        <div className="clinic-request-actions">
          <button className="portal-button" type="button" onClick={onBack}>
            رجوع
          </button>
        </div>
      </main>
    </div>
  );
}
