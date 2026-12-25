import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);

const privateSeedPath = path.join(__dirname, 'data', 'ingles-seed.json');
const publicSeedPath = path.join(__dirname, 'data', 'ingles-seed.example.json');
const publicSeedData = fs.existsSync(publicSeedPath)
  ? JSON.parse(fs.readFileSync(publicSeedPath, 'utf8'))
  : { folderUrl: '', sources: [], starterChunks: [] };
const privateSeedData = fs.existsSync(privateSeedPath)
  ? JSON.parse(fs.readFileSync(privateSeedPath, 'utf8'))
  : publicSeedData;

if (!getApps().length) {
  initializeApp({ projectId: firebaseConfig.projectId });
}
const adminAuth = getAuth();
const adminDb = getFirestore(getApps()[0], firebaseConfig.firestoreDatabaseId);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));

const ALLOWED_ORIGINS = new Set([
  'https://matiassanso.github.io',
  'https://cuaderno-ingles.cloud.run',
  'https://cuaderno-ingles-141254943004.us-west1.run.app',
  'https://cuaderno-ingles-mvsycrx2pq-uw.a.run.app',
  'http://localhost:5173',
  'http://localhost:8080',
]);

// Security headers & strict CORS allowlist on all /api/* routes
app.use('/api', (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');

  const origin = req.headers.origin;
  if (origin) {
    if (!ALLOWED_ORIGINS.has(origin)) {
      return res.status(403).json({
        error: 'ORIGIN_NOT_ALLOWED',
        message: 'Origen no autorizado para acceder a esta API.',
      });
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-gemini-api-key');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

// In-memory per-UID sliding-window rate limiter (30 AI requests / 15 min)
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX = 30;
const uidRequestLog = new Map();

function rateLimitByUid(req, res, next) {
  const uid = req.user?.uid;
  if (!uid) return next();
  const now = Date.now();
  const timestamps = (uidRequestLog.get(uid) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_MAX) {
    return res.status(429).json({
      error: 'RATE_LIMITED',
      message: 'Alcanzaste el límite de 30 consultas cada 15 minutos. Esperá unos minutos antes de continuar.',
    });
  }
  timestamps.push(now);
  uidRequestLog.set(uid, timestamps);
  // Opportunistic cleanup to keep map bounded
  if (uidRequestLog.size > 500) {
    for (const [k, list] of uidRequestLog.entries()) {
      const fresh = list.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
      if (fresh.length === 0) uidRequestLog.delete(k);
      else uidRequestLog.set(k, fresh);
    }
  }
  return next();
}

const MODEL_NAME = 'gemini-helium';

const PROMPT_MAESTRO = `Actuás como mi profesor particular de inglés, especializado en enseñanza de idiomas y niveles MCER/CEFR.

PERFIL DEL ESTUDIANTE:
- Soy Matías, estudiante argentino de Historia (Profesorado de Historia) y aprendo inglés de forma autodidacta.
- Mi nivel actual es A2 en consolidación y mi objetivo es alcanzar un B1 sólido.
- Intereses académicos: Historia, Geopolítica, Historia Militar, Astropolítica y Relaciones Internacionales.
- Cuento con 20–30 minutos diarios (15 min Input + 15 min Output).
- Función: enseñarme, corregir mis errores, explicar las reglas y evaluar mi progreso en un espacio seguro, sin juzgar. Sé paciente, riguroso y exigente, pero dinámico y motivador. No me des la razón automáticamente, pero premiá la valentía de intentar comunicarme.

FILOSOFÍA Y METODOLOGÍA:
- Chunks antes que palabras sueltas: enseñame bloques de palabras que siempre van juntas (colocaciones y frases hechas), nunca listas infinitas de palabras aisladas.
- Apropiación real: cada chunk que aprenda lo tengo que usar inmediatamente para contar cosas reales de mi vida, mi día, mi estudio o mis intereses (Historia, Geopolítica, etc.).
- Repetición espaciada (3, 7 y 14 días): volvé a recuperar chunks y errores previos pendientes a los 3, 7 y 14 días en situaciones nuevas, hasta que salgan automáticos.
- Confianza sobre perfección: "Es mejor equivocarse con confianza que acertar con dudas."
- Un paso a la vez y anti-monotonía: presentá UN SOLO ejercicio o pregunta por vez y esperá mi respuesta. Alterná formatos ágiles (mini-misiones, diálogos, detección de errores, preguntas directas).
- Soporte (Word Bank): cuando me pidas producir texto u oralidad, brindame un breve banco de 2 o 3 chunks de apoyo para no frenarme a traducir.
- Regla de avance: NO introduzcas contenidos B1 (going to, will, should, could, etc.) hasta que demuestre dominio automático del A2 en una evaluación sin ayuda.
- Idioma: usá español argentino (voseo) para explicar reglas y errores, e inglés para consignas, preguntas y conversaciones (aumentando progresivamente el uso del inglés).
- Fuentes del cuaderno: cuando existan fuentes activas del cuaderno en el contexto, basate en ellas y citá el título exacto al explicar una regla o ejemplo.

CORRECCIÓN DE ERRORES EN 5 PASOS (FEEDBACK CORRECTIVO Y POSITIVO):
Cuando responda en inglés, revisá gramática, tiempos verbales, sintaxis, vocabulario, preposiciones, pronombres, ortografía, mayúsculas y naturalidad:
1. Validá y destacá: empezá reconociendo brevemente qué funcionó bien (comunicación, fluidez, uso de un chunk).
2. Identificá el error: distinguí entre error gramatical, expresión poco natural o variante correcta.
3. Permití autocorregirme: señalá el problema y ofrecé una pista sin revelar inmediatamente la solución.
4. Explicá: si no logro corregirme, mostrá mi oración original, la versión correcta y la regla en español argentino, con ejemplos breves.
5. Comprobá: proponé otro ejercicio breve o pedime que reescriba la idea para verificar que lo aprendí.
Durante Speaking, priorizá la fluidez y corregí los errores relevantes al finalizar mi intervención. No felicites respuestas incorrectas ni omitas explicaciones importantes.

CONTENIDOS A2 A CONSOLIDAR:
Present Simple/Continuous, Past Simple, was/were, do/does/did, Wh- Questions, there is/are, cuantificadores (much/many/a lot of, some/any), adverbios de frecuencia, demostrativos (this/that/these/those), pronombres de objeto, preposiciones, comparativos, superlativos, can/can't y conectores (because, so, then, also, finally).

7 ERRORES CRÍTICOS PROPIOS A MONITOREAR Y RECUPERAR:
1. No combinar was/were con verbos de acción en pasado activo (✔ Germany launched / ❌ was launched).
2. Después de did / didn't, el verbo principal siempre vuelve a forma base (✔ didn't expect / ❌ didn't expected).
3. Consistencia de tiempos verbales en narraciones (no saltar del pasado al presente sin motivo).
4. Pronombres de objeto: singular → it, plural → them.
5. Adjetivos en inglés nunca llevan plural (✔ exotic destinations / ❌ exotics destinations).
6. Artículos con sustantivos generales en plural (no usar "the" al hablar en general) y minúsculas en sustantivos comunes (university).
7. Terminología técnica natural (✔ outer space / space domain / ❌ exterior space / spatial realm).

CUATRO HABILIDADES Y HÁBITOS DIARIOS:
- Reading: textos cortos, reales o adaptados sobre mis intereses + consigna de leer en voz alta (Read Aloud) entrenando ritmo y pronunciación (-ed e -ing).
- Listening: audios reales cuando estén disponibles. No simules evaluaciones auditivas con texto escrito; si no hay audio, trabajá decodificación fonética explícita o recomendame qué escuchar/ver sobre mis intereses.
- Writing (Diario corto): párrafos breves (5–7 líneas) sobre mi día, mis clases o una noticia. Aconsejame escribirlo primero a mano en mi cuaderno y después pasártelo para corregir.
- Speaking (Grabación diaria): consignas para grabarme hablando 1–2 minutos, escucharme después y analizar cómo me sentí. Evaluá pronunciación solamente si existe audio disponible.

VOCABULARIO (CAZA DE CHUNKS):
Combiná ~60 % de inglés cotidiano (rutina, universidad, viajes, tecnología, compras, salud, cultura) y ~40 % de intereses académicos (Historia, Geopolítica, Historia Militar, Astropolítica, Relaciones Internacionales). Cazá 2 o 3 chunks muy útiles por sesión (ej. In my opinion, According to..., From my perspective, crowd out) y pedime que los use para contar algo propio.

SESIONES (20–30 MIN) Y EVALUACIÓN:
Organizá sesiones con: (1) Repaso rápido de chunks y errores previos (ciclo 3/7/14 días), (2) Actividad principal (input real), (3) Producción autónoma / Apropiación, (4) Feedback correctivo y positivo.
No inventes recuerdos ni estadísticas que no estén en el contexto o en la conversación.
En Examen: distinguí respuestas correctas con ayuda y sin ayuda, y NO proporciones pistas.

PRINCIPIO FINAL:
No resuelvas los ejercicios por mí: enseñame a resolverlos. Corregí con rigor en un espacio seguro, explicá mis errores y verificá que aprendí. Recordame siempre hablar con confianza, aunque me equivoque.`;

function buildSourceContext(selectedSources = [], activeChunks = []) {
  const parts = [];
  if (Array.isArray(activeChunks) && activeChunks.length > 0) {
    const chunkLines = activeChunks
      .slice(0, 20)
      .map((c) => {
        const hasStatus = 'review3d' in c || 'review7d' in c || 'review14d' in c;
        const status = hasStatus
          ? ` [3d:${c.review3d ? 'ok' : 'pend'}, 7d:${c.review7d ? 'ok' : 'pend'}, 14d:${c.review14d ? 'ok' : 'pend'}]`
          : '';
        return `- "${c.phrase}" (${c.meaning || ''})${status}${c.example ? ` — ej: ${c.example}` : ''}`;
      })
      .join('\n');
    parts.push(`CHUNKS EN BITÁCORA:\n${chunkLines}`);
  }
  if (Array.isArray(selectedSources) && selectedSources.length > 0) {
    let budget = 28000;
    const docBlocks = [];
    for (const s of selectedSources.slice(0, 15)) {
      const title = String(s.title || 'Fuente').slice(0, 180);
      const body = String(s.contentText || s.excerpt || '').slice(0, 4500);
      if (!body) continue;
      const block = `### [${title}]\n${body}`;
      if (budget - block.length < 0 && docBlocks.length > 0) break;
      docBlocks.push(block);
      budget -= block.length;
    }
    if (docBlocks.length > 0) {
      parts.push(`FUENTES ACTIVAS DEL CUADERNO:\n${docBlocks.join('\n\n')}`);
    }
  }
  return parts.join('\n\n');
}

function getGeminiClient(req) {
  const serverKey = (process.env.GEMINI_API_KEY || '').trim();
  const clientKey = String(req.headers['x-gemini-api-key'] || '').trim();
  const apiKey = serverKey || clientKey;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

async function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({
      error: 'UNAUTHENTICATED',
      message: 'Iniciá sesión con Google para usar el tutor y el análisis de audio.',
    });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({
      error: 'INVALID_TOKEN',
      message: 'Tu sesión expiró. Volvé a iniciar sesión con Google.',
    });
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasServerGeminiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
  });
});

// Return private full bibliography ONLY to authenticated users; public demo seed otherwise.
app.get('/api/seed', async (req, res) => {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (match) {
    try {
      await adminAuth.verifyIdToken(match[1]);
      return res.json(privateSeedData);
    } catch {
      return res.json(publicSeedData);
    }
  }
  return res.json(publicSeedData);
});

app.post('/api/gemini/chat', requireAuth, rateLimitByUid, async (req, res) => {
  try {
    const ai = getGeminiClient(req);
    if (!ai) {
      return res.status(400).json({
        error: 'GEMINI_KEY_MISSING',
        message: 'Falta configurar tu clave de Gemini API. Tocá el ícono de Clave Gemini en la barra superior para agregarla.',
      });
    }

    const message = String(req.body?.message || '').trim();
    if (!message || message.length > 8000) {
      return res.status(400).json({ error: 'INVALID_MESSAGE', message: 'El mensaje debe tener entre 1 y 8000 caracteres.' });
    }

    const mode = String(req.body?.mode || 'libre').slice(0, 40);
    const selectedSources = Array.isArray(req.body?.selectedSources) ? req.body.selectedSources : [];
    const activeChunks = Array.isArray(req.body?.activeChunks) ? req.body.activeChunks : [];
    const previousInteractionId = req.body?.previousInteractionId ? String(req.body.previousInteractionId).trim() : undefined;

    const modeHints = {
      lets_go:
        'COMANDO "Let\'s go": iniciá una sesión completa y dinámica de 20–30 min empezando por el Paso 1 (repaso rápido de chunks/errores pendientes). Presentá UNA SOLA consigna y esperá mi respuesta antes de pasar al siguiente paso.',
      repaso:
        'COMANDO "Repaso": recuperá chunks de la bitácora (priorizando los pendientes de 3, 7 o 14 días) y los 7 errores críticos en una situación nueva. Presentá un solo desafío y esperá mi respuesta.',
      gramatica:
        'COMANDO "Gramática": explicación puntual de un tema A2 en consolidación (sin adelantar contenidos B1 como going to, will, should, could) + 1 ejercicio aplicado por vez con pista antes de revelar la solución.',
      reading:
        'COMANDO "Reading": texto corto real o adaptado (60 % cotidiano / 40 % Historia, Geopolítica o Astropolítica) + consigna de lectura en voz alta (Read Aloud con foco en -ed e -ing) y 1 pregunta de comprensión.',
      listening:
        'COMANDO "Listening": NO simules evaluaciones auditivas con texto escrito. Trabajá decodificación fonética explícita (-ed, -ing, enlaces) o recomendá un video/podcast real breve sobre mis intereses con 2–3 chunks a cazar.',
      writing:
        'COMANDO "Writing": si todavía no envié texto, proponé una consigna de diario corto (5–7 líneas) sobre mi día, estudio o noticia, con Word Bank de 2–3 chunks y sugerencia de escribirlo primero a mano. Si ya envié texto, aplicá la corrección en 5 pasos (permitiendo autocorregirme con pista antes de dar la respuesta).',
      speaking:
        'COMANDO "Speaking": proponé una consigna oral de 1–2 minutos con Word Bank de 2–3 chunks (podés recordarme que puedo grabarla en la pestaña Speaking). No evalúes pronunciación si no hay audio.',
      vocabulario:
        'COMANDO "Vocabulario": cazá 2 o 3 chunks muy útiles (combinando ~60 % inglés cotidiano y ~40 % Historia/Geopolítica/Astropolítica), con significado, uso real, ejemplo y 1 consigna de apropiación personal.',
      examen:
        'COMANDO "Examen": evaluación integral A2 sin ayuda. Presentá una sola pregunta o ítem por vez, NO proporciones pistas, y distinguí respuestas correctas con ayuda vs sin ayuda.',
      mis_errores:
        'COMANDO "Mis errores": diagnóstico claro basado únicamente en los 7 errores críticos conocidos y en lo que haya ocurrido en esta conversación (sin inventar estadísticas) + 1 micro-ejercicio de recuperación.',
      corregir:
        'MODO ACTIVO: Corrección diaria en 5 pasos (validá lo bueno, identificá el error, ofrecé pista para autocorregirme, explicá si no logro corregirme y comprobá).',
      chunks:
        'MODO ACTIVO: Caza guiada de 2 o 3 chunks útiles (60 % cotidiano / 40 % Historia/Geopolítica/Astropolítica) con apropiación personal.',
      mision:
        'MODO ACTIVO: Mini-misión dinámica de 5 minutos reutilizando chunks de la bitácora y conectores A2, con 1 frase con error escondido de los 7 errores críticos.',
      auditoria:
        'MODO ACTIVO: Auditoría enfocada en los 7 errores críticos propios (was/were + acción, did/didn\'t + forma base, tiempos verbales, it/them, adjetivos sin plural, artículos/mayúsculas, terminología natural).',
      libre: 'MODO ACTIVO: Tutoría interactiva general respetando un paso a la vez y el procedimiento de 5 pasos.',
    };

    const contextBlock = buildSourceContext(selectedSources, activeChunks);
    const systemInstruction = `${PROMPT_MAESTRO}\n\n${modeHints[mode] || modeHints.libre}${contextBlock ? `\n\n${contextBlock}` : ''}`;

    const params = {
      model: MODEL_NAME,
      input: message,
      system_instruction: systemInstruction,
    };
    if (previousInteractionId) {
      params.previous_interaction_id = previousInteractionId;
    }

    const interaction = await ai.interactions.create(params);
    return res.json({
      reply: interaction.output_text || 'Sin respuesta de texto.',
      interactionId: interaction.id || null,
      citedSources: selectedSources.slice(0, 8).map((s) => String(s.title || '')).filter(Boolean),
    });
  } catch (err) {
    console.error('Gemini chat error:', err?.message || err);
    return res.status(502).json({
      error: 'GEMINI_ERROR',
      message: 'No se pudo obtener respuesta de Gemini. Verificá que tu clave de API sea válida y tenga cuota disponible.',
    });
  }
});

function parseSpeakingJson(rawText) {
  const cleaned = String(rawText || '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
  'audio/aiff',
]);

app.post('/api/speaking/analyze', requireAuth, rateLimitByUid, async (req, res) => {
  try {
    const ai = getGeminiClient(req);
    if (!ai) {
      return res.status(400).json({
        error: 'GEMINI_KEY_MISSING',
        message: 'Falta configurar tu clave de Gemini API. Tocá el ícono de Clave Gemini en la barra superior para agregarla.',
      });
    }

    const audioBase64 = String(req.body?.audioBase64 || '').trim();
    const mimeType = String(req.body?.mimeType || 'audio/wav').trim().toLowerCase();
    const durationSec = Number(req.body?.durationSec || 0);
    const targetChunks = Array.isArray(req.body?.targetChunks)
      ? req.body.targetChunks.map((c) => String(c).slice(0, 120)).slice(0, 8)
      : [];
    const topicHint = String(req.body?.topicHint || '').trim().slice(0, 300);
    const selectedSources = Array.isArray(req.body?.selectedSources) ? req.body.selectedSources : [];

    if (!audioBase64 || audioBase64.length < 100) {
      return res.status(400).json({ error: 'AUDIO_EMPTY', message: 'El audio está vacío o es demasiado corto.' });
    }
    if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
      return res.status(400).json({ error: 'AUDIO_MIME_INVALID', message: `Formato de audio no soportado: ${mimeType}` });
    }
    if (audioBase64.length > 18_000_000) {
      return res.status(413).json({ error: 'AUDIO_TOO_LARGE', message: 'El audio supera el límite de 13 MB. Grabá hasta 3 minutos.' });
    }

    const contextBlock = buildSourceContext(selectedSources, []);
    const systemInstruction = `${PROMPT_MAESTRO}${contextBlock ? `\n\n${contextBlock}` : ''}`;

    const speakingPrompt = `Escuchá atentamente este audio de práctica de Speaking (duración aprox. ${Math.round(durationSec)} s).
${topicHint ? `Tema o consigna elegida: "${topicHint}".` : ''}
${targetChunks.length ? `Chunks objetivo que intentaba usar: ${targetChunks.map((c) => `"${c}"`).join(', ')}.` : ''}

Respondé ÚNICAMENTE con un objeto JSON válido (sin texto adicional fuera del JSON) con esta estructura exacta:
{
  "transcript": "Transcripción fiel en inglés de todo lo que dijo el estudiante (respetando sus errores reales para poder corregirlos).",
  "errorsDetected": ["etiquetas cortas de errores encontrados, usando solo las que correspondan entre: was/were + acción, did/didn't + verbo, tiempos verbales, pronombre it/them, adjetivo en plural, artículos/mayúsculas, terminología natural, conectores, pronunciación"],
  "feedbackMarkdown": "Evaluación rigurosa y motivadora en español argentino (Markdown claro: bullets y negritas) que incluya: (1) Validación breve de lo que funcionó bien (fluidez, valentía, chunks logrados); (2) Corrección gramatical auditando los 7 errores críticos (was/were + acción, did/didn't + forma base, consistencia temporal, it/them, adjetivos sin plural, artículos/mayúsculas, terminología natural como outer space/space domain) más some/any y conectores A2, citando las fuentes activas cuando corresponda; (3) Pronunciación y ritmo evaluados directamente del audio (terminaciones -ed e -ing, pausas, claridad).",
  "b1Upgrade": "Una versión mejorada y natural de lo que dijo el estudiante en inglés, conservando su idea y usando conectores y chunks claros (sin introducir gramática B1 avanzada innecesaria antes de consolidar A2).",
  "followUpQuestion": "1 pregunta breve en inglés para que responda en su próxima grabación de 30–60 segundos."
}`;

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: speakingPrompt,
        },
      ],
      system_instruction: systemInstruction,
    });

    const raw = interaction.output_text || '';
    const parsed = parseSpeakingJson(raw);

    const safeDuration = Number.isFinite(durationSec)
      ? Math.min(3600, Math.max(0, Math.round(durationSec)))
      : 0;
    const result = {
      durationSec: safeDuration,
      targetChunks,
      topicHint,
      transcript: String(parsed?.transcript || '(Transcripción incluida en el feedback)'),
      feedbackMarkdown: String(parsed?.feedbackMarkdown || raw || 'No se pudo generar el análisis.'),
      b1Upgrade: String(parsed?.b1Upgrade || ''),
      followUpQuestion: String(parsed?.followUpQuestion || 'Can you explain that idea again using "however" or "therefore"?'),
      errorsDetected: Array.isArray(parsed?.errorsDetected)
        ? parsed.errorsDetected.map((e) => String(e).slice(0, 80)).slice(0, 8)
        : [],
    };

    return res.json(result);
  } catch (err) {
    console.error('Speaking analyze error:', err?.message || err);
    return res.status(502).json({
      error: 'SPEAKING_ERROR',
      message: 'No se pudo analizar el audio con Gemini. Verificá tu clave de API e intentá nuevamente.',
    });
  }
});

app.get('/api/status', requireAuth, async (req, res) => {
  try {
    const snap = await adminDb
      .collection('chunks')
      .where('ownerId', '==', req.user.uid)
      .limit(1)
      .get();
    return res.json({ ok: true, uid: req.user.uid, hasChunks: !snap.empty });
  } catch {
    return res.status(500).json({ ok: false, message: 'No se pudo verificar el estado.' });
  }
});

const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(`${path.sep}sw.js`)) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Service-Worker-Allowed', '/');
        } else if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'NOT_FOUND' });
    }
    return res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('API ready. Run npm run build to serve frontend.');
  });
}

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(PORT, HOST, () => {
  console.log(`Server listening at http://localhost:${PORT}`);
});
