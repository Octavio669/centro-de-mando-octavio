# Centro de Mando — Octavio (v6)

Aplicación web operativa personal estilo Notion (PWA autocontenida y optimizada para iPhone).

## Características principales

- **Diseño limpio estilo Notion (Carbono Mate + Azul Acero):** 4 pestañas fijas en móvil (*Hoy*, *Hábitos*, *Semana*, *Agente IA*) y vista de escritorio en dos columnas.
- **Pestaña 1 — Hoy:**
  1. Resumen superior compacto en una sola fila: **Racha**, **Avance hoy** y **Tiempo hoy**.
  2. Lista única y unificada de hábitos del día con check rápido, icono, esfuerzo (*Alto*, *Medio*, *Bajo*), tiempo acumulado y botón rápido de cronómetro.
  3. **Cronómetro ascendente estilo iPhone (`00:00:00`)** con selector de hábito, *Iniciar / Detener*, *Guardar tiempo*, *Reiniciar* e ingreso manual rápido.
- **Pestaña 2 — Hábitos:** cuadrícula visual de tarjetas limpias donde cada hábito abre su espacio dedicado con notas, cronograma semanal L–D, galería de imágenes en `IndexedDB` y comparativa de tiempo real vs. meta.
- **Pestaña 3 — Semana:** vista **Agenda** (Lunes a Domingo con checklist diario y Bitácora: *Positivo*, *Malo*, *Por mejorar*), **Balance** (cumplimiento, tiempo real por hábito, análisis con IA y *Cerrar y reiniciar semana*) e **Historial** permanente.
- **Pestaña 4 — Agente IA (`gemini-3.5-flash-lite`):**
  - **Asistente general completo** estilo Gemini para cualquier tema, conectado en vivo a toda la memoria e imágenes de la app.
  - **Control real de la app (Function Calling):** ejecuta automáticamente `editar_cronograma_habito`, `agregar_tarea_calendario`, `marcar_completado`, `registrar_tiempo`, `agregar_nota_bitacora` y `crear_nuevo_habito`, mostrando tarjetas visuales de confirmación en el chat y guardando los cambios al instante.
  - **Modo «Hablar en vivo»:** conversación bidireccional continua por voz en español (`SpeechRecognition` + `speechSynthesis`) con indicadores de estado (*Escuchando...*, *Procesando acción...*, *Hablando...*) y ejecución de acciones reales por voz.
- **Persistencia blindada:** respaldo triple de la API Key (`localStorage`, `IndexedDB` y cookie de 1 año), soporte nativo para el secreto `GEMINI_API_KEY` en Cloudflare Workers (`src/worker.js`) y exportación/importación JSON total.

## Despliegue automático en Cloudflare Workers

Conectado a GitHub mediante [`wrangler.jsonc`](./wrangler.jsonc) y [`src/worker.js`](./src/worker.js). Opcionalmente configura el secreto `GEMINI_API_KEY` en **Settings → Variables and Secrets** de tu Worker.
