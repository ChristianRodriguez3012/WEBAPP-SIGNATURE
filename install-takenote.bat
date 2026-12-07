@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv-takenote\Scripts\python.exe" (
    py -3.11 --version >nul 2>&1
    if errorlevel 1 (
        py -3.12 -m venv ".venv-takenote"
    ) else (
        py -3.11 -m venv ".venv-takenote"
    )
    if errorlevel 1 (
        echo Instala Python 3.11 o 3.12 de python.org con el lanzador py y reintenta.
        goto :failed
    )
)
where ffprobe.exe >nul 2>&1
if errorlevel 1 echo FFprobe no aparece en PATH. Instalalo con FFmpeg o configura FFPROBE_PATH en .env.local.
".venv-takenote\Scripts\python.exe" -m pip install -r scripts\takenote-requirements.txt
if errorlevel 1 goto :failed
".venv-takenote\Scripts\python.exe" scripts\takenote-install.py
if errorlevel 1 goto :failed
echo TAKENOTE preparado. Abre start-local.bat.
pause
exit /b 0

:failed
echo La instalacion quedo pendiente. Revisa el error de arriba y vuelve a abrir este archivo.
pause
exit /b 1
