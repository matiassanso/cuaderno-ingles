import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Upload,
  Sparkles,
  Loader2,
  Trash2,
  Volume2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  Pencil,
  Check,
  Copy,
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
  'Contá en 60 segundos cómo fue tu día hoy, tus clases o tu rutina (usando conectores: because, so, then, also).',
  'Contá un hábito o plan de esta semana (lectura, universidad o tecnología) usando "from time to time" e "in the long run".',
  'Explicá qué estudiaste recientemente en Historia o Geopolítica usando "according to" y pasado simple activo.',
  'Hablá 1 minuto sobre el espacio (outer space / space domain): compará Apollo con Artemis sin pluralizar adjetivos.',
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
  const [levels, setLevels] = useState<number[]>(new Array(28).fill(0.08));
  const [audio, setAudio] = useState<RecordedAudio | null>(null);
  const [uploadedInfo, setUploadedInfo] = useState<{
    base64: string;
    mimeType: string;
    url: string;
    name: string;
    durationSec: number;
  } | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [topicIndex, setTopicIndex] = useState(0);
  const [topicHint, setTopicHint] = useState(TOPIC_PROMPTS[0]);
  const [editingTopic, setEditingTopic] = useState(false);
  const [showAllChunks, setShowAllChunks] = useState(false);
  const [selectedChunks, setSelectedChunks] = useState<string[]>(() =>
    chunks.slice(0, 2).map((c) => c.phrase)
  );
  const [activeResult, setActiveResult] = useState<SpeakingSession | null>(null);
  const [copiedB1, setCopiedB1] = useState(false);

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

  const cycleTopic = () => {
    const nextIdx = (topicIndex + 1) % TOPIC_PROMPTS.length;
    setTopicIndex(nextIdx);
    setTopicHint(TOPIC_PROMPTS[nextIdx]);
    setEditingTopic(false);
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
        const raw = rec.getLevelData();
        // Smoothly map level array to 28 symmetrical bars
        if (raw.length === 28) {
          setLevels(raw);
        } else {
          const next = Array.from({ length: 28 }, (_, i) => {
            const idx = Math.min(raw.length - 1, Math.floor((i / 28) * raw.length));
            return raw[idx] ?? 0.08;
          });
          setLevels(next);
        }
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
    setLevels(new Array(28).fill(0.08));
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
    const mimeType =
      mimeMap[ext] || (file.type && file.type.startsWith('audio/') ? file.type : 'audio/wav');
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

  const handleCopyB1 = async (text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedB1(true);
    window.setTimeout(() => setCopiedB1(false), 1800);
  };

  const currentPlaybackUrl = audio?.url || uploadedInfo?.url || null;
  const targetProgress = Math.min(100, (elapsedSec / 120) * 100);
  const visibleChunks = showAllChunks ? chunks : chunks.slice(0, 6);

  return (
    <div className="thin-scroll h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="panel-enter mx-auto max-w-3xl space-y-6">
        <header className="text-center">
          <h2
            className="text-2xl font-semibold tracking-tight sm:text-3xl"
            style={{ fontFamily: 'var(--font-serif)' }}
          >
            Speaking Studio
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Hablá 1–2 minutos sin frenarte y recibí transcripción, corrección y versión B1.
          </p>
        </header>

        {(errorBanner || micError) && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-3.5 text-xs text-[var(--danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorBanner || micError}</span>
          </div>
        )}

        {/* Hero Recorder Card */}
        <section className="surface-card rounded-3xl p-5 sm:p-7">
          {/* Interactive Topic Banner */}
          <div className="rounded-2xl bg-[var(--bg)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Consigna actual
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={cycleTopic}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Cambiar tema</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTopic((prev) => !prev)}
                  aria-expanded={editingTopic}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    editingTopic
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text)]'
                  }`}
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>{editingTopic ? 'Listo' : 'Editar'}</span>
                </button>
              </div>
            </div>

            {editingTopic ? (
              <textarea
                id="topic-hint"
                aria-label="Editar consigna para hablar"
                autoFocus
                rows={2}
                value={topicHint}
                onChange={(e) => setTopicHint(e.target.value)}
                className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
              />
            ) : (
              <p
                className="mt-2 text-base font-medium leading-snug text-[var(--text)] sm:text-lg"
                style={{ fontFamily: 'var(--font-serif)' }}
              >
                “{topicHint}”
              </p>
            )}
          </div>

          {/* Centerpiece Tactile Recorder Stage */}
          <div className="flex flex-col items-center py-7 text-center">
            {/* Live 28-bar Waveform */}
            <div
              className="flex h-12 w-full max-w-sm items-center justify-center gap-1"
              aria-hidden="true"
            >
              {levels.map((lv, i) => (
                <span
                  key={i}
                  className={`w-1.5 rounded-full transition-all duration-75 ${
                    recording ? 'bg-[var(--warm)]' : 'bg-[var(--border)]'
                  }`}
                  style={{ height: `${Math.max(4, Math.round(lv * 44))}px` }}
                />
              ))}
            </div>

            {/* Mono Timer + 1:00 Milestone Bar */}
            <p
              className="mt-3 text-3xl font-semibold tabular-nums tracking-tight"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {formatTimer(elapsedSec)}
            </p>
            <div className="relative mt-2 h-1.5 w-full max-w-[240px] rounded-full bg-[var(--surface-muted)]">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  elapsedSec >= 60 ? 'bg-[var(--success)]' : 'bg-[var(--warm)]'
                }`}
                style={{ width: `${targetProgress}%` }}
              />
              {/* 01:00 milestone tick */}
              <span
                className="absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--text-muted)]/45"
                style={{ left: '50%' }}
                title="Meta mínima: 01:00"
                aria-hidden="true"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              Meta recomendada: 01:00 – 02:00
            </p>

            {/* Primary Circular Record / Stop Button */}
            <div className="mt-5 flex flex-col items-center gap-3">
              {!recording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  aria-label={currentPlaybackUrl ? 'Grabar de nuevo' : 'Grabar audio'}
                  className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[var(--warm)] text-white shadow-md transition hover:scale-105 hover:opacity-95 active:scale-95"
                >
                  <Mic className="h-7 w-7" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  aria-label="Detener grabación"
                  className="mic-ring inline-flex h-16 w-16 items-center justify-center rounded-full bg-[var(--text)] text-[var(--bg)] shadow-md transition hover:opacity-90"
                >
                  <Square className="h-6 w-6 fill-current" aria-hidden="true" />
                </button>
              )}

              <span className="text-xs font-medium text-[var(--text-muted)]">
                {recording
                  ? 'Grabando… tocá para detener'
                  : currentPlaybackUrl
                  ? 'Tocá para volver a grabar'
                  : 'Tocá para empezar a grabar'}
              </span>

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
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Subir archivo de audio</span>
              </button>
            </div>
          </div>

          {/* Ready-to-Analyze Bar */}
          {currentPlaybackUrl && (
            <div className="panel-enter mb-5 flex flex-col gap-3 rounded-2xl border border-[var(--accent)]/30 bg-[var(--surface-tint)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 items-center gap-2.5">
                <Volume2 className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <audio controls src={currentPlaybackUrl} className="h-9 w-full max-w-md" />
                {uploadedInfo && (
                  <span className="hidden truncate text-xs text-[var(--text-muted)] md:inline">
                    {uploadedInfo.name}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={discardRecording}
                  aria-label="Descartar audio"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text-muted)] transition hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleAnalyze}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Analizando…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>Analizar con Gemini</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Compact Target Chunks Strip */}
          {chunks.length > 0 && (
            <div className="border-t border-[var(--border)] pt-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-[var(--text-muted)]">
                  Chunks para incluir (opcional):
                </span>
                {visibleChunks.map((c) => {
                  const active = selectedChunks.includes(c.phrase);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleChunk(c.phrase)}
                      aria-pressed={active}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {c.phrase}
                    </button>
                  );
                })}
                {chunks.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllChunks((prev) => !prev)}
                    className="rounded-full px-2.5 py-1 text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    {showAllChunks ? 'Ver menos' : `+${chunks.length - 6} más`}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Structured Evaluation Result */}
        {activeResult && (
          <section className="surface-card panel-enter space-y-5 rounded-3xl p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3.5">
              <div>
                <h3
                  className="text-xl font-semibold"
                  style={{ fontFamily: 'var(--font-serif)' }}
                >
                  Evaluación
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {new Date(activeResult.createdAt).toLocaleString('es-AR')} ·{' '}
                  {formatTimer(activeResult.durationSec || 0)}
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

            {/* Highlighted B1 Upgrade */}
            {activeResult.b1Upgrade && (
              <div className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--success)]">
                    Versión B1 Natural
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyB1(activeResult.b1Upgrade || '')}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--success)] transition hover:bg-[var(--surface)]/50"
                  >
                    {copiedB1 ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text)]">
                  {activeResult.b1Upgrade}
                </p>
              </div>
            )}

            {/* Corrections & Pronunciation */}
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Corrección y pronunciación
              </p>
              <MarkdownContent text={activeResult.feedbackMarkdown} />
            </div>

            {/* Collapsible Transcript */}
            {activeResult.transcript && (
              <details className="smooth-accordion rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3">
                <summary className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
                  Transcripción literal
                </summary>
                <p className="mt-2.5 text-sm italic leading-relaxed text-[var(--text)]">
                  “{activeResult.transcript}”
                </p>
              </details>
            )}

            {/* Follow-up Speaking Challenge */}
            {activeResult.followUpQuestion && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent)]/25 bg-[var(--surface-tint)] p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                    Siguiente reto oral
                  </p>
                  <p className="mt-1 text-sm font-medium text-[var(--text)]">
                    {activeResult.followUpQuestion}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTopicHint(activeResult.followUpQuestion || '');
                    setEditingTopic(false);
                    void startRecording();
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--warm)] px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                >
                  <span>Responder grabando</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>
        )}

        {/* Collapsible History Accordion */}
        {sessions.length > 0 && (
          <details className="smooth-accordion surface-card rounded-2xl p-4">
            <summary className="text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
              Historial de grabaciones ({sessions.length})
            </summary>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3 transition ${
                    activeResult?.id === s.id
                      ? 'border-[var(--accent)]/50 bg-[var(--surface-tint)]'
                      : 'border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface-muted)]/60'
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
                      {new Date(s.createdAt).toLocaleDateString('es-AR')} ·{' '}
                      {formatTimer(s.durationSec)} · {s.errorsDetected.length} obs.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSession(s.id)}
                    aria-label="Eliminar sesión"
                    className="rounded-lg p-1 text-[var(--text-muted)] transition hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
