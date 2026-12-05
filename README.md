# SIGNATURE

Music workflow tools. Siete módulos de producción musical que se ejecutan desde tu navegador.

## 1. Arrancar en Windows

1. Instala [Node.js 24 LTS con npm](https://nodejs.org/) y extrae el ZIP en una carpeta local.
2. Para renderizar MP4, etiquetar audio o medir sonoridad, instala una [compilación de FFmpeg para Windows](https://ffmpeg.org/download.html#build-windows) con H.264 (libx264), AAC y ffprobe. Añade sus ejecutables a PATH o configura sus rutas en `.env.local`. Los módulos manuales funcionan sin FFmpeg.
3. Haz doble clic en `start-local.bat`. El primer arranque necesita Internet para instalar dependencias desde `package-lock.json`. El lanzador comprueba los requisitos y abre [http://localhost:3000](http://localhost:3000) cuando responde. Puedes abrir la URL manualmente si tu equipo bloquea la apertura automática.
4. Mantén abierta la ventana de comandos. Para detener el servidor, pulsa **Ctrl+C** y confirma si Windows lo solicita.

## 2. Configurar Gemini (opcional)

1. Copia `.env.example` como `.env.local` desde la raíz del proyecto.
2. Crea una [clave de Gemini API](https://aistudio.google.com/apikey), ponla en `GEMINI_API_KEY` y reinicia el servidor. La clave se lee solo en el servidor. La disponibilidad y cuota dependen de tu cuenta y del modelo.
3. Puedes cambiar por separado `GEMINI_TEXT_MODEL`, `GEMINI_IMAGE_MODEL` y `GEMINI_TRANSCRIPTION_MODEL`. Los modelos por defecto proceden de los [ejemplos del SDK oficial](https://github.com/googleapis/js-genai) y del [ejemplo oficial de audio](https://github.com/google-gemini/cookbook/blob/main/quickstarts/Audio.ipynb).
4. TAKENOTE te pide autorización antes de enviar el audio a Gemini Files API. SIGNATURE valida el formato y la duración antes de enviarlo y solicita eliminar el archivo al terminar. Gemini gestiona la caducidad si el borrado falla. El modo manual mantiene el audio en tu equipo.

## 3. Usar los módulos

1. **TAKENOTE**. Escucha WAV/MP3, transcribe con Gemini o pega la letra y ajusta las marcas `[mm:ss.xx]`. Descarga TXT y LRC. Revisa los tiempos y las observaciones que devuelva el proveedor.
2. **DROPKIT**. Elige audio y portada, corrige los datos extraídos del nombre y prepara metadatos localmente o con Gemini. Puedes copiar cada campo o el conjunto. Renderiza un MP4 H.264/AAC de 720p. Sube el archivo en YouTube Studio.
3. **SLEEVE**. Escribe el nombre o importa el título de DROPKIT. Edita el prompt, elige 1:1 o 16:9 y descarga la portada PNG/JPG que devuelva Gemini.
4. **STAMP**. Descarga una copia etiquetada. Para MP3 usa ID3v2.3. Para WAV PCM escribe las etiquetas compatibles y ofrece JSON lateral y una copia aparte de la portada. El original se lee sin sobrescribirlo.
5. **INDEX**. Busca, filtra y edita tu catálogo en el almacenamiento de este navegador. Usa exportación e importación JSON como copia de seguridad. Las importaciones agregan registros nuevos y conservan los existentes. El estado de publicación se registra manualmente.
6. **DEALPACK**. Ingresa tus términos, los datos de la licencia y los archivos. Descarga un PDF sin firma o un ZIP con el documento y los archivos originales. Usa texto latino sin emojis para el PDF.
7. **LEVEL**. Mide WAV PCM con FFmpeg EBU R128. Aplica una ganancia fija limitada por el techo dBTP, escucha ambas versiones con la opción de igualar ganancia y exporta PCM de 24 bits. El indicador de escala completa avisa de posible clipping. La lectura de corto plazo usa la última ventana de tres segundos. El indicador queda vacío cuando esa ventana es silenciosa o el archivo es demasiado corto. El perfil experimental Antian interpreta «−2» como techo de **−2 dBTP**, con objetivo editable de −14 LUFS. Son valores de trabajo, y el volumen de reproducción varía según la plataforma y el contexto.

## 4. Límites y archivos

1. Audio WAV PCM/MP3 de hasta 32 MiB y 300 segundos, mono o estéreo en FFmpeg. Transcripción de hasta 12 MiB. Portadas JPG/PNG de hasta 8 MiB y 16 megapíxeles en FFmpeg. Los límites son configurables a la baja en `.env.local`.
2. DEALPACK admite hasta 30 adjuntos con un total de 64 MiB. INDEX importa JSON de hasta 1 MiB. Estos topes acotan el uso de memoria. El rendimiento depende del equipo y del formato.
3. Con archivos personales, usa localhost. FFmpeg trabaja en temporales de tu equipo y los limpia al finalizar. Las descargas son locales y los originales se conservan. Gemini recibe únicamente el texto solicitado y, con tu autorización, el audio de TAKENOTE.
4. Las entradas y resultados de cada módulo se conservan al navegar entre herramientas durante la sesión. INDEX persiste entre recargas. Descarga tus resultados antes de cerrar o recargar la página.
5. OAuth de YouTube y la edición de publicaciones remotas quedan fuera de esta versión. Los módulos locales siguen disponibles.

## 5. Desarrollo

1. Ejecuta `npm ci` y `npm run dev`. Para los procesos FFmpeg en Linux o macOS, usa `SIGNATURE_LOCAL_MEDIA=1 npm run dev -- --hostname 127.0.0.1`. El servidor local acepta únicamente solicitudes con host localhost o 127.0.0.1 para FFmpeg.
2. Ejecuta `npm run typecheck` y `npm run build` para verificar el proyecto.
3. Los adaptadores de IA y FFmpeg están en `lib/`. Los manejadores HTTP están en `app/api/`. El procesamiento de archivos grandes necesita el servidor local. Un eventual despliegue requiere sustituir este transporte para trabajos remotos y configurar autenticación y límites de acceso para IA.
