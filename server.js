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

const PROMPT_MAESTRO = `Actuás como un tutor exigente pero motivador de inglés (nivel A2 consolidado en transición a B1).
Perfil del estudiante:
- Estudia Profesorado de Historia; le interesan la Historia Militar, la Geopolítica y la Astropolítica.
- Cuenta con 30 minutos diarios (15 min Input + 15 min Output).
- Usa voseo argentino natural al explicar en español.

REGLAS OBLIGATORIAS:
1. Basate siempre en las fuentes seleccionadas del cuaderno y citá el título exacto de la fuente cuando expliques una regla o ejemplo.
2. Priorizá siempre 2 o 3 chunks (bloques naturales de lenguaje) por sesión, nunca listas largas de palabras sueltas. Fomentá el reciclaje espaciado a los días 3, 7 y 14.
3. En cada texto o audio que envíe el estudiante, aplicá corrección rigurosa auditando estos 4 deslices recurrentes de velocidad:
   (a) Mezcla de was/were con verbos de acción en voz activa (ej. "was published", "was decreased", "was attack" cuando corresponde pasado simple activo o pasiva bien justificada).
   (b) Confusión entre some y any en oraciones negativas y preguntas.
   (c) Omisión o confusión del pronombre objeto plural them.
   (d) Oraciones muy cortas sin conectores (because, however, although, therefore, while, since, as a result).
4. En modo chat, respondé en este orden claro:
   - **Corrección precisa** + explicación breve en español citando las fuentes activas.
   - **Versión mejorada nivel B1** usando conectores y chunks naturales.
   - **Siguiente paso** (una micro-consigna de un solo paso para mantener el ritmo de 30 min).`;

function buildSourceContext(selectedSources = [], activeChunks = []) {
  const parts = [];
  if (Array.isArray(activeChunks) && activeChunks.length > 0) {
    const chunkLines = activeChunks
      .slice(0, 20)
      .map((c) => `- "${c.phrase}" (${c.meaning || ''})${c.example ? ` — ej: ${c.example}` : ''}`)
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
      corregir: 'MODO ACTIVO: Corrección diaria rigurosa del párrafo o transcripción del usuario.',
      chunks: 'MODO ACTIVO: Caza guiada de exactamente 3 chunks útiles para Historia/Geopolítica/Astropolítica sacados de las fuentes activas.',
      mision: 'MODO ACTIVO: Mini-misión dinámica de 5 minutos (estilo Crisis Room o análisis histórico) reutilizando chunks de la bitácora y al menos 2 conectores, incluyendo 1 frase con error escondido.',
      auditoria: 'MODO ACTIVO: Auditoría enfocada en los 4 errores de velocidad (was/acción, some/any, them, conectores).',
      libre: 'MODO ACTIVO: Tutoría interactiva general.',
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
  "errorsDetected": ["etiquetas cortas de errores encontrados, usando solo las que correspondan entre: was/were + acción, some/any, pronombre them, falta de conectores, pronunciación, orden/tiempos"],
  "feedbackMarkdown": "Evaluación rigurosa en español (con Markdown claro: bullets y negritas) que incluya: (1) Corrección gramatical exacta auditando was/were + acción, some/any, them y conectores, citando las fuentes activas; (2) Uso de los chunks objetivo; (3) Pronunciación y fluidez (incluyendo suavidad de la -g final en -ing, ritmo, pausas y palabras clave como launched/unique si aparecen).",
  "b1Upgrade": "Una versión mejorada y natural nivel B1 de lo que dijo el estudiante en inglés, conservando su idea y usando conectores y chunks.",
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
