# Centro de Mando — Octavio

Aplicación web operativa personal PWA (100% autocontenida, optimizada para iPhone y modo offline durante cortes eléctricos).

## Características principales

- **Diseño Carbono Mate + Azul Acero / Marino** (`#0B0D11`, `#11141B`, `#1D4ED8`, `#60A5FA`), responsivo para escritorio y iPhone PWA con barra inferior (*Mi Día*, *Semana*, *Agente IA*).
- **Hábitos Unificados por Esfuerzo (sin categorías):** todos los hábitos en una sola lista diferenciados únicamente por **Nivel de Esfuerzo** (*Alto*, *Medio*, *Bajo*) y **Online / Offline** para el **Modo Corte de Luz**.
- **Espacio Interno por Hábito (Lunes a Domingo):** toca cualquier hábito para abrir su panel dedicado con notas base, cronograma propio día por día (rutinas de entrenamiento, libro/capítulos, guiones de videos, temas de estudio), tiempo diario/semanal y galería de imágenes.
- **Visión de Imágenes conectada a `gemini-3.5-flash-lite`:** sube fotos desde galería o cámara en iPhone (planes de evaluación, tablas, apuntes) dentro de cada hábito o directo en el chat; se comprimen y guardan en `IndexedDB` y se envían como contexto multimodal (`inlineData` base64) al Agente IA.
- **Cronómetro Ascendente estilo iPhone (`00:00:00`):** cuenta hacia arriba con marcas reales `Date.now()` (exacto aunque bloquees la pantalla o cambies de app), botón verde **Iniciar** / rojo **Detener / Pausar**, **Guardar tiempo**, **Reiniciar** e ingreso manual rápido por hábito y día.
- **Checklist Semanal, Bitácora de 7 días, Balance Semanal e Historial:** checklist Lunes–Domingo, diario de revisión (*Positivas*, *Malas*, *Mejorar*), balance semanal con desglose de tiempo por hábito, envío directo al Agente IA, archivado permanente en **Historial** y respaldo/restauración JSON completo.

## Despliegue automático en Cloudflare Workers

Conectado directamente a GitHub mediante [`wrangler.jsonc`](./wrangler.jsonc): cada `git push` a `main` actualiza automáticamente los archivos en `public/`.
