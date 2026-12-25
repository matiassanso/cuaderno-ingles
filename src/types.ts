export interface NotebookSource {
  id: string;
  ownerId?: string;
  title: string;
  category: string;
  categoryLabel?: string;
  driveUrl?: string;
  mimeType?: string;
  excerpt?: string;
  contentText?: string;
  selected: boolean;
  defaultSelected?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export interface ChunkItem {
  id: string;
  ownerId?: string;
  phrase: string;
  meaning: string;
  example?: string;
  sourceRef?: string;
  review3d: boolean;
  review7d: boolean;
  review14d: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export type ChatMode =
  | 'libre'
  | 'lets_go'
  | 'repaso'
  | 'gramatica'
  | 'reading'
  | 'listening'
  | 'writing'
  | 'speaking'
  | 'vocabulario'
  | 'examen'
  | 'mis_errores'
  | 'corregir'
  | 'chunks'
  | 'mision'
  | 'auditoria';

export interface ChatMessage {
  id: string;
  ownerId?: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: ChatMode | string;
  interactionId?: string;
  citedSources?: string[];
  createdAt: number;
}

export interface SpeakingSession {
  id: string;
  ownerId?: string;
  durationSec: number;
  targetChunks: string[];
  topicHint?: string;
  transcript: string;
  feedbackMarkdown: string;
  b1Upgrade?: string;
  followUpQuestion?: string;
  errorsDetected: string[];
  createdAt: number;
}

export interface SeedPayload {
  folderUrl: string;
  sources: Array<{
    id: string;
    title: string;
    category: string;
    categoryLabel: string;
    driveUrl: string;
    mimeType: string;
    excerpt: string;
    contentText: string;
    defaultSelected: boolean;
  }>;
  starterChunks: Array<{
    id: string;
    phrase: string;
    meaning: string;
    example: string;
    sourceRef: string;
    review3d: boolean;
    review7d: boolean;
    review14d: boolean;
  }>;
}
