import React, { useEffect, useRef } from 'react';
import { Share, PlusSquare, X, Smartphone } from 'lucide-react';

interface InstallIosDialogProps {
  open: boolean;
  onClose: () => void;
}

export function InstallIosDialog({ open, onClose }: InstallIosDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      id="install-ios-dialog"
      aria-labelledby="install-ios-title"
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
            id="install-ios-title"
            className="flex items-center gap-2 text-lg font-semibold"
            style={{ fontFamily: 'var(--font-serif)' }}
          >
            <Smartphone className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            Instalar en iPhone / iPad
          </h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar instrucciones"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <ol className="mt-4 space-y-3 text-sm text-[var(--text)]">
          <li className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
            <Share className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <span>
              <strong>1.</strong> Tocá el botón <strong>Compartir</strong> en la barra de Safari.
            </span>
          </li>
          <li className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
            <PlusSquare className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <span>
              <strong>2.</strong> Elegí <strong>Agregar a pantalla de inicio</strong> y confirmá tocando <strong>Agregar</strong>.
            </span>
          </li>
        </ol>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
          >
            Entendido
          </button>
        </div>
      </div>
    </dialog>
  );
}
