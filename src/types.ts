// Shared types between mobile app and relay server

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  status?: 'done' | 'streaming' | 'error' | 'pending-approval';
  model?: string;
  files?: FileChange[];
}

export interface FileChange {
  path: string;
  content?: string;
  contentSource?: 'workspace' | 'diff';
  contentTruncated?: boolean;
}

export interface DownloadedFile {
  path: string;
  name: string;
  content: string;
  encoding?: 'utf8' | 'base64';
  size?: number;
}

export interface WorkspaceFileEntry {
  name: string;
  path: string;
  type: 'directory' | 'file';
  size: number;
}

export interface WorkspaceDirectory {
  workspace: string;
  currentPath: string;
  entries: WorkspaceFileEntry[];
  truncated?: boolean;
}

export interface UploadedWorkspaceFile {
  workspace: string;
  path: string;
  name: string;
  size: number;
}

export interface ModelOption {
  value: string;
  label: string;
  isCurrent?: boolean;
}

export interface Approval {
  text: string;
  hasApprove: boolean;
  hasReject: boolean;
  options?: string[];
  hasInput?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  isActive?: boolean;
}

export interface Workspace {
  name: string;
  path?: string;
  isActive?: boolean;
}

export interface ChatState {
  timestamp: number;
  messages: ChatMessage[];
  inputValue: string;
  isGenerating: boolean;
  mode: string;
  model: string;
  approvals: Approval[];
  workspace: string;
  sessions: ChatSession[];
  workspaces: Workspace[];
  error?: string;
}

export type ClientCommand =
  | { type: 'send'; text: string; id?: number }
  | { type: 'approve'; index?: number; id?: number }
  | { type: 'reject'; index?: number; id?: number }
  | { type: 'selectOption'; index: number; label: string; id?: number }
  | { type: 'newChat'; id?: number }
  | { type: 'stop'; id?: number }
  | { type: 'setModel'; model: string; id?: number }
  | { type: 'getModels'; id?: number }
  | { type: 'downloadFile'; path: string; id?: number }
  | { type: 'listWorkspaceDirectory'; path: string; workspace: string; id?: number }
  | {
      type: 'uploadWorkspaceFile';
      path: string;
      name: string;
      contentBase64: string;
      workspace: string;
      id?: number;
    }
  | { type: 'switchSession'; sessionId: string; id?: number }
  | { type: 'switchWorkspace'; workspacePath: string; id?: number }
  | { type: 'refreshSessions'; id?: number }
  | { type: 'refreshWorkspaces'; id?: number }
  | { type: 'ping' };

export type ServerMessage =
  | { type: 'state'; state: ChatState }
  | {
      type: 'result';
      id?: number;
      ok: boolean;
      error?: string;
      models?: ModelOption[];
      file?: DownloadedFile;
      workspace?: string;
      currentPath?: string;
      entries?: WorkspaceFileEntry[];
      truncated?: boolean;
      uploadedFile?: UploadedWorkspaceFile;
    }
  | { type: 'pong' }
  | { type: 'error'; message: string };
