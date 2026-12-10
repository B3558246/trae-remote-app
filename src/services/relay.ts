/**
 * Relay Service - manages WebSocket connection to the Trae Remote Relay server.
 * Runs on the mobile device, connects via Tailscale IP.
 */
import {
  ChatState,
  ClientCommand,
  ServerMessage,
  ChatSession,
  Workspace,
  DownloadedFile,
  ModelOption,
  WorkspaceDirectory,
  UploadedWorkspaceFile,
} from '../types';

type StateListener = (state: ChatState) => void;
type ConnectionListener = (connected: boolean) => void;
type ErrorListener = (message: string) => void;
type ResultMessage = Extract<ServerMessage, { type: 'result' }>;
type ResultListener = (msg: ResultMessage & { sessions?: ChatSession[]; workspaces?: Workspace[]; models?: ModelOption[] }) => void;

export class RelayService {
  private ws: WebSocket | null = null;
  private url: string = '';
  private connected = false;
  private stateListeners = new Set<StateListener>();
  private connectionListeners = new Set<ConnectionListener>();
  private resultListeners = new Set<ResultListener>();
  private errorListeners = new Set<ErrorListener>();
  private latestState: ChatState | null = null;
  private pendingRequests = new Map<number, {
    resolve: (result: ResultMessage) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private msgId = 1;

  /** Connect to the relay server. url like ws://100.x.x.x:3000 */
  connect(url: string) {
    this.url = this.normalizeUrl(url);
    this.disconnect();
    this.openConnection();
  }

  /** Accept bare IPs/hosts and fill in ws:// scheme and :3000 port. */
  private normalizeUrl(input: string): string {
    let u = (input || '').trim();
    if (!u) return u;
    if (!/^wss?:\/\//i.test(u)) u = 'ws://' + u;
    // Append default port if none specified after the host
    const afterScheme = u.replace(/^wss?:\/\//i, '');
    if (!/:\d+(\/|$)/.test(afterScheme)) {
      u = u.replace(/\/$/, '') + ':3000';
    }
    return u;
  }

  private openConnection() {
    try {
      this.ws = new WebSocket(this.url);
    } catch (e) {
      console.error('[Relay] WS constructor error:', e);
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      this.notifyConnection(true);
      console.log('[Relay] Connected to', this.url);
      // Start heartbeat
      this.pingTimer = setInterval(() => this.send({ type: 'ping' }), 15000);
    };

    this.ws.onmessage = (event) => {
      try {
        const msg: ServerMessage = JSON.parse(event.data as string);
        if (msg.type === 'state') {
          this.latestState = msg.state;
          this.stateListeners.forEach((l) => l(msg.state));
        } else if (msg.type === 'result') {
          if (msg.id !== undefined) {
            const pending = this.pendingRequests.get(msg.id);
            if (pending) {
              clearTimeout(pending.timer);
              this.pendingRequests.delete(msg.id);
              if (msg.ok) pending.resolve(msg);
              else pending.reject(new Error(msg.error || 'Relay command failed'));
            }
          }
          this.resultListeners.forEach((l) => l(msg));
        }
      } catch (e) {
        console.error('[Relay] Failed to parse message:', e);
      }
    };

    this.ws.onerror = (e: any) => {
      const detail = e?.message ? `: ${e.message}` : '';
      console.error('[Relay] WS error', e);
      this.errorListeners.forEach((l) => l(`连接失败${detail}（地址 ${this.url}）`));
    };

    this.ws.onclose = () => {
      this.connected = false;
      this.rejectPendingRequests(new Error('Relay connection closed'));
      this.notifyConnection(false);
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      console.log('[Relay] Reconnecting...');
      this.openConnection();
    }, 3000);
  }

  disconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.rejectPendingRequests(new Error('Relay disconnected'));
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.notifyConnection(false);
  }

  /** Send a command to the relay. */
  send(cmd: ClientCommand) {
    if (!this.connected || !this.ws) return false;
    if (cmd.type !== 'ping') {
      cmd.id = this.msgId++;
    }
    this.ws.send(JSON.stringify(cmd));
    return true;
  }

  private request(cmd: ClientCommand, timeoutMs = 30000): Promise<ResultMessage> {
    if (!this.connected || !this.ws) {
      return Promise.reject(new Error('Relay is not connected'));
    }
    const id = this.msgId++;
    const payload = { ...cmd, id };
    const socket = this.ws;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error('Relay request timed out'));
      }, timeoutMs);
      this.pendingRequests.set(id, { resolve, reject, timer });
      try {
        socket.send(JSON.stringify(payload));
      } catch (error) {
        clearTimeout(timer);
        this.pendingRequests.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private rejectPendingRequests(error: Error) {
    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pendingRequests.clear();
  }

  getState(): ChatState | null {
    return this.latestState;
  }

  isConnected(): boolean {
    return this.connected;
  }

  onState(listener: StateListener) {
    this.stateListeners.add(listener);
    if (this.latestState) listener(this.latestState);
    return () => this.stateListeners.delete(listener);
  }

  onConnection(listener: ConnectionListener) {
    this.connectionListeners.add(listener);
    listener(this.connected);
    return () => this.connectionListeners.delete(listener);
  }

  onResult(listener: ResultListener) {
    this.resultListeners.add(listener);
    return () => this.resultListeners.delete(listener);
  }

  onError(listener: ErrorListener) {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  private notifyConnection(connected: boolean) {
    this.connectionListeners.forEach((l) => l(connected));
  }

  /** Request refresh of chat sessions list (async result via onResult). */
  refreshSessions() {
    return this.send({ type: 'refreshSessions' });
  }

  /** Request refresh of recent workspaces list (async result via onResult). */
  refreshWorkspaces() {
    return this.send({ type: 'refreshWorkspaces' });
  }

  getModels() {
    return this.send({ type: 'getModels' });
  }

  setModel(model: string) {
    return this.send({ type: 'setModel', model });
  }

  async downloadFile(path: string): Promise<DownloadedFile> {
    const result = await this.request({ type: 'downloadFile', path });
    if (!result.file) throw new Error('Relay returned no file content');
    return result.file;
  }

  async listWorkspaceDirectory(path: string, workspace: string): Promise<WorkspaceDirectory> {
    const result = await this.request({ type: 'listWorkspaceDirectory', path, workspace });
    if (!result.workspace || !Array.isArray(result.entries)) {
      throw new Error('Relay returned an invalid workspace directory');
    }
    return {
      workspace: result.workspace,
      currentPath: result.currentPath || '',
      entries: result.entries,
      truncated: result.truncated,
    };
  }

  async uploadWorkspaceFile(
    path: string,
    name: string,
    contentBase64: string,
    workspace: string
  ): Promise<UploadedWorkspaceFile> {
    const result = await this.request(
      { type: 'uploadWorkspaceFile', path, name, contentBase64, workspace },
      120000
    );
    if (!result.uploadedFile) throw new Error('Relay returned no uploaded file information');
    return result.uploadedFile;
  }

  /** Switch to a chat session by title. */
  switchSession(sessionTitle: string) {
    return this.send({ type: 'switchSession', sessionId: sessionTitle });
  }

  /** Open a workspace folder (full path) on the desktop. */
  switchWorkspace(workspacePath: string) {
    return this.send({ type: 'switchWorkspace', workspacePath });
  }
}

export const relay = new RelayService();
