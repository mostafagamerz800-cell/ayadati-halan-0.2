# Scribe v2 — measured test (2026-12-13)

Pipeline: large-v3 int8 CPU, beam 5, VAD + word timestamps, max_new_tokens=224,
trimmed hybrid prompt (full prompt.txt = 227 tokens breaks the 448 cap with
224 — measured crash, fixed by trimming) → lexicon correction → number
plausibility flags → deterministic structuring → HTML/JSON review note.

## Clinical recording (his real 1:54, 113.7s)
- ASR wall time 225.1s on this VM (~2x audio length; clinic PC/GPU faster).
- Raw ASR this run: 38.5 arrived CORRECT as words (ثمانية وثلاثين ونص);
  مضاد حيوي garbled (موضوع حقيقي), بنسلين garbled (ابن السلم), أوجمنتين/
  باراسيتامول variant spellings, تورم/طفح garbled, no closing hallucination.
- After correction+structuring: **12/12 fields filled**, 0 missing, 5 drug/
  term corrections all flagged for review, negation preserved explicitly
  (no antibiotic, no penicillin allergy, no dyspnea), vitals 100/65 + 22kg
  and CRP 12 recovered from spoken number-words and marked "راجع الرقم".
- On the earlier stage-2 raw text (830.5 corruption): 12/12 filled and the
  830.5 flagged danger with candidate 38.5, NOT silently fixed; closing
  hallucination شكرا للمشاهدة removed.
- Voice note (tech speech, non-clinical): 0/12 filled, all missing + follow-up
  questions — no invented fields. This is the Manara behavior working.

## Honest limits
- One clinical recording; fill rate is not accuracy. Medication field still
  carries raw phrasing (dose in words) for clinician cleanup.
- Structuring is rules/lexicon, not LLM: unseen phrasings will miss fields
  (they then show missing + a question, the safe failure mode).
- No synthetic-TTS benchmark run: no Arabic TTS on this VM; Manara's 95/100
  is synthetic-TTS and not comparable to our real-recording numbers anyway.
- Draft only. Numbers/drugs/negation require clinician confirmation.
