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
}

const MODE_BUTTONS: Array<{
  id: ChatMode;
  label: string;
  icon: React.ReactNode;
  template: string;
}> = [
  {
    id: 'corregir',
    label: 'Corregir texto',
    icon: <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />,
    template:
      'Corregí estas oraciones auditando was/were + acción, some/any, them y conectores:\n"',
  },
  {
    id: 'chunks',
    label: 'Cazar 3 chunks',
    icon: <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />,
    template:
      'Elegí 3 chunks útiles para hablar de Historia, Geopolítica o Astropolítica sacados de mis fuentes activas. Dame significado, ejemplo histórico, fuente exacta y 1 consigna.',
  },
  {
    id: 'mision',
    label: 'Misión Crisis Room',
    icon: <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />,
    template:
      'Armá una mini-misión de 5 minutos estilo Crisis Room usando chunks de mi bitácora y al menos 2 conectores de mi Infografía, incluyendo 1 frase con error escondido.',
  },
  {
    id: 'auditoria',
    label: 'Auditoría 4 errores',
    icon: <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />,
    template:
      'Dame 4 frases cortas de historia militar/astropolítica con errores típicos (was/acción, some/any, them, sin conectores) para que yo las corrija.',
  },
];

const STARTER_CARDS = [
  {
    mode: 'corregir' as ChatMode,
    title: 'Desafío de arranque (hoy)',
    desc: 'Practicá "from time to time", "according to" e "in the long run".',
    prompt:
      'I study military history from time to time. According to my books, in 1973 oil prices was increased. I want to read more because in the long run it helps me.',
  },
  {
    mode: 'chunks' as ChatMode,
    title: 'Cazar 3 chunks de Historia',
    desc: 'Extraé bloques naturales de tus apuntes en vez de palabras sueltas.',
    prompt:
      'Elegí solo 3 chunks útiles para Historia, Geopolítica o Astropolítica de mis fuentes activas. Dame significado, ejemplo histórico, cita y 1 consigna.',
  },
  {
    mode: 'mision' as ChatMode,
    title: 'Misión Crisis Room (5 min)',
    desc: 'Reciclaje espaciado con un error escondido para detectar.',
    prompt:
      'Armá una mini-misión Crisis Room sobre la Guerra Fría o el espacio usando "according to", "in the long run" y conectores de contraste.',
  },
];

export function TutorChat({
  messages,
  activeSourceCount,
  sending,
  prefillPrompt,
  onPrefillConsumed,
  onSend,
  onNewThread,
  errorBanner,
}: TutorChatProps) {
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ChatMode>('libre');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefillPrompt) {
      setInput(prefillPrompt);
      setMode('mision');
      onPrefillConsumed();
    }
  }, [prefillPrompt, onPrefillConsumed]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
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

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/70 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {MODE_BUTTONS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id);
                setInput((prev) => (prev.trim() ? prev : m.template));
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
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

        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-1 font-medium">
            {activeSourceCount} fuentes activas
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onNewThread}
              title="Reiniciar contexto del hilo"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 hover:bg-[var(--surface-muted)]"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Nuevo hilo
            </button>
          )}
        </div>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="mx-4 mt-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
        >
          {errorBanner}
        </div>
      )}

      <div className="thin-scroll flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-2xl py-6">
            <h2
              className="text-2xl font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              Tutor de Inglés · A2 → B1
            </h2>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              Basado en tus apuntes de Historia, Historia Militar, Geopolítica y Astropolítica. Audita siempre{' '}
              <span className="font-medium text-[var(--text)]">was/were + acción</span>,{' '}
              <span className="font-medium text-[var(--text)]">some/any</span>,{' '}
              <span className="font-medium text-[var(--text)]">them</span> y{' '}
              <span className="font-medium text-[var(--text)]">conectores</span>.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {STARTER_CARDS.map((card) => (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => {
                    setMode(card.mode);
                    setInput(card.prompt);
                  }}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition hover:border-[var(--accent)] hover:bg-[var(--surface-tint)]"
                >
                  <p className="text-sm font-semibold text-[var(--text)]">{card.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{card.desc}</p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.map((msg) => (
              <article
                key={msg.id}
                className={`rounded-2xl p-4 ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-[88%] bg-[var(--accent)] text-white'
                    : 'border border-[var(--border)] bg-[var(--surface)]'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                ) : (
                  <>
                    <MarkdownContent text={msg.content} />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2 text-[11px] text-[var(--text-muted)]">
                      <span className="truncate">
                        {msg.citedSources && msg.citedSources.length > 0
                          ? `Contexto: ${msg.citedSources.slice(0, 3).join(' · ')}${msg.citedSources.length > 3 ? '…' : ''}`
                          : 'Tutor A2 → B1'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 hover:bg-[var(--surface-muted)]"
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
              <div className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
                Revisando con tus apuntes y preparando feedback…
              </div>
            )}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:px-6"
      >
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            rows={2}
            placeholder="Escribí en inglés tus 2–3 oraciones usando tus chunks o pedí una misión..."
            aria-label="Mensaje para el tutor de inglés"
            className="min-h-[52px] flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Enviar mensaje"
            className="inline-flex h-[52px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-45"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </div>
      </form>
    </div>
  );
}
