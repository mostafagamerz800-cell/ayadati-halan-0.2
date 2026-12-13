@echo off
REM Ayadati Halan - FAST mode: large-v3 hybrid prompt, beam=1
REM Tested 2026-12-12: ~20% faster than beam=5, same transcript on real dialect speech.
REM Same model download as start_server_large.bat - no extra data.
cd /d "%~dp0"
python -c "import faster_whisper" 2>nul || pip install -r requirements.txt
python server.py --model large-v3 --beam 1
pause
