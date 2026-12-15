# Mis tareas (app propia de Mariana)

App personal para iPhone: tareas con avisos, "¿ya lo hiciste?", cierre del día, voz, ideas y correo de varias cuentas.
Mariana la usa SOLO en el celular. Habla en español de Colombia; zona horaria America/Bogota.
Ella pide cambios a Claude en su proyecto; Claude los sube a `main` y GitHub Actions publica solo en Firebase Hosting.

## Estructura
- `public/index.html`: estructura y estilos (negro minimalista, Inter, colores vivos: lima #c8f560, rosa #ff4d8d, azul #3d8bff, violeta #a66bff, naranja #ff9f1c, cian #2ee6d6).
- `public/app.js`: toda la lógica de la app (tareas, avisos, cierre, hablar, ideas, correo).
- `public/google.js`: conexión. Entra con Google (Firebase Auth), guarda en Firestore `users/<uid>/...` y le da a app.js las mismas piezas que tenía en Claude: `claude.use("db" | "mcp" | "sample" | "dictation")`.
  - mcp → puentes de Apps Script (uno por cuenta de Google) para Gmail y Google Calendar.
  - sample → Gemini (clave gratis de AI Studio, guardada en `users/<uid>/config/conexiones`).
  - dictation → grabación + Groq Whisper (clave gratis) o dictado del navegador.
- `apps-script/`: código del puente y pasos (`LEEME.md`).
- `firestore.rules`: cada usuario solo ve lo suyo.

## Reglas
- Nada de pagos: todo en planes gratis (Firebase Spark, Gemini free, Groq free).
- No poner claves ni URLs de puentes en el repositorio.
- Probar con `node --check public/app.js public/google.js` antes de subir.
- Mantener el diseño: botones pequeños, todo negro con acentos de color.
