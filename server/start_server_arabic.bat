@echo off
REM Ayadati Halan - EXPERIMENTAL Arabic fine-tuned large-v3 (CT2 int8)
REM Model: dev-ahmedhany/whisper-large-v3-arabic-ft-v3-ct2-int8 (~1.6 GB, first run only)
REM Published Egyptian WER 23.90% vs 38.48% zero-shot large-v3 (model card).
REM Tested 2026-12-12 on Abdelrahman's voice notes vs large-v3+prompt:
REM dialect slightly more colloquial, but English terms worse (transliterated
REM or mangled) and WITH the prompt it repeats and runs ~4x slower - hence
REM --no-prompt below. Verdict: large-v3+prompt stays the recommended setup;
REM this remains experimental, not clinic-ready.
cd /d "%~dp0"
python -c "import faster_whisper" 2>nul || pip install -r requirements.txt
python server.py --model dev-ahmedhany/whisper-large-v3-arabic-ft-v3-ct2-int8 --beam 2 --no-prompt
pause
