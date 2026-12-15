# Centro de Mando — Octavio (v5)

Aplicación web operativa personal PWA (100% autocontenida, optimizada para iPhone y modo offline durante cortes eléctricos).

## Características principales

- **Diseño Carbono Mate + Azul Acero / Marino** (`#0A0C10`, `#11151E`, `#1D4ED8`, `#60A5FA`), responsivo para escritorio y iPhone PWA con **4 pestañas fijas**: *Hoy*, *Hábitos*, *Semana* y *Agente IA*.
- **Persistencia blindada de API Key (`gemini-3.5-flash-lite`):**
  - Triple respaldo local en `localStorage`, `IndexedDB` y cookie persistente de 1 año (`max-age=31536000`), sincronizados automáticamente al iniciar la app.
  - Soporte nativo para la variable secreta `GEMINI_API_KEY` en el Worker de Cloudflare (`src/worker.js` via `/api/config` y `/api/gemini`) para operar sin pedir clave en pantalla.
  - Indicador verde *"API Key guardada y blindada"* y botón **"Probar conexión"** en Configuración (`⚙`).
- **Pestaña 1 — Hoy:**
  - Tarjeta inteligente **"Foco Actual"** que detecta hora, horario escolar (lunes/jueves 4:00 p. m. por música; martes/miércoles/viernes 2:00 p. m.) y Modo Corte de Luz, con botones directos para iniciar cronómetro o marcar como hecho.
  - Métricas compactas con anillo SVG animado de progreso diario, racha y tiempo enfocado hoy + interruptor **Modo Corte de Luz**.
  - **Cronómetro Ascendente estilo iPhone (`00:00:00`)** basado en `Date.now()` (exacto aunque bloquees la pantalla), con botón verde **Iniciar** / rojo **Detener / Pausar**, **Guardar tiempo**, **Reiniciar** y **+ Tiempo manual**.
  - Hábitos agrupados por franja (**Mañana**, **Tarde**, **Noche**) sin categorías, diferenciados solo por esfuerzo (*Alto*, *Medio*, *Bajo*) y conexión (*Online / Offline*).
- **Pestaña 2 — Hábitos (Espacios individuales):**
  - Cuadrícula visual con iconos SVG propios para los 9 hábitos base (*Entrenar*, *Trabajar en Ecomflow*, *Videos*, *Inglés*, *Leer*, *Estudio*, *Dormir 8 horas*, *Estiramiento*, *Aprendizaje*) + creación/gestión libre.
  - Espacio interno por hábito con cronograma L–D, galería de imágenes en `IndexedDB` (escaneable con el Agente IA) y comparativa de tiempo real vs. meta.
- **Pestaña 3 — Semana (Agenda L–D, Balance e Historial):**
  - Checklist diario Lunes–Domingo, **Planificador Inverso Corte de Luz** (ordena pendientes offline *Alto → Medio → Bajo* según horas sin luz) y **Bitácora del día** (*Positivas*, *Malas*, *Mejorar*).
  - **Balance Semanal** con **Detector de fugas de tiempo** (real vs. objetivo semanal), envío directo al Agente IA y **Cerrar y reiniciar semana** con archivado permanente en **Historial**.
- **Pestaña 4 — Agente IA (Director de Operaciones Multimodal):**
  - Perfil operativo completo de Octavio integrado (y editable desde Configuración) conectado en tiempo real a hábitos, cronogramas, tiempos, bitácoras e imágenes guardadas.
  - **Micrófono** para notas de voz (Web Speech API `es-VE` + fallback `MediaRecorder` multimodal).
  - **Visión Multimodal y Escáner Automático:** extrae fechas y actividades de fotos (planes de evaluación, rutinas) con botón **"Agendar en mi semana"** directo al calendario.
- **Memoria persistente y respaldo JSON:** todos los datos en `localStorage` + `IndexedDB` con exportación e importación completa desde Configuración.

## Despliegue automático en Cloudflare Workers

Conectado directamente a GitHub mediante [`wrangler.jsonc`](./wrangler.jsonc) y [`src/worker.js`](./src/worker.js): cada `git push` a `main` actualiza automáticamente el Worker y los archivos estáticos de `public/`.

### Configurar `GEMINI_API_KEY` en Cloudflare (opcional, recomendado)
1. Abre tu Worker en el panel de Cloudflare → **Settings** → **Variables and Secrets**.
2. Agrega un **Secret** llamado `GEMINI_API_KEY` con tu clave de Google AI Studio.
3. La app detectará automáticamente `/api/config` y funcionará en todos tus dispositivos sin necesidad de ingresar la clave en pantalla.
