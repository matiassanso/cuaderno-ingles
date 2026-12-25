import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Copy,
  Check,
  Sparkles,
  BookMarked,
  ShieldAlert,
  Crosshair,
  MessageSquarePlus,
  Loader2,
  Play,
  Pause,
  RotateCcw,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import type { ChatMessage, ChatMode } from '../types';
import { MarkdownContent } from './MarkdownContent';

interface TutorChatProps {
  messages: ChatMessage[];
  activeSourceCount: number;
  sending: boolean;
  prefillPrompt: string;
  onPrefillConsumed: () => void;
  onSend: (text: string, mode: ChatMode) => Promise<void>;
  onNewThread: () => void;
  errorBanner: string | null;
  onOpenSources: () => void;
  timerSeconds: number;
  timerRunning: boolean;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onGoToSpeaking: () => void;
}

const MODE_CHIPS: Array<{
  id: ChatMode;
  label: string;
  icon: React.ReactNode;
  template: string;
}> = [
  {
    id: 'corregir',
    label: 'Corregir',
    icon: <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />,
    template:
      'Corregí estas oraciones auditando was/were + acción, some/any, them y conectores:\n"',
  },
  {
    id: 'chunks',
    label: '3 Chunks',
    icon: <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />,
    template:
      'Elegí 3 chunks útiles para hablar de Historia, Geopolítica o Astropolítica sacados de mis fuentes activas. Dame significado, ejemplo histórico, fuente exacta y 1 consigna.',
  },
  {
    id: 'mision',
    label: 'Crisis Room',
    icon: <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />,
    template:
      'Armá una mini-misión de 5 minutos estilo Crisis Room usando chunks de mi bitácora y al menos 2 conectores de mi Infografía, incluyendo 1 frase con error escondido.',
  },
  {
    id: 'auditoria',
    label: '4 Errores',
    icon: <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />,
    template:
      'Dame 4 frases cortas de historia militar/astropolítica con errores típicos (was/acción, some/any, them, sin conectores) para que yo las corrija.',
  },
];

const CHUNKS_LAUNCH_PROMPT =
  'Elegí solo 3 chunks útiles para Historia, Geopolítica o Astropolítica de mis fuentes activas. Dame significado, ejemplo histórico, cita y 1 consigna.';

const MISSION_LAUNCH_PROMPT =
  'Armá una mini-misión Crisis Room sobre la Guerra Fría o el espacio usando "according to", "in the long run" y conectores de contraste, con 1 error escondido para detectar.';

const CORRECTION_STARTER =
  'I study military history from time to time. According to my books, in 1973 oil prices was increased. I want to read more because in the long run it helps me.';

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function TutorChat({
  messages,
  activeSourceCount,
  sending,
  prefillPrompt,
  onPrefillConsumed,
  onSend,
  onNewThread,
  errorBanner,
  onOpenSources,
  timerSeconds,
  timerRunning,
  onToggleTimer,
  onResetTimer,
  onGoToSpeaking,
}: TutorChatProps) {
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ChatMode>('libre');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (prefillPrompt) {
      setInput(prefillPrompt);
      setMode('mision');
      onPrefillConsumed();
      textareaRef.current?.focus();
    }
  }, [prefillPrompt, onPrefillConsumed]);

  useEffect(() => {
    if (messages.length > 0 || sending) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, sending]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput('');
    await onSend(trimmed, mode);
  };

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const inputProgress = Math.min(100, (Math.min(timerSeconds, 900) / 900) * 100);
  const outputProgress =
    timerSeconds > 900 ? Math.min(100, ((timerSeconds - 900) / 900) * 100) : 0;
  const phaseLabel =
    timerSeconds < 900 ? 'Fase 1 · Input (15m)' : 'Fase 2 · Output (15m)';

  return (
    <div className="flex h-full flex-col">
      {errorBanner && (
        <div
          role="alert"
          className="mx-auto mt-3 w-[calc(100%-2rem)] max-w-3xl rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]"
        >
          {errorBanner}
        </div>
      )}

      {/* Main Scrollable Stage */}
      <div className="thin-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        {messages.length === 0 ? (
          <div className="panel-enter mx-auto flex min-h-full max-w-2xl flex-col justify-center py-4 sm:py-8">
            <div className="text-center">
              <h2
                className="text-3xl font-semibold tracking-tight sm:text-4xl"
                style={{ fontFamily: 'var(--font-serif)' }}
              >
                ¿Qué practicamos hoy?
              </h2>
              <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-[var(--text-muted)]">
                Tu tutor A2 → B1 conectado a tus apuntes de Historia, Geopolítica y Astropolítica.
              </p>
            </div>

            {/* Compact 30-Min Routine Card */}
            <div className="surface-card mt-7 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
              <div className="min-w-[160px] flex-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      timerSeconds < 900 ? 'text-[var(--accent-text)]' : 'text-[var(--success)]'
                    }`}
                  >
                    {phaseLabel}
                  </span>
                  <span
                    className="font-medium tabular-nums text-[var(--text-muted)]"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {formatClock(timerSeconds)} / 30:00
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5" aria-hidden="true">
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${inputProgress}%` }}
                    />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
                      style={{ width: `${outputProgress}%` }}
                    />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleTimer}
                  aria-label={timerRunning ? 'Pausar rutina de 30 minutos' : 'Iniciar rutina de 30 minutos'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-white transition hover:opacity-90"
                >
                  {timerRunning ? (
                    <Pause className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                {timerSeconds > 0 && (
                  <button
                    type="button"
                    onClick={onResetTimer}
                    aria-label="Reiniciar temporizador"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* 3 Visual Action Cards */}
            <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  setMode('chunks');
                  void onSend(CHUNKS_LAUNCH_PROMPT, 'chunks');
                }}
                className="surface-card card-interactive flex flex-col items-start rounded-2xl p-4 text-left disabled:opacity-60"
              >
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <BookMarked className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-[var(--text)]">Cazar 3 chunks</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                  Extraé 3 bloques reales de tus apuntes.
                </p>
              </button>

              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  setMode('mision');
                  void onSend(MISSION_LAUNCH_PROMPT, 'mision');
                }}
                className="surface-card card-interactive flex flex-col items-start rounded-2xl p-4 text-left disabled:opacity-60"
              >
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--warm-soft)] text-[var(--warm-text)]">
                  <Crosshair className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-[var(--text)]">Misión Crisis Room</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                  Reto de 5 min con un error escondido.
                </p>
              </button>

              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  setMode('corregir');
                  setInput((prev) => (prev.trim() ? prev : CORRECTION_STARTER));
                  textareaRef.current?.focus();
                }}
                className="surface-card card-interactive flex flex-col items-start rounded-2xl p-4 text-left disabled:opacity-60"
              >
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--success-soft)] text-[var(--success)]">
                  <ShieldAlert className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-[var(--text)]">Corregir mi texto</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                  Escribí 2–3 oraciones y recibí auditoría B1.
                </p>
              </button>
            </div>

            {/* Subtle Secondary Links */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[var(--text-muted)]">
              <button
                type="button"
                onClick={onGoToSpeaking}
                className="inline-flex items-center gap-1 font-medium text-[var(--warm-text)] hover:underline"
              >
                <span>¿Preferís hablar? Ir a Speaking Studio</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenSources}
                className="inline-flex items-center gap-1.5 hover:text-[var(--text)] hover:underline"
              >
                <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Ver {activeSourceCount} fuentes activas</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.map((msg) => (
              <article
                key={msg.id}
                className={`panel-enter ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[var(--accent)] px-4 py-3 text-white shadow-sm'
                    : 'surface-card rounded-2xl rounded-bl-md p-5'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                ) : (
                  <>
                    <MarkdownContent text={msg.content} />
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--text-muted)]">
                      <span className="truncate">
                        {msg.citedSources && msg.citedSources.length > 0
                          ? `Contexto: ${msg.citedSources.slice(0, 3).join(' · ')}${msg.citedSources.length > 3 ? '…' : ''}`
                          : 'Tutor A2 → B1'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 transition hover:bg-[var(--surface-muted)]"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-[var(--success)]" aria-hidden="true" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            Copiar
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))}

            {sending && (
              <div className="surface-card panel-enter flex items-center gap-2.5 rounded-2xl rounded-bl-md px-4 py-3.5 text-sm text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
                <span>Revisando con tus apuntes y preparando feedback…</span>
              </div>
            )}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Compact Floating-Feel Composer Dock */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)] to-[var(--bg)]/80 px-4 pb-3.5 pt-1 sm:px-6"
      >
        <div className="mx-auto max-w-3xl space-y-2">
          {/* Slim utility row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="thin-scroll flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {MODE_CHIPS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id);
                    setInput((prev) => (prev.trim() ? prev : m.template));
                    textareaRef.current?.focus();
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    mode === m.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {m.icon}
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-2 text-[11px] text-[var(--text-muted)]">
              <button
                type="button"
                onClick={onOpenSources}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              >
                <BookOpen className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                <span>{activeSourceCount} fuentes</span>
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={onNewThread}
                  title="Empezar una conversación nueva"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 font-medium text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                >
                  <MessageSquarePlus className="h-3 w-3" aria-hidden="true" />
                  <span>Nuevo hilo</span>
                </button>
              )}
            </div>
          </div>

          {/* Rounded composer container */}
          <div className="flex items-end gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-sm transition focus-within:border-[var(--accent)]">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit(e);
                }
              }}
              rows={2}
              placeholder="Escribí en inglés tus 2–3 oraciones usando tus chunks o pedí una misión…"
              aria-label="Mensaje para el tutor de inglés"
              className="max-h-36 min-h-[46px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm leading-relaxed focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Enviar mensaje"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white transition hover:opacity-90 disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
