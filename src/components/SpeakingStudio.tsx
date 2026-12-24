import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Upload,
  Sparkles,
  Loader2,
  Trash2,
  History,
  Volume2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import type { ChunkItem, SpeakingSession } from '../types';
import { WavRecorder, blobToBase64, type RecordedAudio } from '../utils/wavRecorder';
import { MarkdownContent } from './MarkdownContent';

interface SpeakingStudioProps {
  chunks: ChunkItem[];
  sessions: SpeakingSession[];
  analyzing: boolean;
  preselectedChunks: string[];
  onAnalyzeAudio: (payload: {
    audioBase64: string;
    mimeType: string;
    durationSec: number;
    targetChunks: string[];
    topicHint: string;
  }) => Promise<SpeakingSession | null>;
  onDeleteSession: (id: string) => Promise<void>;
  errorBanner: string | null;
}

const TOPIC_PROMPTS = [
  'Contá en 60 segundos qué estudiaste hoy en Historia o Geopolítica.',
  'Compará el programa Apollo (1960s) con Artemis usando comparativos y conectores.',
  'Explicá las consecuencias de la Crisis del Petróleo de 1973 usando "according to" y "as a result".',
  'Contá tu rutina semanal de lectura e inglés usando "from time to time" e "in the long run".',
];

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SpeakingStudio({
  chunks,
  sessions,
  analyzing,
  preselectedChunks,
  onAnalyzeAudio,
  onDeleteSession,
  errorBanner,
}: SpeakingStudioProps) {
  const recorderRef = useRef<WavRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const levelRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>(new Array(24).fill(0.08));
  const [audio, setAudio] = useState<RecordedAudio | null>(null);
  const [uploadedInfo, setUploadedInfo] = useState<{
    base64: string;
    mimeType: string;
    url: string;
    name: string;
    durationSec: number;
  } | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [topicHint, setTopicHint] = useState(TOPIC_PROMPTS[0]);
  const [selectedChunks, setSelectedChunks] = useState<string[]>(() =>
    chunks.slice(0, 2).map((c) => c.phrase)
  );
  const [activeResult, setActiveResult] = useState<SpeakingSession | null>(null);

  useEffect(() => {
    if (preselectedChunks.length > 0) {
      setSelectedChunks(preselectedChunks);
    }
  }, [preselectedChunks]);

  useEffect(() => {
    if (!activeResult && sessions.length > 0) {
      setActiveResult(sessions[0]);
    }
  }, [sessions, activeResult]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (levelRef.current) window.clearInterval(levelRef.current);
      recorderRef.current?.cancel();
    };
  }, []);

  const toggleChunk = (phrase: string) => {
    setSelectedChunks((prev) =>
      prev.includes(phrase) ? prev.filter((p) => p !== phrase) : [...prev, phrase]
    );
  };

  const startRecording = async () => {
    setMicError(null);
    if (audio?.url) URL.revokeObjectURL(audio.url);
    if (uploadedInfo?.url) URL.revokeObjectURL(uploadedInfo.url);
    setAudio(null);
    setUploadedInfo(null);

    try {
      const rec = new WavRecorder();
      await rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setElapsedSec(0);

      const started = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((Date.now() - started) / 1000);
      }, 200);
      levelRef.current = window.setInterval(() => {
        setLevels(rec.getLevelData());
      }, 80);
    } catch (err) {
      setMicError(
        `No pudimos acceder al micrófono (${err instanceof Error ? err.message : 'permiso denegado'}). Podés habilitarlo en el navegador o subir un archivo de audio (.wav / .mp3 / .ogg).`
      );
    }
  };

  const stopRecording = async () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (levelRef.current) {
      window.clearInterval(levelRef.current);
      levelRef.current = null;
    }
    setLevels(new Array(24).fill(0.08));
    setRecording(false);
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (!rec) return;
    const result = await rec.stop();
    setAudio(result);
    setElapsedSec(result.durationSec);
  };

  const discardRecording = () => {
    if (audio?.url) URL.revokeObjectURL(audio.url);
    if (uploadedInfo?.url) URL.revokeObjectURL(uploadedInfo.url);
    setAudio(null);
    setUploadedInfo(null);
    setElapsedSec(0);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMicError(null);
    if (audio?.url) URL.revokeObjectURL(audio.url);
    if (uploadedInfo?.url) URL.revokeObjectURL(uploadedInfo.url);
    setAudio(null);

    const mimeMap: Record<string, string> = {
      wav: 'audio/wav',
      mp3: 'audio/mp3',
      mpeg: 'audio/mpeg',
      ogg: 'audio/ogg',
      aac: 'audio/aac',
      flac: 'audio/flac',
    };
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const mimeType = mimeMap[ext] || (file.type && file.type.startsWith('audio/') ? file.type : 'audio/wav');
    const base64 = await blobToBase64(file);
    const url = URL.createObjectURL(file);
    setUploadedInfo({ base64, mimeType, url, name: file.name, durationSec: 0 });
    e.target.value = '';
  };

  const handleAnalyze = async () => {
    const payload = audio
      ? {
          audioBase64: audio.base64,
          mimeType: audio.mimeType,
          durationSec: Math.round(audio.durationSec),
        }
      : uploadedInfo
      ? {
          audioBase64: uploadedInfo.base64,
          mimeType: uploadedInfo.mimeType,
          durationSec: uploadedInfo.durationSec || 60,
        }
      : null;
    if (!payload) return;

    const saved = await onAnalyzeAudio({
      ...payload,
      targetChunks: selectedChunks,
      topicHint: topicHint.trim(),
    });
    if (saved) {
      setActiveResult(saved);
    }
  };

  const currentPlaybackUrl = audio?.url || uploadedInfo?.url || null;
  const targetProgress = Math.min(100, (elapsedSec / 120) * 100);

  return (
    <div className="thin-scroll h-full overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <header>
          <h2
            className="text-2xl font-semibold tracking-tight"
            style={{ fontFamily: 'var(--font-serif)' }}
          >
            Speaking Studio · Grabación y Corrección
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Grabate 1–2 minutos hablando sin frenarte a buscar la frase perfecta. Después recibís transcripción real, auditoría de tus 4 errores y una versión B1 natural.
          </p>
        </header>

        {(errorBanner || micError) && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorBanner || micError}</span>
          </div>
        )}

        {/* Recording Card */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_1fr]">
            <div className="space-y-4">
              <div>
                <label htmlFor="topic-hint" className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Consigna para hablar
                </label>
                <textarea
                  id="topic-hint"
                  rows={2}
                  value={topicHint}
                  onChange={(e) => setTopicHint(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {TOPIC_PROMPTS.map((tp, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setTopicHint(tp)}
                      className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
                    >
                      Idea {idx + 1}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Chunks objetivo en este audio
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {chunks.slice(0, 10).map((c) => {
                    const active = selectedChunks.includes(c.phrase);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleChunk(c.phrase)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                          active
                            ? 'bg-[var(--accent)] text-white'
                            : 'bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        {c.phrase}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Tactile Recorder Controls */}
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-5 text-center">
              <div className="flex h-12 w-full items-center justify-center gap-1" aria-hidden="true">
                {levels.map((lv, i) => (
                  <span
                    key={i}
                    className={`w-1.5 rounded-full transition-all duration-75 ${
                      recording ? 'bg-[var(--danger)]' : 'bg-[var(--border)]'
                    }`}
                    style={{ height: `${Math.round(lv * 44)}px` }}
                  />
                ))}
              </div>

              <p
                className="mt-2 text-2xl font-semibold tabular-nums"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {formatTimer(elapsedSec)}
              </p>
              <div className="mt-1.5 h-1.5 w-full max-w-[200px] overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className={`h-full transition-all ${elapsedSec >= 60 ? 'bg-[var(--success)]' : 'bg-[var(--accent)]'}`}
                  style={{ width: `${targetProgress}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">Meta recomendada: 01:00 – 02:00</p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                {!recording ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--danger)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
                  >
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    {currentPlaybackUrl ? 'Grabar de nuevo' : 'Grabar audio'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--text)] px-5 py-2.5 text-sm font-semibold text-[var(--bg)] shadow-sm transition hover:opacity-90"
                  >
                    <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                    Detener
                  </button>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/wav,audio/mp3,audio/mpeg,audio/ogg,audio/aac,audio/flac"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-medium text-[var(--text)] transition hover:bg-[var(--surface-muted)]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Subir audio
                </button>
              </div>
            </div>
          </div>

          {currentPlaybackUrl && (
            <div className="mt-5 flex flex-col gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--surface-tint)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 items-center gap-3">
                <Volume2 className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <audio controls src={currentPlaybackUrl} className="h-9 w-full max-w-md" />
                {uploadedInfo && (
                  <span className="hidden truncate text-xs text-[var(--text-muted)] md:inline">
                    {uploadedInfo.name}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={discardRecording}
                  aria-label="Descartar audio"
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleAnalyze}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Analizando audio…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      Analizar Speaking
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Active Evaluation Result */}
        {activeResult && (
          <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div>
                <h3
                  className="text-lg font-semibold"
                  style={{ fontFamily: 'var(--font-serif)' }}
                >
                  Evaluación del Speaking
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {new Date(activeResult.createdAt).toLocaleString('es-AR')} · {formatTimer(activeResult.durationSec || 0)}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeResult.errorsDetected.length === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-1 text-xs font-medium text-[var(--success)]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Sin deslices críticos
                  </span>
                ) : (
                  activeResult.errorsDetected.map((err, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-xs font-medium text-[var(--warning)]"
                    >
                      {err}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Transcripción fiel
              </p>
              <p className="mt-1.5 text-sm italic leading-relaxed text-[var(--text)]">
                “{activeResult.transcript}”
              </p>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Corrección, chunks y pronunciación
              </p>
              <MarkdownContent text={activeResult.feedbackMarkdown} />
            </div>

            {activeResult.b1Upgrade && (
              <div className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--success)]">
                  Versión mejorada nivel B1
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text)]">
                  {activeResult.b1Upgrade}
                </p>
              </div>
            )}

            {activeResult.followUpQuestion && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--surface-tint)] p-3.5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-text)]">
                    Siguiente reto oral
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-[var(--text)]">
                    {activeResult.followUpQuestion}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTopicHint(activeResult.followUpQuestion || '');
                    startRecording();
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                >
                  Responder grabando
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>
        )}

        {/* History */}
        {sessions.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-muted)]">
              <History className="h-4 w-4" aria-hidden="true" />
              Historial de grabaciones ({sessions.length})
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3 transition ${
                    activeResult?.id === s.id
                      ? 'border-[var(--accent)] bg-[var(--surface-tint)]'
                      : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveResult(s)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-semibold text-[var(--text)]">
                      {s.topicHint || s.transcript.slice(0, 60)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {new Date(s.createdAt).toLocaleDateString('es-AR')} · {formatTimer(s.durationSec)} ·{' '}
                      {s.errorsDetected.length} obs.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSession(s.id)}
                    aria-label="Eliminar sesión"
                    className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
