import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  MessageSquare,
  Mic,
  BookmarkCheck,
  KeyRound,
  Moon,
  Sun,
  Play,
  Pause,
  RotateCcw,
  LogOut,
  Menu,
  X,
  ExternalLink,
  Download,
  WifiOff,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  signInWithGoogle,
  signOutUser,
  getStandaloneUrl,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { clearAccessToken } from './services/googleAuth';
import type {
  NotebookSource,
  ChunkItem,
  ChatMessage,
  ChatMode,
  SpeakingSession,
  SeedPayload,
} from './types';
import { SourcesSidebar } from './components/SourcesSidebar';
import { TutorChat } from './components/TutorChat';
import { SpeakingStudio } from './components/SpeakingStudio';
import { ChunkTracker } from './components/ChunkTracker';
import { SettingsDialog } from './components/SettingsDialog';
import { AddSourceDialog } from './components/AddSourceDialog';
import { InstallIosDialog } from './components/InstallIosDialog';

type MainTab = 'chat' | 'speaking' | 'chunks';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');

const GEMINI_KEY_STORAGE = 'cuaderno_ingles_gemini_key';

function readStoredGeminiKey(): string {
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE)?.trim() || '';
  } catch {
    return '';
  }
}

function writeStoredGeminiKey(key: string, remember: boolean): void {
  try {
    if (key && remember) {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, key);
    } else {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    // Ignore storage restrictions (e.g. private browsing)
  }
}

function readInitialTab(): MainTab {
  if (typeof window === 'undefined') return 'chat';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'speaking' || param === 'chunks' || param === 'chat') return param;
  return 'chat';
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isWebkit = /WebKit/.test(ua);
  const isOther = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isWebkit && !isOther;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });

  const [hasServerGeminiKey, setHasServerGeminiKey] = useState(false);
  const [clientGeminiKey, setClientGeminiKey] = useState<string>(() => readStoredGeminiKey());
  const [keyRemembered, setKeyRemembered] = useState<boolean>(() => Boolean(readStoredGeminiKey()));

  const handleSaveClientKey = useCallback((key: string, remember: boolean) => {
    const clean = key.trim();
    setClientGeminiKey(clean);
    const shouldRemember = Boolean(clean && remember);
    writeStoredGeminiKey(clean, shouldRemember);
    setKeyRemembered(shouldRemember);
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addSourceOpen, setAddSourceOpen] = useState(false);
  const [mobileSourcesOpen, setMobileSourcesOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<MainTab>(readInitialTab);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(isStandaloneMode);
  const [installIosOpen, setInstallIosOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [folderUrl, setFolderUrl] = useState('');
  const [seedSources, setSeedSources] = useState<NotebookSource[]>([]);
  const [seedChunks, setSeedChunks] = useState<ChunkItem[]>([]);

  const [sources, setSources] = useState<NotebookSource[]>([]);
  const [chunks, setChunks] = useState<ChunkItem[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [speakingSessions, setSpeakingSessions] = useState<SpeakingSession[]>([]);
  const [lastInteractionId, setLastInteractionId] = useState<string | null>(null);

  const [sendingChat, setSendingChat] = useState(false);
  const [analyzingAudio, setAnalyzingAudio] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [speakingError, setSpeakingError] = useState<string | null>(null);

  const [prefillPrompt, setPrefillPrompt] = useState('');
  const [preselectedSpeakingChunks, setPreselectedSpeakingChunks] = useState<string[]>([]);

  // 30-min split timer (0..900s = Input, 900..1800s = Output)
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const seedingDoneRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => null);
      if (choice?.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIosSafari()) {
      setInstallIosOpen(true);
    }
  };

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((s) => (s < 1800 ? s + 1 : 1800));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Load health & initial public bibliography preview
  useEffect(() => {
    fetch(`${API_BASE}/api/health`)
      .then((r) => r.json())
      .then((d) => setHasServerGeminiKey(Boolean(d?.hasServerGeminiKey)))
      .catch(() => {});

    fetch(`${API_BASE}/api/seed`)
      .then((r) => r.json())
      .then((data: SeedPayload) => {
        if (data.folderUrl) setFolderUrl(data.folderUrl);
        const mappedSources: NotebookSource[] = (data.sources || []).map((s) => ({
          ...s,
          selected: Boolean(s.defaultSelected),
        }));
        setSeedSources(mappedSources);
        setSeedChunks(data.starterChunks || []);
      })
      .catch(() => {});
  }, []);

  const seedUserWorkspaceIfEmpty = useCallback(async (uid: string) => {
    if (seedingDoneRef.current === uid) return;
    seedingDoneRef.current = uid;
    try {
      const currentUser = auth.currentUser;
      const headers: Record<string, string> = {};
      if (currentUser) {
        const idToken = await currentUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }
      const seedResp = await fetch(`${API_BASE}/api/seed`, { headers });
      const data = (await seedResp.json()) as SeedPayload;
      if (data.folderUrl) setFolderUrl(data.folderUrl);
      const now = Date.now();

      const srcSnap = await getDocs(query(collection(db, 'sources'), where('ownerId', '==', uid)));
      if (srcSnap.empty && data.sources?.length) {
        const batch = writeBatch(db);
        for (const s of data.sources) {
          const ref = doc(db, 'sources', `${uid}_${s.id}`);
          batch.set(ref, {
            ownerId: uid,
            title: s.title,
            category: s.category,
            categoryLabel: s.categoryLabel,
            driveUrl: s.driveUrl || '',
            mimeType: s.mimeType || '',
            excerpt: (s.excerpt || '').slice(0, 480),
            contentText: (s.contentText || '').slice(0, 19500),
            selected: Boolean(s.defaultSelected),
            createdAt: now,
            updatedAt: now,
          });
        }
        await batch.commit();
      }

      const chunkSnap = await getDocs(query(collection(db, 'chunks'), where('ownerId', '==', uid)));
      if (chunkSnap.empty && data.starterChunks?.length) {
        const batch = writeBatch(db);
        for (const c of data.starterChunks) {
          const ref = doc(db, 'chunks', `${uid}_${c.id}`);
          batch.set(ref, {
            ownerId: uid,
            phrase: c.phrase,
            meaning: c.meaning,
            example: c.example || '',
            sourceRef: c.sourceRef || '',
            review3d: Boolean(c.review3d),
            review7d: Boolean(c.review7d),
            review14d: Boolean(c.review14d),
            createdAt: now,
            updatedAt: now,
          });
        }
        await batch.commit();
      }
    } catch (err) {
      console.error('Seed check error:', err);
    }
  }, []);

  // Auth state + strictly scoped Firestore listeners
  useEffect(() => {
    const unsubs: Unsubscribe[] = [];
    const clearListeners = () => {
      while (unsubs.length) unsubs.pop()?.();
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      clearListeners();
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        clearAccessToken();
        setSources([]);
        setChunks([]);
        setMessages([]);
        setSpeakingSessions([]);
        setLastInteractionId(null);
        return;
      }

      setAuthNotice(null);
      void seedUserWorkspaceIfEmpty(currentUser.uid);

      unsubs.push(
        onSnapshot(
          query(collection(db, 'sources'), where('ownerId', '==', currentUser.uid)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as NotebookSource));
            list.sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
            setSources(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'sources')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'chunks'), where('ownerId', '==', currentUser.uid)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChunkItem));
            list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            setChunks(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'chunks')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'messages'), where('ownerId', '==', currentUser.uid)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChatMessage));
            list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
            setMessages(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'speakingSessions'), where('ownerId', '==', currentUser.uid)),
          (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as SpeakingSession));
            list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            setSpeakingSessions(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'speakingSessions')
        )
      );
    });

    return () => {
      clearListeners();
      unsubAuth();
    };
  }, [seedUserWorkspaceIfEmpty]);

  const displayedSources = user && sources.length > 0 ? sources : seedSources;
  const displayedChunks = user && chunks.length > 0 ? chunks : seedChunks;

  const selectedSources = useMemo(
    () => displayedSources.filter((s) => s.selected),
    [displayedSources]
  );

  const ensureSignedIn = async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    try {
      const cred = await signInWithGoogle();
      return cred?.user || null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('popup-blocked') ||
        msg.includes('popup-closed-by-user') ||
        msg.includes('cancelled-popup-request') ||
        msg.includes('unauthorized-domain')
      ) {
        setAuthNotice('El navegador bloqueó la ventana de inicio de sesión. Abrí la app en una pestaña independiente para iniciar sesión.');
      } else {
        setAuthNotice(`No se pudo iniciar sesión: ${msg}`);
      }
      return null;
    }
  };

  const handleToggleSource = async (source: NotebookSource) => {
    const u = await ensureSignedIn();
    if (!u) return;
    if (sources.length === 0) {
      await seedUserWorkspaceIfEmpty(u.uid);
      return;
    }
    try {
      await updateDoc(doc(db, 'sources', source.id), {
        selected: !source.selected,
        updatedAt: Date.now(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sources/${source.id}`);
    }
  };

  const handleSelectCoreOnly = async () => {
    const u = await ensureSignedIn();
    if (!u || sources.length === 0) return;
    const batch = writeBatch(db);
    const now = Date.now();
    for (const s of sources) {
      const shouldSelect = Boolean(s.contentText && s.contentText.length > 0);
      if (s.selected !== shouldSelect) {
        batch.update(doc(db, 'sources', s.id), { selected: shouldSelect, updatedAt: now });
      }
    }
    await batch.commit();
  };

  const handleAddSource = async (payload: {
    title: string;
    category: string;
    driveUrl: string;
    contentText: string;
  }) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const catLabels: Record<string, string> = {
      '01': 'Libros y Manuales',
      '02': 'Vocabulario y Exámenes',
      '03': 'Apuntes e Infografías',
      '04': 'Planes y Ejercicios',
      '05': 'Audio y Tareas',
    };
    const now = Date.now();
    try {
      await addDoc(collection(db, 'sources'), {
        ownerId: u.uid,
        title: payload.title,
        category: payload.category,
        categoryLabel: catLabels[payload.category] || 'Nota personal',
        driveUrl: payload.driveUrl,
        mimeType: 'text/plain',
        excerpt: payload.contentText.slice(0, 240) || payload.title,
        contentText: payload.contentText,
        selected: true,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'sources');
    }
  };

  const handleAddChunk = async (payload: {
    phrase: string;
    meaning: string;
    example: string;
    sourceRef: string;
  }) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const now = Date.now();
    try {
      await addDoc(collection(db, 'chunks'), {
        ownerId: u.uid,
        phrase: payload.phrase,
        meaning: payload.meaning,
        example: payload.example,
        sourceRef: payload.sourceRef,
        review3d: false,
        review7d: false,
        review14d: false,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'chunks');
    }
  };

  const handleToggleChunkReview = async (
    chunk: ChunkItem,
    field: 'review3d' | 'review7d' | 'review14d'
  ) => {
    const u = await ensureSignedIn();
    if (!u) return;
    if (chunks.length === 0) return;
    try {
      await updateDoc(doc(db, 'chunks', chunk.id), {
        [field]: !chunk[field],
        updatedAt: Date.now(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chunks/${chunk.id}`);
    }
  };

  const handleDeleteChunk = async (id: string) => {
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await deleteDoc(doc(db, 'chunks', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `chunks/${id}`);
    }
  };

  const handleSendChat = async (text: string, mode: ChatMode) => {
    setChatError(null);
    const u = await ensureSignedIn();
    if (!u) return;
    if (!hasServerGeminiKey && !clientGeminiKey) {
      setSettingsOpen(true);
      setChatError('Agregá tu clave de Gemini API en Configuración para enviar mensajes.');
      return;
    }

    setSendingChat(true);
    try {
      const idToken = await u.getIdToken();
      await addDoc(collection(db, 'messages'), {
        ownerId: u.uid,
        role: 'user',
        content: text,
        mode,
        citedSources: [],
        createdAt: Date.now(),
      });

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      };
      if (clientGeminiKey) headers['x-gemini-api-key'] = clientGeminiKey;

      const resp = await fetch(`${API_BASE}/api/gemini/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: text,
          mode,
          previousInteractionId: lastInteractionId,
          selectedSources: selectedSources.map((s) => ({
            title: s.title,
            excerpt: s.excerpt || '',
            contentText: s.contentText || '',
          })),
          activeChunks: displayedChunks.slice(0, 15).map((c) => ({
            phrase: c.phrase,
            meaning: c.meaning,
            example: c.example || '',
          })),
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        if (data?.error === 'GEMINI_KEY_MISSING') setSettingsOpen(true);
        throw new Error(data?.message || 'Error al consultar el tutor.');
      }

      if (data.interactionId) setLastInteractionId(data.interactionId);
      await addDoc(collection(db, 'messages'), {
        ownerId: u.uid,
        role: 'assistant',
        content: String(data.reply || '').slice(0, 20000),
        mode,
        interactionId: String(data.interactionId || '').slice(0, 200),
        citedSources: Array.isArray(data.citedSources) ? data.citedSources.slice(0, 20) : [],
        createdAt: Date.now(),
      });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : String(err));
    } finally {
      setSendingChat(false);
    }
  };

  const handleAnalyzeSpeaking = async (payload: {
    audioBase64: string;
    mimeType: string;
    durationSec: number;
    targetChunks: string[];
    topicHint: string;
  }): Promise<SpeakingSession | null> => {
    setSpeakingError(null);
    const u = await ensureSignedIn();
    if (!u) return null;
    if (!hasServerGeminiKey && !clientGeminiKey) {
      setSettingsOpen(true);
      setSpeakingError('Agregá tu clave de Gemini API en Configuración para analizar tu audio.');
      return null;
    }

    setAnalyzingAudio(true);
    try {
      const idToken = await u.getIdToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      };
      if (clientGeminiKey) headers['x-gemini-api-key'] = clientGeminiKey;

      const resp = await fetch(`${API_BASE}/api/speaking/analyze`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...payload,
          selectedSources: selectedSources.map((s) => ({
            title: s.title,
            excerpt: s.excerpt || '',
            contentText: s.contentText || '',
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (data?.error === 'GEMINI_KEY_MISSING') setSettingsOpen(true);
        throw new Error(data?.message || 'No se pudo analizar el audio.');
      }

      const now = Date.now();
      const docRef = await addDoc(collection(db, 'speakingSessions'), {
        ownerId: u.uid,
        durationSec: Number(data.durationSec || payload.durationSec || 0),
        targetChunks: Array.isArray(data.targetChunks) ? data.targetChunks : payload.targetChunks,
        topicHint: String(data.topicHint || payload.topicHint || '').slice(0, 290),
        transcript: String(data.transcript || '').slice(0, 11800),
        feedbackMarkdown: String(data.feedbackMarkdown || '').slice(0, 14800),
        b1Upgrade: String(data.b1Upgrade || '').slice(0, 9800),
        followUpQuestion: String(data.followUpQuestion || '').slice(0, 580),
        errorsDetected: Array.isArray(data.errorsDetected) ? data.errorsDetected : [],
        createdAt: now,
      });

      return {
        id: docRef.id,
        ownerId: u.uid,
        ...data,
        createdAt: now,
      } as SpeakingSession;
    } catch (err) {
      setSpeakingError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setAnalyzingAudio(false);
    }
  };

  const handleDeleteSpeakingSession = async (id: string) => {
    const u = await ensureSignedIn();
    if (!u) return;
    await deleteDoc(doc(db, 'speakingSessions', id));
  };

  const handleNewThread = () => {
    setLastInteractionId(null);
    setChatError(null);
  };

  const geminiReady = hasServerGeminiKey || Boolean(clientGeminiKey);
  const timerPhase = timerSeconds < 900 ? 'Input (15m)' : 'Output (15m)';
  const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileSourcesOpen(true)}
            aria-label="Abrir lista de fuentes"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <h1
              className="text-base font-bold leading-tight tracking-tight sm:text-lg"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              Cuaderno de Inglés · A2 → B1
            </h1>
            <p className="hidden text-[11px] text-[var(--text-muted)] sm:block">
              Historia · Historia Militar · Geopolítica · Astropolítica
            </p>
          </div>
        </div>

        {/* 30-min Routine Split Timer */}
        <div className="hidden items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1 md:flex">
          <span
            className={`text-[11px] font-semibold ${
              timerSeconds < 900 ? 'text-[var(--accent-text)]' : 'text-[var(--success)]'
            }`}
          >
            {timerPhase}
          </span>
          <span
            className="text-xs font-semibold tabular-nums"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {formatClock(timerSeconds)} / 30:00
          </span>
          <button
            type="button"
            onClick={() => setTimerRunning((r) => !r)}
            aria-label={timerRunning ? 'Pausar temporizador' : 'Iniciar temporizador'}
            className="rounded-full p-1 hover:bg-[var(--surface-muted)]"
          >
            {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setTimerRunning(false);
              setTimerSeconds(0);
            }}
            aria-label="Reiniciar temporizador"
            className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {!isInstalled && (deferredPrompt || isIosSafari()) && (
            <button
              type="button"
              onClick={handleInstallClick}
              aria-label="Instalar aplicación"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-text)] transition hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Instalar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium transition hover:bg-[var(--surface-muted)]"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                geminiReady ? 'bg-[var(--success)]' : 'bg-[var(--warning)]'
              }`}
              aria-hidden="true"
            />
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Gemini</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            aria-label={theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>

          {authReady && (
            user ? (
              <div className="flex items-center gap-1.5">
                {user.photoURL && (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Usuario'}
                    className="h-7 w-7 rounded-full border border-[var(--border)]"
                  />
                )}
                <button
                  type="button"
                  onClick={() => signOutUser()}
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                  className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={ensureSignedIn}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] shadow-sm transition hover:bg-[var(--surface-muted)]"
              >
                <svg viewBox="0 0 48 48" className="h-4 w-4 shrink-0" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>Entrar</span>
              </button>
            )
          )}
        </div>
      </header>

      {!isOnline && (
        <div
          role="status"
          className="flex items-center gap-2 border-b border-[var(--warning)]/30 bg-[var(--warning-soft)] px-4 py-1.5 text-xs text-[var(--warning)]"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Sin conexión — podés consultar tus notas y usar el temporizador; el tutor y Speaking necesitan internet.
          </span>
        </div>
      )}

      {authNotice && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--warning)]/30 bg-[var(--warning-soft)] px-4 py-2 text-xs text-[var(--warning)]"
        >
          <span>{authNotice}</span>
          {(isEmbedded || authNotice.includes('bloqueó')) && (
            <a
              href={getStandaloneUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              Abrir en navegador para iniciar sesión
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {/* Main Split Layout */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Sources Sidebar */}
        <div className="hidden w-[300px] shrink-0 lg:block xl:w-[330px]">
          <SourcesSidebar
            sources={displayedSources}
            folderUrl={folderUrl}
            onToggleSource={handleToggleSource}
            onSelectCoreOnly={handleSelectCoreOnly}
            onOpenAddDialog={() => setAddSourceOpen(true)}
          />
        </div>

        {/* Mobile Sources Drawer */}
        {mobileSourcesOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/45"
              onClick={() => setMobileSourcesOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex h-full w-[86vw] max-w-[330px] flex-col bg-[var(--surface)] shadow-xl">
              <div className="flex items-center justify-end border-b border-[var(--border)] px-3 py-2">
                <button
                  type="button"
                  onClick={() => setMobileSourcesOpen(false)}
                  aria-label="Cerrar fuentes"
                  className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="min-h-0 flex-1">
                <SourcesSidebar
                  sources={displayedSources}
                  folderUrl={folderUrl}
                  onToggleSource={handleToggleSource}
                  onSelectCoreOnly={handleSelectCoreOnly}
                  onOpenAddDialog={() => {
                    setMobileSourcesOpen(false);
                    setAddSourceOpen(true);
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Center Workspace */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <nav
            aria-label="Secciones del cuaderno"
            className="flex shrink-0 items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2 sm:px-5"
          >
            {[
              { id: 'chat' as MainTab, label: 'Tutor Gemini', icon: <MessageSquare className="h-4 w-4" aria-hidden="true" /> },
              { id: 'speaking' as MainTab, label: 'Speaking (Audio)', icon: <Mic className="h-4 w-4" aria-hidden="true" /> },
              { id: 'chunks' as MainTab, label: `Chunks (${displayedChunks.length})`, icon: <BookmarkCheck className="h-4 w-4" aria-hidden="true" /> },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="min-h-0 flex-1 overflow-hidden">
            {activeTab === 'chat' && (
              <TutorChat
                messages={messages}
                activeSourceCount={selectedSources.length}
                sending={sendingChat}
                prefillPrompt={prefillPrompt}
                onPrefillConsumed={() => setPrefillPrompt('')}
                onSend={handleSendChat}
                onNewThread={handleNewThread}
                errorBanner={chatError}
              />
            )}

            {activeTab === 'speaking' && (
              <SpeakingStudio
                chunks={displayedChunks}
                sessions={speakingSessions}
                analyzing={analyzingAudio}
                preselectedChunks={preselectedSpeakingChunks}
                onAnalyzeAudio={handleAnalyzeSpeaking}
                onDeleteSession={handleDeleteSpeakingSession}
                errorBanner={speakingError}
              />
            )}

            {activeTab === 'chunks' && (
              <ChunkTracker
                chunks={displayedChunks}
                onAddChunk={handleAddChunk}
                onToggleReview={handleToggleChunkReview}
                onDeleteChunk={handleDeleteChunk}
                onPracticeSpeaking={(phrases) => {
                  setPreselectedSpeakingChunks(phrases);
                  setActiveTab('speaking');
                }}
                onPracticeMission={(phrases) => {
                  setPrefillPrompt(
                    `Armá una mini-misión dinámica de 5 minutos (estilo Crisis Room o análisis histórico) reutilizando estos chunks: ${phrases.map((p) => `"${p}"`).join(', ')} junto con al menos 2 conectores de mi Infografía de Conectores Textuales. Incluí 1 frase con error escondido de was/acción, some/any o them.`
                  );
                  setActiveTab('chat');
                }}
              />
            )}
          </div>
        </main>
      </div>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        hasServerGeminiKey={hasServerGeminiKey}
        clientGeminiKey={clientGeminiKey}
        isKeyRemembered={keyRemembered}
        onSaveClientKey={handleSaveClientKey}
        driveFolderUrl={folderUrl}
      />

      <AddSourceDialog
        open={addSourceOpen}
        onClose={() => setAddSourceOpen(false)}
        onAdd={handleAddSource}
      />

      <InstallIosDialog
        open={installIosOpen}
        onClose={() => setInstallIosOpen(false)}
      />
    </div>
  );
}
