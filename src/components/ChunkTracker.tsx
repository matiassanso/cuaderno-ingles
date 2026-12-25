import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Mic,
  MessageSquare,
  CheckSquare,
  Square,
  Layers,
  List,
  ChevronLeft,
  ChevronRight,
  Shuffle,
  X,
} from 'lucide-react';
import type { ChunkItem } from '../types';

interface ChunkTrackerProps {
  chunks: ChunkItem[];
  onAddChunk: (payload: {
    phrase: string;
    meaning: string;
    example: string;
    sourceRef: string;
  }) => Promise<void>;
  onToggleReview: (chunk: ChunkItem, field: 'review3d' | 'review7d' | 'review14d') => Promise<void>;
  onDeleteChunk: (id: string) => Promise<void>;
  onPracticeSpeaking: (phrases: string[]) => void;
  onPracticeMission: (phrases: string[]) => void;
}

type ChunkFilter = 'all' | 'pending' | 'done';
type ViewMode = 'cards' | 'list';

export function ChunkTracker({
  chunks,
  onAddChunk,
  onToggleReview,
  onDeleteChunk,
  onPracticeSpeaking,
  onPracticeMission,
}: ChunkTrackerProps) {
  const [phrase, setPhrase] = useState('');
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const [sourceRef, setSourceRef] = useState('');
  const [saving, setSaving] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [filter, setFilter] = useState<ChunkFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);

  const completedAll = useMemo(
    () => chunks.filter((c) => c.review3d && c.review7d && c.review14d).length,
    [chunks]
  );

  const masteryPct = chunks.length > 0 ? Math.round((completedAll / chunks.length) * 100) : 0;

  const filtered = useMemo(() => {
    const base = chunks.filter((c) => {
      const done = Boolean(c.review3d && c.review7d && c.review14d);
      if (filter === 'pending') return !done;
      if (filter === 'done') return done;
      return true;
    });
    if (!shuffledOrder) return base;
    const rank = new Map(shuffledOrder.map((id, idx) => [id, idx]));
    return [...base].sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
  }, [chunks, filter, shuffledOrder]);

  useEffect(() => {
    if (filtered.length === 0) {
      setCardIndex(0);
      setFlipped(false);
    } else if (cardIndex >= filtered.length) {
      setCardIndex(filtered.length - 1);
      setFlipped(false);
    }
  }, [filtered.length, cardIndex]);

  const currentCard = filtered[cardIndex] || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phrase.trim() || !meaning.trim()) return;
    setSaving(true);
    try {
      await onAddChunk({
        phrase: phrase.trim(),
        meaning: meaning.trim(),
        example: example.trim(),
        sourceRef: sourceRef.trim() || 'Inmersión diaria',
      });
      setPhrase('');
      setMeaning('');
      setExample('');
      setSourceRef('');
      setShowAddForm(false);
    } finally {
      setSaving(false);
    }
  };

  const handleShuffle = () => {
    const ids = filtered.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrder(ids);
    setCardIndex(0);
    setFlipped(false);
  };

  const goPrev = () => {
    if (filtered.length <= 1) return;
    setFlipped(false);
    setCardIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
  };

  const goNext = () => {
    if (filtered.length <= 1) return;
    setFlipped(false);
    setCardIndex((prev) => (prev + 1) % filtered.length);
  };

  const pendingBatch = chunks
    .filter((c) => !(c.review3d && c.review7d && c.review14d))
    .slice(0, 3);
  const batchPhrases = (pendingBatch.length > 0 ? pendingBatch : chunks.slice(0, 3)).map(
    (c) => c.phrase
  );

  return (
    <div className="thin-scroll h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="panel-enter mx-auto max-w-3xl space-y-5">
        {/* Header + Mastery Progress */}
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[200px] flex-1">
            <h2
              className="text-2xl font-semibold tracking-tight sm:text-3xl"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              Bitácora de Chunks
            </h2>
            <div className="mt-2 flex items-center gap-3">
              <div
                className="h-1.5 w-36 overflow-hidden rounded-full bg-[var(--surface-muted)] sm:w-44"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
                  style={{ width: `${masteryPct}%` }}
                />
              </div>
              <span className="text-xs text-[var(--text-muted)]">
                <strong className="font-semibold text-[var(--text)]">{completedAll}</strong> de{' '}
                {chunks.length} consolidados
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
          >
            {showAddForm ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cerrar</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nuevo chunk</span>
              </>
            )}
          </button>
        </header>

        {/* Collapsible Add Form */}
        {showAddForm && (
          <form
            onSubmit={handleSubmit}
            className="surface-card panel-enter grid grid-cols-1 gap-3 rounded-2xl p-4 sm:grid-cols-2"
          >
            <input
              required
              autoFocus
              maxLength={150}
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder="Chunk en inglés (ej.: in the aftermath of)"
              aria-label="Chunk en inglés"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
            />
            <input
              required
              maxLength={220}
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              placeholder="Significado (ej.: como consecuencia de)"
              aria-label="Significado en español"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
            />
            <input
              maxLength={480}
              value={example}
              onChange={(e) => setExample(e.target.value)}
              placeholder="Tu ejemplo real (Historia, Geopolítica o tu día)"
              aria-label="Ejemplo en inglés"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none sm:col-span-2"
            />
            <input
              maxLength={160}
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder="Fuente (ej.: video geopolítica, Murphy…)"
              aria-label="Fuente del chunk"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !phrase.trim() || !meaning.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saving ? 'Guardando…' : 'Guardar chunk'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Compact Controls Row: Filters + View Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'pending', label: 'Pendientes' },
                { id: 'done', label: 'Consolidados' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilter(f.id);
                  setCardIndex(0);
                  setFlipped(false);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  filter === f.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Modo de visualización"
            className="inline-flex items-center gap-0.5 rounded-full bg-[var(--surface-muted)] p-1"
          >
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                viewMode === 'cards'
                  ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tarjetas</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                viewMode === 'list'
                  ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lista</span>
            </button>
          </div>
        </div>

        {/* Empty State */}
        {filtered.length === 0 ? (
          <div className="surface-card rounded-3xl px-6 py-12 text-center">
            <p className="text-sm text-[var(--text-muted)]">
              {chunks.length === 0
                ? 'Todavía no agregaste chunks. Tocá «Nuevo chunk» para empezar tu bitácora.'
                : 'No hay chunks en este filtro.'}
            </p>
          </div>
        ) : viewMode === 'cards' && currentCard ? (
          /* Interactive Flashcard Mode */
          <div className="space-y-4">
            <div className="flip-stage">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setFlipped((prev) => !prev)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    setFlipped((prev) => !prev);
                  }
                }}
                aria-label={`Tarjeta de chunk: ${currentCard.phrase}. ${
                  flipped ? 'Mostrando significado y ejemplo. Tocá para volver al frente.' : 'Tocá para revelar significado y ejemplo.'
                }`}
                className={`flip-inner cursor-pointer rounded-3xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  flipped ? 'is-flipped' : ''
                }`}
              >
                {/* Front Face */}
                <div className="flip-face flip-face-front surface-card flex min-h-[260px] flex-col items-center justify-between rounded-3xl p-6 text-center sm:min-h-[280px] sm:p-8">
                  <div className="flex items-center gap-2">
                    {(['review3d', 'review7d', 'review14d'] as const).map((field) => {
                      const label = field === 'review3d' ? '3d' : field === 'review7d' ? '7d' : '14d';
                      const done = Boolean(currentCard[field]);
                      return (
                        <span
                          key={field}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            done
                              ? 'bg-[var(--success-soft)] text-[var(--success)]'
                              : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              done ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]/45'
                            }`}
                            aria-hidden="true"
                          />
                          {label}
                        </span>
                      );
                    })}
                  </div>

                  <p
                    className="my-6 text-2xl font-semibold tracking-tight text-[var(--accent-text)] sm:text-4xl"
                    style={{ fontFamily: 'var(--font-serif)' }}
                  >
                    {currentCard.phrase}
                  </p>

                  <p className="text-xs text-[var(--text-muted)]">
                    Tocá la tarjeta para revelar significado y ejemplo
                  </p>
                </div>

                {/* Back Face */}
                <div className="flip-face flip-face-back surface-card flex min-h-[260px] flex-col justify-between rounded-3xl bg-[var(--surface-tint)] p-6 sm:min-h-[280px] sm:p-8">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                      {currentCard.phrase}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteChunk(currentCard.id);
                      }}
                      title="Eliminar chunk"
                      aria-label={`Eliminar ${currentCard.phrase}`}
                      className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-[var(--surface)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="my-4 space-y-2.5 text-center">
                    <p className="text-xl font-semibold text-[var(--text)] sm:text-2xl">
                      {currentCard.meaning}
                    </p>
                    {currentCard.example && (
                      <p
                        className="mx-auto max-w-md text-sm italic leading-relaxed text-[var(--text-muted)] sm:text-base"
                        style={{ fontFamily: 'var(--font-serif)' }}
                      >
                        “{currentCard.example}”
                      </p>
                    )}
                    {currentCard.sourceRef && (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Fuente: {currentCard.sourceRef}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-3.5">
                    <div className="flex items-center gap-1.5">
                      {(['review3d', 'review7d', 'review14d'] as const).map((field) => {
                        const label = field === 'review3d' ? '3d' : field === 'review7d' ? '7d' : '14d';
                        const done = Boolean(currentCard[field]);
                        return (
                          <button
                            key={field}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onToggleReview(currentCard, field);
                            }}
                            aria-pressed={done}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                              done
                                ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
                            }`}
                          >
                            {done ? (
                              <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Square className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPracticeSpeaking([currentCard.phrase]);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--warm-text)] transition hover:bg-[var(--warm-soft)]"
                      >
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Speaking</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPracticeMission([currentCard.phrase]);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white transition hover:opacity-90"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Misión</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Navigation Bar */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={goPrev}
                disabled={filtered.length <= 1}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium transition hover:bg-[var(--surface-muted)] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Anterior</span>
              </button>

              <div className="flex items-center gap-2.5">
                <span
                  className="text-xs font-medium tabular-nums text-[var(--text-muted)]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {cardIndex + 1} / {filtered.length}
                </span>
                {filtered.length > 1 && (
                  <button
                    type="button"
                    onClick={handleShuffle}
                    title="Mezclar tarjetas"
                    aria-label="Mezclar tarjetas"
                    className="rounded-full p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={goNext}
                disabled={filtered.length <= 1}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium transition hover:bg-[var(--surface-muted)] disabled:opacity-40"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          /* Clean List View */
          <div className="space-y-3">
            {filtered.map((chunk) => (
              <article
                key={chunk.id}
                className="surface-card card-interactive rounded-2xl p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3
                        className="text-base font-semibold text-[var(--accent-text)]"
                        style={{ fontFamily: 'var(--font-serif)' }}
                      >
                        {chunk.phrase}
                      </h3>
                      <span className="text-xs text-[var(--text-muted)]">· {chunk.meaning}</span>
                    </div>
                    {chunk.example && (
                      <p className="mt-1 text-sm italic text-[var(--text)]">“{chunk.example}”</p>
                    )}
                    {chunk.sourceRef && (
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        {chunk.sourceRef}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['review3d', 'review7d', 'review14d'] as const).map((field) => {
                      const label = field === 'review3d' ? '3d' : field === 'review7d' ? '7d' : '14d';
                      const done = Boolean(chunk[field]);
                      return (
                        <button
                          key={field}
                          type="button"
                          onClick={() => onToggleReview(chunk, field)}
                          aria-pressed={done}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                            done
                              ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
                              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]'
                          }`}
                        >
                          {done ? (
                            <CheckSquare className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Square className="h-3 w-3" aria-hidden="true" />
                          )}
                          {label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => onPracticeSpeaking([chunk.phrase])}
                      title="Practicar en Speaking Studio"
                      aria-label={`Practicar ${chunk.phrase} en Speaking`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--warm-soft)] hover:text-[var(--warm-text)]"
                    >
                      <Mic className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPracticeMission([chunk.phrase])}
                      title="Crear misión con este chunk"
                      aria-label={`Crear misión con ${chunk.phrase}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
                    >
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteChunk(chunk.id)}
                      title="Eliminar chunk"
                      aria-label={`Eliminar ${chunk.phrase}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Quick Batch Practice Strip */}
        {chunks.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => onPracticeSpeaking(batchPhrases)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text)] transition hover:bg-[var(--surface-muted)]"
            >
              <Mic className="h-3.5 w-3.5 text-[var(--warm)]" aria-hidden="true" />
              <span>Grabar con {batchPhrases.length} pendientes</span>
            </button>
            <button
              type="button"
              onClick={() => onPracticeMission(batchPhrases)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-text)] transition hover:opacity-90"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Crear misión con {batchPhrases.length}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
