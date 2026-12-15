# Centro de Mando — Octavio

Aplicación web operativa personal PWA (100% autocontenida, sin dependencias externas, lista para iPhone y modo offline durante cortes eléctricos).

## Características principales

- **Diseño Carbono Mate + Azul Acero / Marino** (`#0B0D11`, `#11141B`, `#1D4ED8`, `#60A5FA`), responsivo para escritorio y iPhone en modo PWA con barra inferior de 3 pestañas (*Mi Día*, *Semana*, *Agente IA*).
- **Memoria Persistente Total (`localStorage` + `IndexedDB`) + Respaldo JSON:** guarda hábitos, tareas, tiempos de enfoque, bitácoras de los 7 días e historial de semanas archivadas de forma permanente, con exportación/importación JSON desde Configuración (`⚙`).
- **Hábitos por Categoría, Esfuerzo y Contador:** categorías obligatorias (**Dinero**, **Mentalidad**, **Físico**), nivel de esfuerzo (**Alto**, **Medio**, **Bajo**), etiqueta `Online / Offline`, contador diario con barra de progreso por categoría y marcado táctil con vibración/animación.
- **Calendario Semanal (Lunes a Domingo) + Checklist y Temporizador:** programa bloques por día, márcalos como hechos o pendientes y registra el tiempo exacto invertido en cada actividad con el Temporizador de Enfoque.
- **Bitácora de Revisión Diaria (7 días):** tres campos con autoguardado por día (*Cosas positivas*, *Cosas que hice mal*, *Cosas que puedo mejorar*).
- **Balance Semanal Automático e Historial de Semanas:** resumen de lo que sí hiciste vs. lo que no hiciste, cumplimiento por categoría, desglose de tiempo por actividad, consolidado de bitácoras, botón para **enviar el balance directo al Agente IA** y botón **Cerrar y reiniciar semana** con archivado permanente.
- **Agente Director de Operaciones (IA):** conectado a **Google Gemini (`gemini-3.5-flash-lite` por defecto)** con visibilidad en vivo de tu panel diario y semanal.

## Despliegue automático en Cloudflare Workers

Conectado directamente a GitHub mediante [`wrangler.jsonc`](./wrangler.jsonc): cada `git push` a `main` actualiza automáticamente los archivos en `public/`.
