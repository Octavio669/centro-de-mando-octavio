# Centro de Mando — Octavio

Aplicación web operativa personal en un solo archivo autocontenido (cero dependencias externas, 100% funcional incluso offline durante cortes eléctricos).

## Características

- **Diseño Carbono Mate + Azul Acero / Marino** (`#0B0D11`, `#11141B`, `#1D4ED8`, `#60A5FA`), responsivo en 2 columnas en escritorio y navegación inferior en móvil (*Mi Día* / *Agente IA*).
- **Barra de estadísticas rápidas:** racha diaria, porcentaje de avance, tareas Offline pendientes y minutos de enfoque acumulados hoy.
- **Modo Corte de Luz:** filtra automáticamente las tareas Offline, oculta las Online y reorganiza la prioridad visualmente.
- **Hábitos Fijos del Día editables:** permite cargar hábitos en 1 clic y crear, editar o eliminar hábitos directamente desde la interfaz (guardado en `localStorage`).
- **Temporizador de Enfoque (Pomodoro):** bloques de `15m · VPN`, `25m` y `50m` con alerta sonora suave generada con Web Audio API.
- **Agente Director de Operaciones (IA):** conectado a **Google Gemini (`gemini-3.5-flash-lite` por defecto)** con contexto operativo en vivo y botones `+ Pasar tareas al panel` y `Copiar`.

## Conectar a Cloudflare Workers (Automático desde GitHub)

1. Entra a [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Workers** → **Import a repository**.
2. Selecciona el repositorio **`centro-de-mando-octavio`**.
3. Cloudflare detectará automáticamente [`wrangler.jsonc`](./wrangler.jsonc):
   - **Build command:** *(déjalo vacío)*
   - **Deploy command:** `npx wrangler deploy` *(predeterminado)*
4. Pulsa **Deploy**. Cada `git push` a `main` actualizará tu web automáticamente en segundos.

> **Si usas Cloudflare Pages:** selecciona este repositorio, deja **Build command** vacío y coloca **`public`** en **Build output directory**.
