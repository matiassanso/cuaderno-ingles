# Cuaderno de Inglés · A2 → B1

Cuaderno interactivo de estudio de inglés enfocado en **Historia, Historia Militar, Geopolítica y Astropolítica**, con grabador de audio para **Speaking**, bitácora de ***chunks*** con repaso espaciado (**3 / 7 / 14 días**) y tutor conectado a la **API de Gemini**.

## Enlaces en vivo

- **App completa (Cloud Run):** https://cuaderno-ingles.cloud.run
- **GitHub Pages (frontend conectado a la API en Cloud Run):** https://matiassanso.github.io/cuaderno-ingles/

## Funcionalidades

- **Fuentes del cuaderno:** organización por categorías (`00 Guía` a `05 Audio`), búsqueda, selección activa para el tutor y notas personalizadas.
- **Tutor Gemini (Chat):** precargado con modos de práctica (*Corregir texto*, *Cazar 3 chunks*, *Misión Crisis Room*, *Auditoría 4 errores*: `was/were` + acción, `some/any`, `them` y conectores).
- **Speaking Studio (Audio):** grabación directa en el navegador (codificada en **WAV 16 kHz mono**) o carga de archivos de audio (`.wav`, `.mp3`, `.ogg`). Gemini transcribe el audio, audita los errores recurrentes, evalúa pronunciación/fluidez, propone una versión B1 y deja una pregunta de seguimiento.
- **Bitácora de Chunks:** seguimiento de bloques naturales con casillas de repaso `3d` / `7d` / `14d`.
- **Rutina diaria:** temporizador integrado `15 min Input / 15 min Output` y modo claro/oscuro.

## Seguridad de la API

- **Cero secretos en Git:** `.env*`, `firebase-applet-config.json`, `.firebaserc` y `data/ingles-seed.json` están excluidos mediante `.gitignore`. El workflow de GitHub Pages lee la configuración web desde `secrets.FIREBASE_APPLET_CONFIG`.
- **Clave de Gemini protegida:** `GEMINI_API_KEY` vive únicamente en el servidor o en memoria de la sesión del navegador (nunca se guarda en `localStorage` ni se sube al repositorio).
- **Autenticación y datos privados:** todas las rutas de IA (`/api/gemini/chat`, `/api/speaking/analyze`) requieren un token válido de **Firebase Auth** verificado en el servidor (`verifyIdToken`), y las reglas de **Firestore** (`firestore.rules`) aíslan cada documento por `ownerId`.
- **Bibliografía privada protegida:** `GET /api/seed` entrega únicamente el catálogo demo público a visitantes sin sesión y devuelve la bibliografía completa solo a usuarios autenticados.
- **CORS estricto y rate limiting:** la API restringe los orígenes autorizados (`matiassanso.github.io`, `cuaderno-ingles.cloud.run`, `localhost`), agrega cabeceras de seguridad (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cache-Control: no-store`) y limita el uso de IA a **30 solicitudes cada 15 minutos por usuario**.

## Desarrollo local

1. Copiá las plantillas:
   ```bash
   cp .env.example .env
   cp firebase-applet-config.example.json firebase-applet-config.json
   ```
2. Completá tus valores locales y ejecutá:
   ```bash
   npm install --include=dev
   npm run build
   npm start
   ```
