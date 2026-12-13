# السكرايب (ambient) — فرع `approved-scribe-v2-20261213`

نسخة كاملة من «السكرايب»: تفريغ زيارة الطبيب والمريض بالعربية المصرية على جهاز
العيادة نفسه، ثم ملاحظة منظمة بقالب تخصص، **مسودة** يراجعها الطبيب ويعتمدها.

## اللي في الفرع

- `src/components/LocalTranscribeTab.tsx` — تبويب الطبيب «السكرايب (ambient)»:
  معاينة حية كل ١٢ ثانية، وسكرايب لتسجيل الزيارة كاملًا أو ملف صوت، وحقول
  ناقصة تظهر ناقصة، وتنبيهات أرقام وأدوية، ومسودة لا تتنسخ إلا بعد «راجعت
  المسودة وأعتمدها». مفيش حفظ تلقائي في ملف أي مريض.
- `src/App.tsx` — التبويب `ambient` بقى يفتح `LocalTranscribeTab` بدل
  `AmbientDemoTab`، واسم التبويب اتغيّر من «تجربة التسجيل الذكي» إلى
  «السكرايب (ambient)».
- `server/` — سيرفر التفريغ المحلي: `server.py` (`/health`, `/transcribe`,
  `/scribe`)، `prompt.txt`، `requirements.txt`، مشغّلات `.bat`،
  و`server/scribe_v2/` فيه خط السكرايب (معجم + فحص أرقام + قوالب تخصص)
  والاختبارات و`run_clinical_eval.py`.

## التشغيل على جهاز العيادة

`server/start_server_large.bat` (أول مرة بينزّل موديل large-v3 ~٣٫١ جيجا مرة
واحدة، وبعدها أوفلاين). التفاصيل في `server/README.md`.

## النشر على GitHub Pages

الصفحة المنشورة بتتقدم من جذر `main`، فالملفات المبنية هي اللي تترفع:

1. `npm install --legacy-peer-deps`
2. `cp index.source.html index.html`
3. `npx vite build --base=/ayadati-halan-0.2/`
4. رفع `index.html` و`assets/` الناتجين إلى جذر `main`.

**مهم:** `npm run build:pages` بيبني نسخة الـpilot (`VITE_SECURE_PILOT=true`
→ `PilotApp`)، والـpilot مافيهوش تبويبات الطبيب أصلًا، فلو النشر اتعمل بيه
التبويب هيختفي.

## اللي اتحقق منه (١٣ ديسمبر ٢٠٢٦)

`npx tsc --noEmit` نضيف، بناء Vite على مسار Pages ناجح، التبويب بيرندر في
بوابة الطبيب على عرض موبايل، والسيرفر بيرد على `/health` و`/transcribe`
و`/scribe`، واختبار الهيكلة `server/scribe_v2/test_scribe_structuring.py`
بيعدّي ١٧/١٧. تفاصيل القياسات في `server/scribe_v2/RESULTS.md`.
