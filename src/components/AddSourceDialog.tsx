import React, { useEffect, useRef, useState } from 'react';
import { BookPlus, X } from 'lucide-react';

interface AddSourceDialogProps {
  open: boolean;
  onClose: () => void;
  onAdd: (payload: {
    title: string;
    category: string;
    driveUrl: string;
    contentText: string;
  }) => Promise<void>;
}

export function AddSourceDialog({ open, onClose, onAdd }: AddSourceDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('03');
  const [driveUrl, setDriveUrl] = useState('');
  const [contentText, setContentText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onAdd({
        title: title.trim(),
        category,
        driveUrl: driveUrl.trim(),
        contentText: contentText.trim(),
      });
      setTitle('');
      setDriveUrl('');
      setContentText('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={ref}
      id="add-source-dialog"
      aria-labelledby="add-source-title"
      onClose={onClose}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const outside =
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom;
        if (outside) onClose();
      }}
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
          <h1
            id="add-source-title"
            className="flex items-center gap-2 text-lg font-semibold"
            style={{ fontFamily: 'var(--font-serif)' }}
          >
            <BookPlus className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            Agregar nota o fuente al cuaderno
          </h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label htmlFor="src-title" className="block text-sm font-medium">
              Título
            </label>
            <input
              id="src-title"
              required
              autoFocus
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej.: Artículo sobre la Guerra Fría (BBC History)"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="src-cat" className="block text-sm font-medium">
                Categoría
              </label>
              <select
                id="src-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="01">01 · Libros y Manuales</option>
                <option value="02">02 · Vocabulario y Exámenes</option>
                <option value="03">03 · Apuntes e Infografías</option>
                <option value="04">04 · Planes y Ejercicios</option>
                <option value="05">05 · Audio y Tareas</option>
              </select>
            </div>
            <div>
              <label htmlFor="src-url" className="block text-sm font-medium">
                Enlace (opcional)
              </label>
              <input
                id="src-url"
                type="url"
                maxLength={500}
                value={driveUrl}
                onChange={(e) => setDriveUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="src-text" className="block text-sm font-medium">
              Texto o apunte (lo usa el tutor para citar y armar ejercicios)
            </label>
            <textarea
              id="src-text"
              rows={5}
              maxLength={19000}
              value={contentText}
              onChange={(e) => setContentText(e.target.value)}
              placeholder="Pegá acá el fragmento del texto, vocabulario o apuntes de clase..."
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-muted)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Guardar fuente'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
