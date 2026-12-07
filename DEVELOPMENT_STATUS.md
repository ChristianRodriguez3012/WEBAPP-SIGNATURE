# Estado de desarrollo de SIGNATURE

## Entrega para continuar en Windows · 7 de diciembre de 2026

- Desarrollo de funcionalidades detenido para continuar en local. Rama `signature-v1-local`. El último cambio funcional es `51d0441`, con la barra de iconos compacta de TAKENOTE. La demo temporal de Cloud y sus archivos de ejemplo quedaron fuera del historial de entrega.
- Verificación en Cloud con Node.js 24.22.3 y npm 11.19.1: build de producción y 26 pruebas aprobadas. Node.js 26.14.0 satisface los requisitos declarados de Next.js y las dependencias con mínimo Node 22. La ejecución con Node 26 y npm 11.21.3 en Windows queda por verificar.
- Se descargaron todos los paquetes binarios necesarios para Faster-Whisper 1.2.1 en Windows x64 con Python 3.11. El instalador local admite Python 3.11 y 3.12. Quedan por verificar el BAT, los pesos, FFmpeg/FFprobe, Demucs y el uso de CUDA en la RTX 2060.
- Se revisaron archivos versionados y blobs históricos con patrones para credenciales y nombres de archivos sensibles. Los modelos y entornos Python permanecen ignorados por Git.

## TAKENOTE — especificación maestra del 6 de diciembre de 2026

- Bloque 0 completado. Se recuperó el historial desde `838b558` y las 21 pruebas base pasaron.
- Bloque 1 integrado. `app/api/takenote` recibe WAV o MP3 en localhost, valida con FFprobe y limpia el archivo temporal. El contrato del motor está en `lib/takenote` y el adaptador de Faster-Whisper en `scripts/takenote-transcribe.py`. Usa pesos instalados localmente, devuelve inicio, fin y confianza por palabra, y recurre a CPU INT8 si CUDA falla. El editor actual puede reproducir las marcas por palabra.
- Validado: build de producción, TypeScript, arranque del adaptador Python con Faster-Whisper 1.2.1, rechazo HTTP de origen externo y WAV dañado, y mensaje por modelo ausente. La descarga de Small desde Hugging Face devuelve HTTP 403 en Cloud. Quedan pendientes la inferencia real, la prueba en Windows con CUDA y la precisión con voz cantada, rap y cambios de idioma. La instalación local está documentada en README.
- Bloque 9 adelantado. TAKENOTE ofrece TXT, LRC, Enhanced LRC, TTML genérico, SRT, WebVTT y ZIP con selección de formatos. El serializador admite exportación por capa y exclusión de ad-libs. Queda conectar esas opciones a la interfaz Multitrack y validar el perfil oficial de Apple Music. Pasaron tres pruebas nuevas de tiempos, UTF-8, superposiciones, XML escapado y ZIP, además del build.
- Instalador Windows en `install-takenote.bat` (commit `4b2456a`). Crea el entorno Python, instala Faster-Whisper, descarga Small solo si falta o no carga y comprueba el modelo en CPU INT8. Sintaxis Python verificada en Linux. Queda ejecutar el BAT y transcribir audio en Windows.
- Bloque 4 adelantado. La comparación local alinea barras reordenadas y referencias parciales sin cambiar las palabras reconocidas. Gemini puede revisar las discrepancias de texto de forma opcional. La ruta de Gemini rechaza audio y la sugerencia no se aplica automáticamente. Pasaron 26 pruebas y el build. Queda verificar la API real, ampliar controles de revisión y vincular las diferencias a la confianza por palabra.
- Bloque 5 adelantado. TAKENOTE guarda localmente el borrador activo con letra, marcas, transcripción, referencia y vínculo al archivo original. El usuario puede volver a seleccionar el archivo original para escuchar y recibe confirmación antes de reemplazar un borrador con otro audio. Build y prueba del formato de recuperación aprobados. Se añadieron versiones persistentes de texto y marcas LRC, copia de la transcripción inicial y deshacer/rehacer durante la sesión. Se comprobó el historial con ediciones agrupadas, cambios de marcas y restauración reversible. Quedan el estado compartido entre las tres vistas, el historial de capas y tiempos detallados, el guardado con audio y la validación en navegador.
- Bloque 8 adelantado. Timeline con picos reales, regla, zoom, búsqueda sobre la onda, bucle de línea y ajustes reversibles de inicio de líneas y palabras en LRC. Chromium verificó con WAV real la onda, el bucle, el ajuste, deshacer/rehacer y la restauración después de recargar. El Timeline muestra cada pista importada con su propia onda y un único reloj. Chromium móvil verificó que las ondas de 8 y 12 segundos conserven sus duraciones, el cursor, el zoom y el cambio a Mezcla original. Se añadieron bloques de letra sobre su pista y tiempo. Chromium móvil confirmó el posicionamiento, el salto al pulsar, la edición y deshacer sin perder la letra anterior. El final de una palabra puede ajustarse a pasos de 10 ms sin alterar su inicio. Chromium verificó sus límites, TTML, recuperación del borrador y deshacer. Las correcciones se identifican con el índice de línea y palabra, el inicio y el texto; cambiar esas referencias puede invalidar una corrección. Los bloques se pueden arrastrar horizontalmente con la escala del zoom; Chromium verificó el movimiento y deshacer. Al mover un bloque se desplaza también su final corregido. Chromium verificó que se conserve la duración. Los cuatro filtros de confianza se comparten con el Editor. Chromium móvil verificó que al apagar cada color sus bloques permanezcan visibles y seleccionables, con un borrador de prueba. Quedan comprobación con varias voces transcritas y diseño definitivo.
- Bloque 7 adelantado. Live Lyrics sigue el reloj del audio para el progreso por palabra, permite saltar a una palabra y lee título, artista y portada incrustada. El fondo usa la portada real y el control de dudas está apagado por defecto. Chromium verificó búsqueda y pausa con WAV, y portada/fondo con un MP3 etiquetado a 390 px. Las capas simultáneas se resaltan con intervalos independientes y el desplazamiento prioriza la voz principal. Chromium móvil confirmó dos capas superpuestas y el apagado separado de cada una usando un borrador de prueba con WAV. Live Lyrics distribuye portada y transporte a la izquierda y la letra a la derecha en escritorio. En móvil los apila. Los ajustes de archivo se pliegan durante la escucha. El ojo ilumina solo confianza baja y muy baja; sin portada el fondo es grafito. Chromium verificó composición a 390 y 1400 px, reproducción, pausa, búsqueda, saltos y apertura del panel. Los acentos de pestañas, controles de reproducción y Timeline toman el tono de la portada local. Las portadas monocromáticas o sin color dominante usan blanco perla. Se verificaron los casos rojo, azul, gris y transparente. Queda la validación de confianza con una transcripción real.
- Bloque 3 adelantado. Se importan hasta cinco pistas; la reproducción usa como reloj el archivo más largo. El servidor valida cada archivo, omite el instrumental para reconocimiento y envía las voces en una sola invocación de Faster-Whisper. Chromium comprobó instrumental de 12 s y voz de 8 s, búsqueda y pausa sincronizadas. La API aceptó cinco WAV válidos hasta la comprobación del modelo. Quedan inferencia real, edición por capa, identidades estables tras editar marcas y reconstrucción de stems al recuperar el proyecto.
- Bloque 2 adelantado. Full Mix solicita un único WAV o MP3, valida el audio y ejecuta el proveedor local HTDemucs Express antes de enviar el stem vocal a Faster-Whisper. El reproductor identificado conserva la mezcla original. Se verificaron el build, los argumentos y nombres de salida contra el código publicado de Demucs, y los errores HTTP por archivos adicionales y dependencia ausente. La descarga oficial del checkpoint devuelve HTTP 403 en Cloud. Quedan la separación real, la reproducción de los dos stems resultantes y la validación de instalación y licencias.
- Bloque 6 adelantado. El Editor muestra cuatro filtros independientes de confianza. Desactivar un color quita su sombreado y conserva la palabra; Live Lyrics oculta la confianza por defecto y el ojo muestra solo dudas. Chromium verificó los cuatro filtros con un borrador de prueba y el build pasó. Se añadió edición directa de texto en las palabras y líneas seleccionables. Chromium móvil confirmó sincronización con Live Lyrics y Timeline, conservación de inicio y final corregido y deshacer. La edición directa permite insertar después de la selección o eliminarla. En letras sincronizadas, la nueva marca se sitúa en el punto medio del intervalo; si no hay espacio, la interfaz pide ajustar las marcas. Chromium móvil verificó inserción, eliminación, reflejo en Live Lyrics, conservación de marcas vecinas y sus finales corregidos, y deshacer. El Editor permite filtrar voces y ad-libs y guarda su asignación por fila para las ediciones directas y los ajustes del Timeline. Chromium móvil comprobó dos capas simultáneas en un borrador de prueba, corrección aislada y persistencia después de recargar. Una reestructuración manual del número de filas LRC puede requerir volver a resolver las asignaciones. Quedan diseño definitivo y calibración con canto real.
- Acabado visual de Editor y Timeline. El panel lateral reúne portada ampliable, reproducción, controles de capa y confianza y recuentos de líneas y marcas. El Editor prioriza la edición directa; el texto bruto y las marcas LRC quedan plegables. Las etiquetas de pista quedan alineadas con las ondas. Chromium a 390 y 1400 px verificó miniatura, acceso a LRC, colocación de paneles y corrección temporal de un MP3. Se corrigió un ajuste individual que movía toda la línea y podía bloquearse por el final del MP3.
- Progreso validado del PDF: 1 de 11 bloques (9 %). Los bloques 1 a 9 están en curso y no cuentan como cerrados.
- La interfaz incluye Full Mix, Multitrack, comparación local, Gemini textual opcional, borradores, Editor, Live Lyrics, Timeline y exportación. Los detalles pendientes de cada bloque se registran arriba.
- Próximo paso: instalar el modelo Small siguiendo el README, ejecutar una transcripción real con una voz autorizada en español y otra en inglés, y verificar tiempos y confianza. Después probar Full Mix con Demucs y la inferencia Multitrack en el equipo de Windows.

## Funcionalidades implementadas

| Área | Implementación |
| --- | --- |
| KEYSCAN | Estima BPM, tonalidad mayor/menor y Camelot a partir de WAV o MP3. Permite elegir mitad o doble, copiar valores y aplicar audio y resultados en DROPKIT con confirmación. |
| Reproductor | Reproduce audio local, ofrece búsqueda por tiempo y muestra un espectro medido. Cede la reproducción a las vistas dedicadas y conserva la posición al cambiar de módulo. |
| TAKENOTE | Reproduce letras sincronizadas por línea y palabra si hay marcas. Permite elegir idioma, editar, copiar, ver observaciones y exportar TXT o LRC. La transcripción de pista vocal usa Faster-Whisper en el arranque local y requiere instalar el modelo. |
| DROPKIT | Completa datos a partir del nombre o de KEYSCAN, usa portadas de SLEEVE, prepara metadatos de YouTube y renderiza MP4 local con FFmpeg. Gemini puede sugerir correcciones y metadatos. |
| SLEEVE | Lee el nombre sin cargar el audio, permite hasta tres artistas y elige el formato de la portada. Gemini genera el prompt y la imagen. Comparte la portada con DROPKIT y STAMP durante la sesión. |
| STAMP | Crea una copia etiquetada, importa datos de DROPKIT y portadas de SLEEVE. MP3 admite portada incrustada y WAV tiene exportación complementaria en JSON. |
| INDEX | Catálogo persistente con copia de seguridad, importación y edición. El conector OAuth consulta el canal y permite abrir cada video en YouTube Studio. |
| DEALPACK | Plantillas de licencia, precio y moneda editables, PDF y ZIP con varios adjuntos. Gemini ofrece sugerencias de redacción. |
| LEVEL | Mide LUFS y picos con FFmpeg, dibuja el histórico de sonoridad y exporta WAV ajustado. |

## Validación

- HARMONY Bajo recibe hasta ocho compases desde KEYSCAN, detecta una línea monofónica y exporta MIDI a 1/16. Pasaron 21 pruebas y se verificaron la transferencia, la escucha y la descarga en Chromium móvil.

- TAKENOTE prepara WAV compactos en el navegador antes de enviarlos a Gemini cuando hace falta. Chromium verificó un WAV estéreo de 4:54 convertido a PCM mono de 16 kHz y la respuesta de un proveedor simulado, sin usar el endpoint de FFmpeg.

- El perfil acepta claves de Google AI Studio con prefijo separado por punto. Se probó con claves ficticias tanto en el perfil como en TAKENOTE.

- El perfil de Gemini usa una clave por pestaña, descartada al recargar. Chromium probó dos cuentas sintéticas simultáneas en TAKENOTE y la ausencia de una clave compartida al recargar. La vista previa administrada bloquea la API de Google, así que la conexión real queda por validar en un entorno con ese acceso.

- CHOPPER recibe la rejilla inteligente de KEYSCAN, revisa marcas y exporta un WAV al BPM elegido. Chromium verificó la transferencia, la edición, la escucha A/B y los límites de compás en un WAV a 128 BPM. Una prueba sintética mide que el estiramiento conserva la altura de 440 Hz.

- El modo inteligente exporta un MIDI con cambios de tempo por tiempo, compás y marcas. Una prueba lee los eventos binarios y Chromium verifica la descarga junto con el WAV. Queda probar la importación de tempo en FL Studio.

- El modo inteligente muestra BPM del último compás y la media acumulada en la posición del audio. Su botón de icono tiene una etiqueta accesible y texto emergente. Se verificaron el monitor y la exportación WAV en Chromium.

- El metrónomo inteligente sigue ataques y vuelve a ajustar la fase tras un salto. Las marcas se exportan en WAV RIFF con cue y LIST/adtl o en CSV. Chromium comprobó WAV, MP3 y FLAC. FFmpeg confirmó PCM idéntico en los WAV y FLAC de prueba. Queda verificar cómo muestra las marcas cada DAW.

- Tempo sugerido refleja el valor ajustado al instante y permite recuperar la sugerencia original sin mover la marca del mismo tempo. Verificado en Chromium.

- El ajuste fino de escucha conserva hasta tres decimales, suma o resta 0,1 BPM y redondea al medio BPM más cercano. Chromium verificó que actualiza la rejilla al instante y que el metrónomo usa el BPM ajustado.

- KEYSCAN admite hasta diez minutos en navegador, con límite de 48 MiB. Chromium verificó análisis y forma de onda con un MP3 estéreo de 9:50.

- KEYSCAN separa archivo, escucha y resultado en escritorio y los ordena en una columna en móvil. Chromium verificó el indicador de paso, la onda real de un MP3, los acentos sincronizados, la búsqueda por tiempo, los faders y el envío a DROPKIT.

- KEYSCAN reúne carga, resultados y escucha en un solo panel. Chromium a 390 px verificó el panel único, los informes plegados, el metrónomo con MP3, los faders y la transferencia a DROPKIT.

- El metrónomo propone los pulsos detectados y relaciones métricas, respeta el silencio inicial y tiene ganancias independientes para beat y clic. La suite de 14 pruebas incluye una regresión con 370 ms de silencio delante del mismo beat.

- KEYSCAN permite probar un BPM y escuchar un metrónomo anclado al tiempo del audio. Incluye acento de compás, posición estimada cuando hay señal de ataques, ajustes manuales y transferencia a DROPKIT.

- KEYSCAN ofrece reinterpretaciones manuales 3:2 del tempo detectado con procedencia visible en los resultados y en DROPKIT. Estas opciones se calculan a partir del BPM y quedan fuera de la puntuación automática.

- El BPM usa cuatro señales ponderadas: ataques 58 %, graves y medios 17 %, acentos de cuatro tiempos 10 % y acuerdo de fragmentos 15 %. El informe muestra los puntos por señal. La prueba sintética 92/138 BPM verifica que ambas rejillas aparezcan y que los acentos favorezcan 138. Queda calibrar los pesos con música real.

- Si los perfiles tonales discrepan, KEYSCAN marca el veredicto como orientativo y permite escoger los candidatos de cada método. Una regresión sintética comprueba que Fa♯ mayor se conserve como alternativa frente a La♭ menor. El MP3 de Fashion Mood sigue sin estar disponible para una comprobación local.

- El informe tonal muestra los perfiles Krumhansl–Kessler y Temperley, la comparación por fragmentos y la nota grave dominante. Separa el candidato más repetido del veredicto ponderado. La suite de 11 pruebas cubre el desglose y el veredicto sobre una progresión sintética de fa sostenido mayor.

- KEYSCAN compara el pulso y la tonalidad entre fragmentos. La suite de diez pruebas incluye cambios de tempo, pulsos concurrentes 3:2 y discrepancia tonal entre dos secciones. La precisión sobre Fashion Mood y un corpus anotado de música real sigue por medir.

- KEYSCAN extrae BPM y tonalidad explícitos al cargar el archivo y avisa si el audio difiere. Un patrón sintético con pulsos de 72 y 108 BPM comprobó la alternativa rítmica 3:2. Chromium verificó extracción inmediata, comparación y transferencia a DROPKIT.

- KEYSCAN distingue el análisis de audio del nombre del archivo y permite corregir BPM o tonalidad antes de copiar o transferir a DROPKIT. Se validó la discrepancia, la corrección parcial y la procedencia con un archivo sintético en Chromium. El MP3 de la captura original no estaba disponible para reproducir la estimación.

- En la revisión visual, Chromium comprobó el halo del icono activo, los fondos neutros y las ocho herramientas a 390 px. También se probaron edición de letra, borrador de YouTube, preparación de prompt, etiquetado MP3, edición del catálogo, exportación PDF, LEVEL y KEYSCAN.

- En esta sesión se ejecutaron `node --test scripts/music-analysis.test.mjs`, `npm run typecheck` y `npm run build`. Los cinco casos del analizador cubren menor/mayor, pulso a mitad, atenuación, percusión, tono sostenido, silencio y duración mínima.
- Chromium comprobó análisis WAV en el Worker sin solicitudes POST, Camelot, cambio de tempo, portapapeles, transferencia a DROPKIT y ancho móvil. La regresión del reproductor comprobó WAV/MP3, espectro, búsqueda y pausa mutua con TAKENOTE, LEVEL y MP4.
- La ruta local con FFmpeg devolvió do mayor y aproximadamente 96 BPM para WAV estéreo en contrafase y para MP3 de 245 s en mono y estéreo. Los MP3 analizaron tres fragmentos, 108 s en total.
- Las pruebas anteriores generaron MP4, WAV procesado, MP3 etiquetado, PDF, ZIP y LRC, y ejercitaron el catálogo. Las pruebas anteriores de respuestas de Gemini y OAuth usaron proveedores de prueba. La validación con cuentas reales sigue pendiente.

## Decisiones técnicas y límites conocidos

- El espacio de trabajo usa grises neutros y reserva el color para las herramientas y acciones. Los controles secundarios se despliegan con `details` nativo y las transiciones respetan la preferencia de movimiento reducido.

- KEYSCAN usa el mismo analizador DSP en el navegador y en la ruta local de medios. Decodifica a 11 025 Hz, analiza en un Worker en el navegador y delega a FFmpeg en localhost para superar 48 MiB o cuatro minutos. Para temas largos toma tres fragmentos de 36 segundos. No requiere Gemini.
- El BPM y la tonalidad son estimaciones. Un patrón con acentos alternados puede admitir mitad o doble, y una modulación puede cambiar la tonalidad dentro de un mismo archivo. Falta una evaluación contra una colección anotada de música real.
- El catálogo INDEX persiste en el navegador. Los borradores de trabajo, los resultados de análisis y las portadas compartidas conservan su estado durante la sesión. Tras recargar, hay que volver a cargar los archivos de audio.
- Gemini requiere credenciales, modelos habilitados y cuota. Las marcas por palabra de TAKENOTE pueden necesitar ajuste manual. La sesión OAuth de INDEX es de lectura y reside en memoria. La edición del canal se realiza desde YouTube Studio.
- El lanzador de Windows todavía necesita una ejecución en Windows. Los archivos grandes siguen los límites de README y el ZIP grande de DEALPACK requiere Chrome o Edge en localhost.

## Siguiente tarea

Guardar y recuperar automáticamente el borrador textual de DROPKIT, incluidos los BPM y la tonalidad aplicados desde KEYSCAN. Mantener el audio y los binarios fuera del almacenamiento del borrador. Validar una recarga, restauración de campos y el cambio explícito a otro beat sin mezclar fichas. Después queda la validación de Gemini, OAuth y el lanzador con el entorno real correspondiente.

## Próximo bloque de HARMONY

Añadir el modo **Acordes** con un catálogo de fórmulas comunes, acordes sostenidos en rejilla de 1/16 y bajo opcional como pista separada. Probar primero con tríadas, inversiones y progresiones sintéticas. Las mezclas completas requieren evaluación con un corpus real.
