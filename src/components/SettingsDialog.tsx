import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, X, CheckCircle2, AlertCircle, ExternalLink } from 'lucide-react';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  hasServerGeminiKey: boolean;
  clientGeminiKey: string;
  isKeyRemembered: boolean;
  onSaveClientKey: (key: string, remember: boolean) => void;
  driveFolderUrl: string;
}

export function SettingsDialog({
  open,
  onClose,
  hasServerGeminiKey,
  clientGeminiKey,
  isKeyRemembered,
  onSaveClientKey,
  driveFolderUrl,
}: SettingsDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(clientGeminiKey);
  const [remember, setRemember] = useState<boolean>(() =>
    clientGeminiKey ? isKeyRemembered : true
  );

  useEffect(() => {
    setDraft(clientGeminiKey);
    setRemember(clientGeminiKey ? isKeyRemembered : true);
  }, [clientGeminiKey, isKeyRemembered, open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveClientKey(draft.trim(), remember);
    onClose();
  };

  return (
    <dialog
      ref={ref}
      id="settings-dialog"
      aria-labelledby="settings-title"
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
          <div>
            <h1
              id="settings-title"
              className="flex items-center gap-2 text-lg font-semibold"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              <KeyRound className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
              Configuración del Tutor y Clave de Gemini
            </h1>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Conectá tu clave de Gemini API para activar el chat pedagógico y el análisis de audios de speaking.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {hasServerGeminiKey ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-3 text-sm text-[var(--success)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium">Clave configurada de forma segura en el servidor</p>
                <p className="mt-0.5 text-xs opacity-90">
                  No necesitás pegarla acá; ya está activa para todas tus sesiones.
                </p>
              </div>
            </div>
          ) : clientGeminiKey && isKeyRemembered ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-3 text-sm text-[var(--success)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium">Clave guardada en este dispositivo</p>
                <p className="mt-0.5 text-xs opacity-90">
                  Está guardada solo en el almacenamiento local de este navegador, nunca se sube al servidor ni a GitHub, y podés borrarla cuando quieras.
                </p>
              </div>
            </div>
          ) : clientGeminiKey ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-3 text-sm text-[var(--success)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium">Clave activa solo para esta sesión</p>
                <p className="mt-0.5 text-xs opacity-90">
                  Se borrará automáticamente al cerrar o recargar la página.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-soft)] p-3 text-sm text-[var(--warning)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium">Configurá tu clave de Gemini API</p>
                <p className="mt-0.5 text-xs opacity-90">
                  Pegá tu clave abajo para activar el tutor y el análisis de audio. Si activás «Recordar clave en este dispositivo», no tendrás que volver a pegarla cada vez que abras el cuaderno.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label htmlFor="gemini-key-input" className="block text-sm font-medium">
                Gemini API Key (opcional si ya está en el servidor)
              </label>
              <input
                id="gemini-key-input"
                type="password"
                autoComplete="off"
                autoFocus
                placeholder="Tu clave de Gemini API"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm font-mono focus:border-[var(--accent)] focus:outline-none"
              />
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Obtener una clave gratuita en Google AI Studio
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>

            <label
              htmlFor="remember-gemini-key"
              className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs"
            >
              <input
                id="remember-gemini-key"
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
              />
              <span>
                <span className="block font-medium text-[var(--text)]">
                  Recordar clave en este dispositivo
                </span>
                <span className="mt-0.5 block text-[var(--text-muted)]">
                  Se guarda solo en el almacenamiento local de este navegador (nunca se sube al servidor ni a GitHub). Usalo solo en tus dispositivos personales.
                </span>
              </span>
            </label>

            {driveFolderUrl && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-muted)]">
                <p className="font-medium text-[var(--text)]">Carpeta vinculada: INGLES</p>
                <a
                  href={driveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                >
                  Abrir bibliografía en Google Drive
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              {(clientGeminiKey || isKeyRemembered) && (
                <button
                  type="button"
                  onClick={() => {
                    onSaveClientKey('', false);
                    setDraft('');
                    setRemember(true);
                  }}
                  className="mr-auto rounded-lg px-3 py-2 text-xs font-medium text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"
                >
                  {isKeyRemembered ? 'Borrar clave guardada' : 'Quitar clave'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium transition hover:bg-[var(--surface-muted)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
              >
                Guardar
              </button>
            </div>
          </form>
        </div>
      </div>
    </dialog>
  );
}
