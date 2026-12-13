@echo off
REM Ayadati Halan - local transcription server, BEST Arabic accuracy (large-v3)
REM First run downloads the model once (~3 GB), then works offline.
cd /d "%~dp0"
python -c "import faster_whisper" 2>nul || pip install -r requirements.txt
python server.py --model large-v3
pause
