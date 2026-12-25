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
  const [sourcesDrawerOpen, setSourcesDrawerOpen] = useState(false);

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
    if (!sourcesDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSourcesDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sourcesDrawerOpen]);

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
            review3d: Boolean(c.review3d),
            review7d: Boolean(c.review7d),
            review14d: Boolean(c.review14d),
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
  const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
  const navItems: Array<{ id: MainTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'chat', label: 'Tutor', icon: <MessageSquare className="h-4 w-4" aria-hidden="true" /> },
    { id: 'speaking', label: 'Speaking', icon: <Mic className="h-4 w-4" aria-hidden="true" /> },
    {
      id: 'chunks',
      label: 'Chunks',
      icon: <BookmarkCheck className="h-4 w-4" aria-hidden="true" />,
      badge: displayedChunks.length,
    },
  ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Single Unified Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/90 px-3 backdrop-blur-md sm:px-5">
        {/* Left: Compact Editorial Wordmark */}
        <div className="flex min-w-0 items-center gap-2">
          <h1
            className="truncate text-base font-bold tracking-tight sm:text-lg"
            style={{ fontFamily: 'var(--font-serif)' }}
          >
            Cuaderno <span className="font-normal text-[var(--text-muted)]">· A2→B1</span>
          </h1>
        </div>

        {/* Center: Desktop Segmented Pill Navigation */}
        <nav
          aria-label="Secciones del cuaderno"
          className="hidden items-center gap-0.5 rounded-full bg-[var(--surface-muted)] p-1 md:flex"
        >
          {navItems.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'bg-[var(--border)]/70 text-[var(--text-muted)]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Minimal Utility Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Compact 30m Timer Pill */}
          <div className="hidden items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 lg:inline-flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                timerSeconds < 900 ? 'bg-[var(--accent)]' : 'bg-[var(--success)]'
              }`}
              title={timerSeconds < 900 ? 'Fase 1: Input (15m)' : 'Fase 2: Output (15m)'}
              aria-hidden="true"
            />
            <span
              className="text-xs font-medium tabular-nums"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {formatClock(timerSeconds)}
            </span>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              aria-label={timerRunning ? 'Pausar temporizador' : 'Iniciar temporizador'}
              className="rounded-full p-0.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
            {timerSeconds > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerSeconds(0);
                }}
                aria-label="Reiniciar temporizador"
                className="rounded-full p-0.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Fuentes Drawer Toggle */}
          <button
            type="button"
            onClick={() => setSourcesDrawerOpen(true)}
            aria-label={`Abrir fuentes (${selectedSources.length} activas)`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium transition hover:bg-[var(--surface-muted)]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span className="hidden sm:inline">Fuentes</span>
            <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none text-[var(--accent-text)]">
              {selectedSources.length}
            </span>
          </button>

          {!isInstalled && (deferredPrompt || isIosSafari()) && (
            <button
              type="button"
              onClick={handleInstallClick}
              aria-label="Instalar aplicación"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-text)] transition hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Instalar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Configurar clave de Gemini"
            aria-label="Configurar clave de Gemini"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium transition hover:bg-[var(--surface-muted)]"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                geminiReady ? 'bg-[var(--success)]' : 'bg-[var(--warning)]'
              }`}
              aria-hidden="true"
            />
            <KeyRound className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            aria-label={theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'}
            className="rounded-full border border-[var(--border)] bg-[var(--bg)] p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>

          {authReady && (
            user ? (
              <div className="flex items-center gap-1">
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
                  className="rounded-full border border-[var(--border)] p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={ensureSignedIn}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] shadow-sm transition hover:bg-[var(--surface-muted)]"
              >
                <svg viewBox="0 0 48 48" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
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

      {/* Main Content Area (Uncluttered full-width canvas) */}
      <main className="min-h-0 flex-1 overflow-hidden">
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
            onOpenSources={() => setSourcesDrawerOpen(true)}
            timerSeconds={timerSeconds}
            timerRunning={timerRunning}
            onToggleTimer={() => setTimerRunning((r) => !r)}
            onResetTimer={() => {
              setTimerRunning(false);
              setTimerSeconds(0);
            }}
            onGoToSpeaking={() => setActiveTab('speaking')}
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
                `Repaso: armá un desafío ágil (de un solo paso) para reutilizar estos chunks de mi bitácora: ${phrases.map((p) => `"${p}"`).join(', ')}. Incluí un breve Word Bank si hace falta y vigilá mis 7 errores críticos.`
              );
              setActiveTab('chat');
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navegación principal"
        className="flex shrink-0 items-center justify-around border-t border-[var(--border)] bg-[var(--surface)]/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1.5 backdrop-blur-md md:hidden"
      >
        {navItems.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition ${
                active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <span
                className={`inline-flex items-center justify-center rounded-full px-3 py-1 transition ${
                  active ? 'bg-[var(--accent-soft)]' : ''
                }`}
              >
                {tab.icon}
              </span>
              <span>
                {tab.label}
                {typeof tab.badge === 'number' ? ` (${tab.badge})` : ''}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Unified Slide-Over Sources Drawer */}
      {sourcesDrawerOpen && (
        <div
          className="fixed inset-0 z-40 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Panel de fuentes"
        >
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
            onClick={() => setSourcesDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="drawer-enter relative z-10 flex h-full w-[88vw] max-w-[360px] flex-col border-r border-[var(--border)] bg-[var(--surface)] shadow-2xl">
            <SourcesSidebar
              sources={displayedSources}
              folderUrl={folderUrl}
              onToggleSource={handleToggleSource}
              onSelectCoreOnly={handleSelectCoreOnly}
              onOpenAddDialog={() => {
                setSourcesDrawerOpen(false);
                setAddSourceOpen(true);
              }}
              onClose={() => setSourcesDrawerOpen(false)}
            />
          </div>
        </div>
      )}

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
