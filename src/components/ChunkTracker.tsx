import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Mic,
  MessageSquare,
  CheckSquare,
  Square,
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
    } finally {
      setSaving(false);
    }
  };

  const completedAll = chunks.filter((c) => c.review3d && c.review7d && c.review14d).length;

  return (
    <div className="thin-scroll h-full overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              className="text-2xl font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              Bitácora de Chunks · Repaso 3 / 7 / 14 días
            </h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Cazá solo 2 o 3 bloques naturales por día y reciclalos hasta que salgan automáticos.{' '}
              <span className="font-medium text-[var(--text)]">
                {completedAll} de {chunks.length} consolidados.
              </span>
            </p>
          </div>
          {chunks.length > 0 && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onPracticeSpeaking(chunks.slice(0, 3).map((c) => c.phrase))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
              >
                <Mic className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
                Grabar con estos
              </button>
              <button
                type="button"
                onClick={() => onPracticeMission(chunks.slice(0, 3).map((c) => c.phrase))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                Crear misión
              </button>
            </div>
          )}
        </header>

        {/* Add Chunk Form */}
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-2"
        >
          <input
            required
            maxLength={150}
            value={phrase}
            onChange={(e) => setPhrase(e.target.value)}
            placeholder="Chunk en inglés (ej.: in the aftermath of)"
            aria-label="Chunk en inglés"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
          />
          <input
            required
            maxLength={220}
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
            placeholder="Significado (ej.: como consecuencia de)"
            aria-label="Significado en español"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
          />
          <input
            maxLength={480}
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Tu ejemplo real (Historia, Geopolítica o tu día)"
            aria-label="Ejemplo en inglés"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none sm:col-span-2"
          />
          <input
            maxLength={160}
            value={sourceRef}
            onChange={(e) => setSourceRef(e.target.value)}
            placeholder="Fuente (ej.: video geopolítica, Murphy...)"
            aria-label="Fuente del chunk"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving || !phrase.trim() || !meaning.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {saving ? 'Guardando…' : 'Agregar chunk'}
          </button>
        </form>

        {/* Chunk List */}
        <div className="space-y-2.5">
          {chunks.map((chunk) => (
            <article
              key={chunk.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition hover:border-[var(--accent)]/40"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h3 className="text-base font-semibold text-[var(--accent-text)]">
                      {chunk.phrase}
                    </h3>
                    <span className="text-sm text-[var(--text-muted)]">· {chunk.meaning}</span>
                  </div>
                  {chunk.example && (
                    <p className="mt-1 text-sm italic text-[var(--text)]">“{chunk.example}”</p>
                  )}
                  {chunk.sourceRef && (
                    <p className="mt-1 text-xs text-[var(--text-muted)]">Fuente: {chunk.sourceRef}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(['review3d', 'review7d', 'review14d'] as const).map((field) => {
                    const label = field === 'review3d' ? '3d' : field === 'review7d' ? '7d' : '14d';
                    const done = Boolean(chunk[field]);
                    return (
                      <button
                        key={field}
                        type="button"
                        onClick={() => onToggleReview(chunk, field)}
                        aria-pressed={done}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          done
                            ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]'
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

                  <button
                    type="button"
                    onClick={() => onPracticeSpeaking([chunk.phrase])}
                    title="Practicar en Speaking Studio"
                    aria-label={`Practicar ${chunk.phrase} en Speaking`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                  >
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteChunk(chunk.id)}
                    title="Eliminar chunk"
                    aria-label={`Eliminar ${chunk.phrase}`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
