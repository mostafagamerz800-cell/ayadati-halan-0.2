@echo off
REM Ayadati Halan - local transcription server
REM First run: installs the library and downloads the model (once).
cd /d "%~dp0"
python -c "import faster_whisper" 2>nul || pip install -r requirements.txt
python server.py --model medium
pause
