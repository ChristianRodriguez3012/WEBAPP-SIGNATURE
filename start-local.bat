@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 goto :node_missing
node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 20 || (major === 20 && minor >= 9) ? 0 : 1)"
if errorlevel 1 goto :node_missing
where npm.cmd >nul 2>&1
if errorlevel 1 goto :node_missing

node scripts\deps-local.cjs
if errorlevel 1 (
    echo Instalando dependencias desde package-lock.json...
    call npm ci
    if errorlevel 1 goto :install_failed
    node scripts\deps-local.cjs --record
    if errorlevel 1 goto :install_failed
)

where ffmpeg >nul 2>&1
if errorlevel 1 echo FFmpeg no aparece en PATH. Si ya configuraste FFMPEG_PATH en .env.local, puedes continuar.
where ffprobe >nul 2>&1
if errorlevel 1 echo ffprobe no aparece en PATH. Puedes indicar FFPROBE_PATH en .env.local.
set SIGNATURE_LOCAL_MEDIA=1
set PORT=3000

node -e "const s=require('node:net').createServer(); s.once('error',()=>process.exit(1)); s.listen(3000,'localhost',()=>s.close());"
if errorlevel 1 goto :port_busy
echo SIGNATURE: http://localhost:3000
echo Si el navegador no se abre, copia la URL. Pulsa Ctrl+C para detenerlo.
start "" /b powershell.exe -NoProfile -Command "for ($i=0; $i -lt 45; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:3000/' -TimeoutSec 2; if ($r.StatusCode -eq 200 -and $r.Content -match 'Music workflow tools') { Start-Process 'http://localhost:3000'; break } } catch {} ; Start-Sleep -Seconds 1 }"
call npm run dev -- --hostname localhost --port 3000
if errorlevel 1 goto :server_failed
exit /b 0

:node_missing
echo Instala Node.js 24 LTS con npm desde https://nodejs.org/ y vuelve a abrir este archivo.
goto :failed

:install_failed
echo Fallo npm ci. Revisa la conexion a Internet y el error de npm que aparece arriba.
goto :failed

:port_busy
echo El puerto 3000 ya esta en uso. Cierra el servidor que lo ocupa y vuelve a ejecutar este archivo.
goto :failed

:server_failed
echo El servidor se detuvo con un error. Revisa el mensaje de Next.js que aparece arriba.

:failed
pause
exit /b 1
