import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Search,
  ExternalLink,
  Plus,
  CheckSquare,
  Square,
  FileText,
  Headphones,
  GraduationCap,
  Layers,
} from 'lucide-react';
import type { NotebookSource } from '../types';

interface SourcesSidebarProps {
  sources: NotebookSource[];
  folderUrl: string;
  onToggleSource: (source: NotebookSource) => void;
  onSelectCoreOnly: () => void;
  onOpenAddDialog: () => void;
}

const CATEGORIES = [
  { id: 'all', label: 'Todos' },
  { id: '00', label: '00 Guía' },
  { id: '01', label: '01 Libros' },
  { id: '02', label: '02 Vocab' },
  { id: '03', label: '03 Apuntes' },
  { id: '04', label: '04 Planes' },
  { id: '05', label: '05 Audio' },
];

function categoryIcon(cat: string) {
  switch (cat) {
    case '01':
      return <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />;
    case '02':
      return <GraduationCap className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" aria-hidden="true" />;
    case '05':
      return <Headphones className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" aria-hidden="true" />;
    case '00':
      return <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />;
    default:
      return <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />;
  }
}

export function SourcesSidebar({
  sources,
  folderUrl,
  onToggleSource,
  onSelectCoreOnly,
  onOpenAddDialog,
}: SourcesSidebarProps) {
  const [activeCat, setActiveCat] = useState('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sources.filter((s) => {
      if (activeCat !== 'all' && s.category !== activeCat) return false;
      if (q && !s.title.toLowerCase().includes(q) && !(s.excerpt || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [sources, activeCat, query]);

  const selectedCount = useMemo(() => sources.filter((s) => s.selected).length, [sources]);

  return (
    <aside
      aria-label="Fuentes del cuaderno"
      className="flex h-full flex-col border-r border-[var(--border)] bg-[var(--surface)]"
    >
      <div className="border-b border-[var(--border)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2
              className="text-base font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              Fuentes · INGLES
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {selectedCount} de {sources.length} activas en el tutor
            </p>
          </div>
          <div className="flex items-center gap-1">
            {folderUrl && (
              <a
                href={folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir carpeta INGLES en Google Drive"
                className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={onOpenAddDialog}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-text)] transition hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nota
            </button>
          </div>
        </div>

        <div className="relative mt-3">
          <Search
            className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar libro, apunte o tema..."
            aria-label="Buscar fuentes"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] py-1.5 pl-8 pr-3 text-xs focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div className="thin-scroll mt-2.5 flex gap-1 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCat(cat.id)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                activeCat === cat.id
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>Mostrando {filtered.length}</span>
          <button
            type="button"
            onClick={onSelectCoreOnly}
            className="font-medium text-[var(--accent)] hover:underline"
          >
            Activar esenciales
          </button>
        </div>
      </div>

      <ul className="thin-scroll flex-1 space-y-1 overflow-y-auto p-2.5">
        {filtered.length === 0 ? (
          <li className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
            No se encontraron fuentes con ese filtro.
          </li>
        ) : (
          filtered.map((source) => (
            <li
              key={source.id}
              className={`group rounded-xl border p-2.5 transition ${
                source.selected
                  ? 'border-[var(--accent)]/40 bg-[var(--surface-tint)]'
                  : 'border-transparent hover:border-[var(--border)] hover:bg-[var(--surface-muted)]/60'
              }`}
            >
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => onToggleSource(source)}
                  aria-label={`${source.selected ? 'Desactivar' : 'Activar'} ${source.title}`}
                  className="mt-0.5 shrink-0 text-[var(--accent)]"
                >
                  {source.selected ? (
                    <CheckSquare className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Square className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleSource(source)}
                    className="flex w-full items-start gap-1.5 text-left"
                  >
                    {categoryIcon(source.category)}
                    <span className="line-clamp-2 text-xs font-medium leading-snug text-[var(--text)]">
                      {source.title}
                    </span>
                  </button>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
                    <span className="truncate">
                      {source.category} · {source.categoryLabel || 'Fuente'}
                      {source.contentText ? ' · Texto listo' : ''}
                    </span>
                    {source.driveUrl && (
                      <a
                        href={source.driveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir en Google Drive"
                        className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--accent)]"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </li>
          ))
        )}
      </ul>
    </aside>
  );
}
