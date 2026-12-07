# SIGNATURE

Music workflow tools. Diez herramientas para preparar beats y lanzamientos desde tu equipo.

La interfaz usa San Francisco en Apple y también reconoce las familias locales SF Pro Text, SF Pro Display y SF Pro. En Windows usa Segoe UI cuando esas fuentes no están disponibles.

## 1. Arrancar en Windows

1. Instala [Node.js 24 LTS con npm](https://nodejs.org/) y extrae el ZIP en una carpeta local.
2. Instala una [compilación de FFmpeg](https://ffmpeg.org/download.html#build-windows) con ffprobe, libx264, AAC y libmp3lame. Añade los ejecutables a PATH o indica sus rutas en `.env.local`. FFmpeg se usa para renderizar video, crear la copia ligera de TAKENOTE, etiquetar audio, medir sonoridad y analizar audios largos en KEYSCAN.
3. Haz doble clic en `start-local.bat`. El primer arranque descarga dependencias fijadas en `package-lock.json`. Si el navegador no abre automáticamente, visita http://localhost:3000.
4. Mantén abierta la ventana de comandos. Para detener el servidor, pulsa **Ctrl+C** y confirma si Windows lo solicita.

## 2. Activar Gemini

1. Abre el icono de perfil en SIGNATURE, genera tu [clave en Google AI Studio](https://aistudio.google.com/apikey) y pégala en el perfil. Queda en memoria hasta recargar o cerrar la pestaña. En el arranque local también puedes definir `GEMINI_API_KEY` en `.env.local`. La versión alojada requiere la clave de cada usuario.
2. Puedes cambiar los modelos de texto, imagen y transcripción por separado. La disponibilidad y cuota dependen de tu cuenta. [Ejemplos del SDK oficial](https://github.com/googleapis/js-genai)
3. TAKENOTE pide consentimiento. Si el audio supera el límite de envío a Gemini, SIGNATURE prepara una copia mono ligera en tu equipo y envía esa copia. El arranque local usa MP3 con FFmpeg y la vista previa usa WAV PCM desde el navegador. Solicita eliminar el archivo remoto al terminar. La caducidad depende de Gemini si falla el borrado.
4. Si ya usabas `.env.local` con límites anteriores, actualiza solo esas variables con los valores del nuevo `.env.example` o quítalas para usar los valores por defecto. Conserva las claves en tu equipo.

## 3. Conectar el canal de YouTube

1. Habilita **YouTube Data API v3** en un proyecto de Google Cloud. Configura la pantalla de consentimiento y, si el proyecto está en pruebas, añade tu cuenta como usuario de prueba.
2. Crea un **cliente OAuth de tipo aplicación web**. Registra exactamente `http://localhost:3000/api/youtube/callback` como URI de redirección. Si cambias el puerto, registra la URL correspondiente y actualiza `YOUTUBE_REDIRECT_URI`.
3. Guarda `YOUTUBE_CLIENT_ID` y `YOUTUBE_CLIENT_SECRET` en `.env.local`. Reinicia, abre SIGNATURE con el mismo host y puerto, ve a **INDEX → Conectar YouTube** y completa el consentimiento de Google.
4. INDEX usa `youtube.readonly` y conserva la sesión en memoria hasta que caduque o cierres el servidor. La tabla muestra el canal, visibilidad, fechas y vistas. Para modificar un video, abre **Editar en Studio**. El catálogo local sigue disponible dentro de INDEX. [Guía de OAuth de Google](https://developers.google.com/identity/protocols/oauth2/web-server)

## 4. Usar los módulos

El reproductor inferior reproduce WAV y MP3 desde tu equipo. El audio que cargas en TAKENOTE, DROPKIT, STAMP, LEVEL o KEYSCAN queda listo en la barra. También puedes abrir un audio directamente desde la barra. La barra conserva la posición al cambiar de herramienta. Al entrar a TAKENOTE o reproducir audio o video en una vista dedicada, el reproductor inferior se pausa. El espectro usa las frecuencias reales del audio durante la reproducción.

1. **TAKENOTE**. Carga WAV o MP3, elige idioma y transcribe, o pega tu letra. El reproductor sigue las líneas y resalta palabras si tienen marcas. En el editor puedes corregir `[mm:ss.xx]` por línea y `<mm:ss.xx>` por palabra. Ajusta las marcas aproximadas de Gemini y exporta TXT, LRC normal o LRC por palabra.
2. **DROPKIT**. Selecciona audio y portada o importa una de SLEEVE. Revisa la ficha detectada en el nombre y, si quieres, aplica sugerencias de Gemini de forma individual. «Completar con mis datos» arma el borrador usando la ficha actual. Exporta H.264 en 720p o 1080p con AAC-LC a 48 kHz, 384 kb/s en estéreo o 192 kb/s en mono. YouTube puede volver a codificar la subida. [Ajustes recomendados de YouTube](https://support.google.com/youtube/answer/1722171)
3. **SLEEVE**. Selecciona un archivo para leer solo su nombre o importa la ficha de DROPKIT. Añade hasta tres referencias de artistas, género y clima visual. Puedes elegir dirección artística o proponer un retrato híbrido estilizado. Genera y edita el prompt. Puedes generar y descargar arte 1:1 o 16:9. Las referencias inspiran la imagen y el prompt evita copiar portadas o logotipos. Las portadas generadas quedan disponibles en DROPKIT y STAMP durante la sesión.
4. **STAMP**. Etiqueta una copia WAV o MP3 con datos manuales o de DROPKIT. Importa una portada de SLEEVE. MP3 admite portada e ID3v2.3; para WAV guarda los campos adicionales en el JSON lateral y la portada por separado.
5. **INDEX**. Conecta YouTube para consultar tu canal o abre la sección de catálogo local para registrar beats, editar borradores y exportar una copia de seguridad.
6. **DEALPACK**. Elige una plantilla MP3, WAV, con stems o exclusiva. Las plantillas aportan un formato y temas para rellenar. Tú aportas los términos. Selecciona precio, moneda y archivos. Gemini puede sugerir mejoras de escritura en la ficha para que tú las apliques; el precio, moneda y términos permanecen bajo tu control. Exporta PDF o ZIP.
7. **LEVEL**. Analiza un WAV para ver el gráfico de sonoridad y los picos. Ajusta el objetivo en LUFS y el techo en dBTP, compara a ganancia igualada y descarga WAV PCM de 24 bits. El perfil experimental Antian parte de un techo de −2 dBTP. Los valores son objetivos de trabajo. La plataforma de reproducción puede ajustar el nivel.

## 5. Límites y archivos grandes

1. Audio de hasta **180 MiB y 15 minutos** por archivo. Los procesos FFmpeg aceptan WAV PCM o MP3 mono/estéreo. Las portadas admiten **24 MiB y 36 megapíxeles**. TAKENOTE admite una copia para Gemini de hasta **12 MiB**.
2. DEALPACK permite hasta **30 adjuntos** y ofrece presupuestos de **150 MiB, 1 GiB o 2 GiB**. Para ZIP de más de 128 MiB usa **Chrome o Edge en localhost**. El servidor escribe archivos temporales en disco y guarda el ZIP por flujo. Deja espacio para los adjuntos temporales, el ZIP temporal y la copia final.
3. Para archivos personales usa localhost. Los procesos locales conservan los originales. Descarga los resultados antes de recargar. INDEX conserva el catálogo local en el navegador.
4. Si un proceso falla, revisa el límite indicado, el formato, la instalación de FFmpeg y el espacio disponible. El rendimiento depende de tu equipo.

## 6. Desarrollo

1. Ejecuta `npm ci` y `npm run dev`. Para archivos grandes en Linux/macOS usa `SIGNATURE_LOCAL_MEDIA=1 npm run dev -- --hostname localhost --port 3000`.
2. Ejecuta `npm run typecheck` y `npm run build`. Los adaptadores están en `lib/` y los manejadores en `app/api/`. Los endpoints de medios grandes y OAuth están habilitados solo para localhost.

### KEYSCAN

Carga un WAV o MP3 de al menos seis segundos y pulsa **Analizar audio**. Verás una estimación de BPM y tonalidad, el código Camelot y el perfil de notas cuando haya señal tonal suficiente. Puedes elegir tempo mitad o doble, copiar los valores y enviar el análisis a DROPKIT. La tonalidad puede variar en temas con modulaciones y el pulso puede ser ambiguo en mezclas sin percusión regular. En audios largos analiza tres fragmentos repartidos en el tiempo.

En el navegador admite hasta 48 MiB y diez minutos, sujeto también a tus límites de SIGNATURE. En el arranque local, FFmpeg procesa archivos más grandes dentro de los límites configurados. KEYSCAN realiza cálculo local y no requiere Gemini ni una cuenta.

#### Metrónomo inteligente y marcas WAV

Activa el metrónomo normal y después **Metrónomo inteligente**. La rejilla sigue los ataques del audio a partir del BPM elegido. Si hay poca evidencia, se mantiene el pulso fijo.

**Exportar WAV con marcas** escribe posiciones de compás en bloques RIFF `cue ` y sus nombres en `LIST/adtl`. Los WAV RIFF PCM y flotantes conservan los datos de audio, su formato y sus marcas anteriores. Para FLAC de hasta 24 bits se usa el tamaño PCM estándar mínimo que admite su profundidad original. Para MP3 y otros formatos compatibles el WAV guarda la salida del decodificador en 32 bits flotantes a la frecuencia original, sin volver a comprimirla. El WAV resultante puede pesar más que el archivo de entrada.

Las marcas son posiciones en el archivo. Su visualización depende del editor del DAW. También se pueden exportar como CSV con tiempos en segundos y BPM por compás.

**Exportar mapa MIDI** crea un SMF con eventos de tempo, compás y marcas. En el DAW, importa el MIDI con la opción de importar tempo o mapa de tempo si está disponible. El compás 1 del MIDI corresponde a la primera marca indicada en KEYSCAN. Alinea ese punto del audio con el compás 1 para conservar la relación con la rejilla.


### CHOPPER

En KEYSCAN, activa el metrónomo normal y el inteligente. Pulsa **Abrir en CHOPPER** cuando haya marcas de compás. Revisa una marca en la onda, mueve su posición si hace falta y escribe el BPM objetivo. **Preparar copia** ajusta los compases con solapamiento de muestras para mantener la altura. Escucha la misma marca en el original y en la copia antes de descargar el WAV. Se conserva la frecuencia de muestreo y el número de canales. Los WAV/FLAC enteros de hasta 24 bits mantienen su profundidad PCM.

CHOPPER procesa en el navegador, con un máximo de 160 MiB de PCM flotante de entrada o salida por pista. Un ajuste extremo requiere revisar el BPM y la posición de las marcas. El procesado de una mezcla puede afectar transitorios en ajustes grandes.

### HARMONY

En KEYSCAN, activa el metrónomo y el modo inteligente, y pulsa **Abrir en HARMONY**. Elige el compás inicial para analizar hasta ocho compases. **Detectar bajo** estima una línea monofónica, une las notas repetidas en duraciones sostenidas y conserva los silencios que detecta. La escucha y el MIDI usan la misma rejilla de 1/16 y el BPM de prueba elegido en KEYSCAN. El MIDI empieza en el primer compás seleccionado.

La detección se ejecuta en el navegador y funciona sin Gemini. Es más fiable con un bajo definido que en una mezcla con graves superpuestos. Los modos Acordes, Arreglos y Transcripción completa quedan pendientes.

### TAKENOTE en local

En Windows, usa Python 3.11 o 3.12 con el lanzador `py` y FFmpeg con `ffprobe`.
Ejecuta `install-takenote.bat` una vez. El instalador crea un entorno Python del proyecto,
descarga Small si hace falta y comprueba que se pueda cargar en CPU INT8.
Puedes volver a ejecutarlo si se interrumpe la instalación.

La descarga inicial del modelo multilingüe Small requiere conexión. Para GPU con CTranslate2 reciente se necesitan las bibliotecas CUDA 12 y cuDNN 9 accesibles en `PATH`. Una vez instalado, abre
`start-local.bat` y selecciona una pista vocal WAV o MP3 en TAKENOTE. La transcripción se
ejecuta en el equipo sin cuenta de Gemini. Cuando CTranslate2 no puede usar CUDA, el motor
usa CPU con INT8. Usa `TAKENOTE_WHISPER_MODEL` para indicar la carpeta de un modelo compatible
y `TAKENOTE_PYTHON` para indicar otro ejecutable Python con las dependencias instaladas.

#### Full Mix con Demucs

Full Mix aísla las voces antes de transcribir. Usa un entorno independiente de Whisper.
Desde PowerShell en la carpeta del proyecto:

```powershell
py -3.11 -m venv .venv-demucs
.\.venv-demucs\Scripts\python.exe -m pip install "demucs==4.0.1" "torch==2.5.1" "torchaudio==2.5.1"
New-Item -Force -ItemType Directory models/demucs
Invoke-WebRequest https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/955717e8-8726e21a.th -OutFile models/demucs/955717e8-8726e21a.th
```

TAKENOTE busca el checkpoint instalado y ejecuta la separación Express en CPU. El reproductor
muestra la mezcla original. Puedes indicar otro entorno con `TAKENOTE_DEMUCS_PYTHON` y otra
carpeta de pesos con `TAKENOTE_DEMUCS_MODELS`. La instalación y la separación real aún requieren
validación en Windows. Los pesos se descargan desde su origen y no vienen en el repositorio.
