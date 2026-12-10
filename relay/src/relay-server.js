/**
 * Relay Server - bridges the mobile app (WebSocket) to Trae (CDP).
 *
 * Mobile App <--WebSocket(0.0.0.0:3000)--> Relay <--CDP(127.0.0.1:9222)--> Trae
 *
 * Protocol (JSON over WebSocket):
 *   App -> Relay: { type: 'send'|'approve'|'reject'|'newChat'|'stop'|'setModel'|'ping', ... }
 *   Relay -> App: { type: 'state', state } | { type: 'result', id, ok, ... } | { type: 'error', message }
 */
import { WebSocketServer } from 'ws';
import fs from 'node:fs';
import path from 'node:path';
import { CdpClient } from './cdp-client.js';
import { DomExtractor } from './dom-extractor.js';
import { CommandExecutor } from './command-executor.js';
import { getLastActiveWorkspaceName, getLastActiveWorkspacePath, listRecentWorkspaces, openWorkspace } from './workspaces.js';

const RELAY_PORT = parseInt(process.env.RELAY_PORT || '3000', 10);
const CDP_PORT = parseInt(process.env.CDP_PORT || '9222', 10);
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL || '500', 10);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_DIRECTORY_ENTRIES = 500;
const HIDDEN_WORKSPACE_DIRECTORIES = new Set([
  '.git',
  '.next',
  '.nuxt',
  '.turbo',
  '.venv',
  '.expo',
  'build',
  'coverage',
  'dist',
  'node_modules',
]);

/** 规范化上传文件名：Android 文件选择器可能返回带目录前缀的名字。 */
function normalizeUploadName(rawName) {
  const segments = String(rawName || '').split(/[\\/]/).filter(Boolean);
  let name = segments.length ? segments[segments.length - 1] : '';
  name = name.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
  if (name === '.' || name === '..') return '';
  return name;
}

/** 根据文件头推断扩展名，供手机端上传文件名缺少后缀时补全。 */
function detectFileExtension(content) {
  if (!Buffer.isBuffer(content) || content.length < 4) return '';
  const b = content;
  if (content.subarray(0, 5).toString('latin1') === '%PDF-') return '.pdf';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return '.png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return '.jpg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return '.gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46
    && content.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp';

  const isZip = b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07);
  if (isZip) {
    const ascii = content.toString('latin1');
    if (ascii.includes('word/document.xml')) return '.docx';
    if (ascii.includes('xl/workbook.xml')) return '.xlsx';
    if (ascii.includes('ppt/presentation.xml')) return '.pptx';
    return '.zip';
  }

  // Legacy OLE2 office documents (.doc/.xls/.ppt) share the same header.
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) {
    const ascii = content.toString('latin1');
    if (ascii.includes('WordDocument')) return '.doc';
    if (ascii.includes('Workbook')) return '.xls';
    if (ascii.includes('PowerPoint Document')) return '.ppt';
    return '';
  }
  return '';
}

function targetMatchesWorkspace(title, workspaceName) {
  const cleanTitle = (title || '')
    .replace(/\s*-\s*(Trae|Cursor|Visual Studio Code)(\s*\[[^\]]*\])?\s*$/i, '')
    .trim()
    .toLowerCase();
  const expected = (workspaceName || '').toLowerCase();
  return cleanTitle === expected || cleanTitle.endsWith(` - ${expected}`);
}

function getWorkspaceRoot(workspaceName) {
  const expected = (workspaceName || '').toLowerCase();
  if (!expected) return '';

  const activePath = getLastActiveWorkspacePath();
  if (path.basename(activePath).toLowerCase() === expected && fs.existsSync(activePath)) {
    return activePath;
  }

  const match = listRecentWorkspaces().find((workspace) => workspace.name.toLowerCase() === expected);
  return match?.path || '';
}

function resolveWorkspaceFile(root, workspaceName, requestedPath) {
  let candidate = String(requestedPath || '').replace(/[\\/]/g, path.sep);
  if (!candidate) throw new Error('文件路径不能为空');
  if (!path.isAbsolute(candidate)
    && candidate.toLowerCase().startsWith(`${workspaceName.toLowerCase()}${path.sep}`)) {
    candidate = candidate.slice(workspaceName.length + 1);
  }

  const absolutePath = path.isAbsolute(candidate) ? candidate : path.resolve(root, candidate);
  const realPath = fs.realpathSync(absolutePath);
  const relativePath = path.relative(root, realPath);
  if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
    throw new Error('只能下载当前工作区内的文件');
  }
  const stat = fs.statSync(realPath);
  if (!stat.isFile()) throw new Error('目标不是文件');
  return { realPath, relativePath, stat };
}

function resolveWorkspaceDirectory(root, requestedPath) {
  const value = String(requestedPath || '');
  const segments = value.replace(/\\/g, '/').split('/').filter(Boolean);
  if (path.isAbsolute(value) || /^[a-zA-Z]:/.test(value) || segments.some((part) => part === '..')) {
    throw new Error('目录路径必须位于当前工作区内');
  }

  const target = path.resolve(root, ...segments);
  const realPath = fs.realpathSync(target);
  const relativePath = path.relative(root, realPath);
  if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
    throw new Error('只能访问当前工作区内的目录');
  }
  if (!fs.statSync(realPath).isDirectory()) throw new Error('目标不是文件夹');
  return { realPath, relativePath };
}

export class RelayServer {
  constructor() {
    this.wss = null;
    this.cdp = new CdpClient(CDP_PORT);
    this.extractor = null;
    this.executor = null;
    this.clients = new Set();
    this.lastState = null;
    this.pollTimer = null;
    this.reconnectTimer = null;
    this.workspaceRoots = new Map();
    this.fileContentCache = new Map();
  }

  async start() {
    // Start WebSocket server for mobile app
    this.wss = new WebSocketServer({
      port: RELAY_PORT,
      host: '0.0.0.0',
      maxPayload: 8 * 1024 * 1024,
    });
    console.log(`[Relay] WebSocket server listening on 0.0.0.0:${RELAY_PORT}`);
    console.log(`[Relay] Mobile app connects via Tailscale IP: ws://<tailscale-ip>:${RELAY_PORT}`);

    this.wss.on('connection', (ws) => {
      this.clients.add(ws);
      console.log(`[Relay] Mobile client connected (total: ${this.clients.size})`);

      // Send current state immediately
      if (this.lastState) {
        ws.send(JSON.stringify({ type: 'state', state: this.lastState }));
      }

      ws.on('message', (data) => this.handleMessage(ws, data));
      ws.on('close', () => {
        this.clients.delete(ws);
        console.log(`[Relay] Mobile client disconnected (total: ${this.clients.size})`);
      });
      ws.on('error', (e) => console.error('[Relay] Client error:', e.message));
    });

    // Connect to Trae CDP
    await this.connectCdp();

    // Start polling chat state
    this.startPolling();
  }

  async connectCdp() {
    return this.connectCdpTarget(null);
  }

  async connectCdpTarget(target) {
    try {
      let selectedTarget = target;
      if (!selectedTarget) {
        const pages = await this.cdp.getPageTargets();
        const activeWorkspace = getLastActiveWorkspaceName();
        selectedTarget = pages.find((page) => targetMatchesWorkspace(page.title, activeWorkspace)) || pages[0];
      }

      await this.cdp.connect(selectedTarget?.webSocketDebuggerUrl || null);
      await this.cdp.send('Runtime.enable');
      this.extractor = new DomExtractor(this.cdp);
      this.executor = new CommandExecutor(this.cdp);
      console.log(`[Relay] Connected to Trae CDP${selectedTarget ? ` (${selectedTarget.title})` : ''}`);
    } catch (e) {
      console.error(`[Relay] CDP connection failed: ${e.message}`);
      if (target) throw e;
      console.log('[Relay] Will retry in 3s...');
      this.reconnectTimer = setTimeout(() => this.connectCdp(), 3000);
    }
  }

  async findWorkspaceTarget(folderPath, previousTargetIds) {
    const expectedName = folderPath.split(/[\\/]/).filter(Boolean).pop()?.toLowerCase();
    if (!expectedName) return null;

    const deadline = Date.now() + 8000;
    let matchingTarget = null;
    while (Date.now() < deadline) {
      const targets = await this.cdp.getPageTargets();
      matchingTarget = targets.find((target) => {
        return targetMatchesWorkspace(target.title, expectedName);
      }) || matchingTarget;

      if (matchingTarget && (!previousTargetIds.has(matchingTarget.id) || Date.now() >= deadline - 6800)) {
        return matchingTarget;
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    return matchingTarget;
  }

  startPolling() {
    const poll = async () => {
      if (!this.cdp.connected) return;
      try {
        const state = await this.extractor.extract();
        this.attachCurrentFileContents(state);
        this.lastState = state;
        // Broadcast to all connected mobile clients
        const payload = JSON.stringify({ type: 'state', state });
        for (const ws of this.clients) {
          if (ws.readyState === ws.OPEN) ws.send(payload);
        }
      } catch (e) {
        // Silent - polling errors are normal during navigation
      }
    };
    this.pollTimer = setInterval(poll, POLL_INTERVAL);
    poll();
  }

  attachCurrentFileContents(state) {
    const workspaceName = state.workspace || '';
    if (!this.workspaceRoots.has(workspaceName)) {
      this.workspaceRoots.set(workspaceName, getWorkspaceRoot(workspaceName));
    }
    const rootPath = this.workspaceRoots.get(workspaceName);
    if (!rootPath || !Array.isArray(state.messages)) return;

    let root;
    try {
      root = fs.realpathSync(rootPath);
    } catch {
      return;
    }

    for (const message of state.messages) {
      if (message.role !== 'assistant' || !Array.isArray(message.files)) continue;
      for (const file of message.files) {
        try {
          const { realPath, relativePath, stat } = resolveWorkspaceFile(root, workspaceName, file.path);
          if (stat.size > 128 * 1024) continue;

          const cached = this.fileContentCache.get(realPath);
          let content;
          let truncated;
          if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
            ({ content, truncated } = cached);
          } else {
            const raw = fs.readFileSync(realPath, 'utf8');
            if (raw.includes('\0')) continue;
            truncated = raw.length > 30000;
            content = truncated ? raw.slice(0, 30000) : raw;
            this.fileContentCache.set(realPath, { mtimeMs: stat.mtimeMs, size: stat.size, content, truncated });
          }

          file.path = relativePath.split(path.sep).join('/');
          file.content = content;
          file.contentSource = 'workspace';
          file.contentTruncated = truncated;
        } catch {
          // Keep the detected filename visible even if its content is unavailable.
        }
      }
    }
  }

  downloadWorkspaceFile(requestedPath) {
    const workspaceName = this.lastState?.workspace || '';
    if (!workspaceName) throw new Error('当前工作区未知');
    if (!this.workspaceRoots.has(workspaceName)) {
      this.workspaceRoots.set(workspaceName, getWorkspaceRoot(workspaceName));
    }
    const rootPath = this.workspaceRoots.get(workspaceName);
    if (!rootPath) throw new Error('无法定位当前工作区目录');

    const root = fs.realpathSync(rootPath);
    const { realPath, relativePath, stat } = resolveWorkspaceFile(root, workspaceName, requestedPath);
    if (stat.size > 5 * 1024 * 1024) throw new Error('文件超过 5 MB，暂不支持手机下载');

    const content = fs.readFileSync(realPath);
    const name = path.basename(realPath);
    const relative = relativePath.split(path.sep).join('/');
    if (content.includes(0)) {
      // 二进制文件转 base64，由手机端写入本地后交给系统预览。
      return {
        path: relative,
        name,
        content: content.toString('base64'),
        encoding: 'base64',
        size: content.length,
      };
    }
    return {
      path: relative,
      name,
      content: content.toString('utf8'),
      encoding: 'utf8',
      size: content.length,
    };
  }

  getActiveWorkspaceDirectory(expectedWorkspace = '') {
    const workspaceName = this.lastState?.workspace || '';
    if (!workspaceName) throw new Error('当前工作区未知');
    if (expectedWorkspace && expectedWorkspace.toLowerCase() !== workspaceName.toLowerCase()) {
      throw new Error('当前工作区已切换，请刷新文件列表后重试');
    }

    const rootPath = getWorkspaceRoot(workspaceName);
    if (!rootPath) throw new Error('无法定位当前工作区目录');
    const root = fs.realpathSync(rootPath);
    if (!fs.statSync(root).isDirectory()) throw new Error('当前工作区路径不是文件夹');
    this.workspaceRoots.set(workspaceName, root);
    return { workspaceName, root };
  }

  listWorkspaceDirectory(requestedPath = '', expectedWorkspace = '') {
    const { workspaceName, root } = this.getActiveWorkspaceDirectory(expectedWorkspace);
    const { realPath, relativePath } = resolveWorkspaceDirectory(root, requestedPath);
    const allEntries = fs.readdirSync(realPath, { withFileTypes: true });
    const entries = [];

    for (const entry of allEntries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory() && HIDDEN_WORKSPACE_DIRECTORIES.has(entry.name.toLowerCase())) continue;
      if (!entry.isDirectory() && !entry.isFile()) continue;

      const entryPath = path.join(realPath, entry.name);
      let size = 0;
      if (entry.isFile()) {
        try {
          size = fs.statSync(entryPath).size;
        } catch {
          continue;
        }
      }
      entries.push({
        name: entry.name,
        path: path.relative(root, entryPath).split(path.sep).join('/'),
        type: entry.isDirectory() ? 'directory' : 'file',
        size,
      });
    }

    entries.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return {
      workspace: workspaceName,
      currentPath: relativePath.split(path.sep).join('/'),
      entries: entries.slice(0, MAX_DIRECTORY_ENTRIES),
      truncated: entries.length > MAX_DIRECTORY_ENTRIES,
    };
  }

  uploadWorkspaceFile(requestedDirectory, requestedName, encodedContent, expectedWorkspace = '') {
    const { workspaceName, root } = this.getActiveWorkspaceDirectory(expectedWorkspace);
    const { realPath: directoryPath, relativePath } = resolveWorkspaceDirectory(root, requestedDirectory);
    const rawName = String(requestedName || '');
    const base64 = String(encodedContent || '');
    const maxEncodedLength = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4;
    if (base64.length > maxEncodedLength) throw new Error('文件超过 5 MB，暂不支持上传');
    if (base64.length % 4 !== 0) throw new Error('文件数据格式无效');
    const content = Buffer.from(base64, 'base64');
    if (content.length > MAX_UPLOAD_BYTES) throw new Error('文件超过 5 MB，暂不支持上传');
    if (content.toString('base64') !== base64) throw new Error('文件数据格式无效');

    let name = normalizeUploadName(rawName);
    if (!name) throw new Error(`文件名无效：${rawName.slice(0, 60) || '（空）'}`);
    // 手机端文件选择器常返回无后缀的名字（如 document_1000176886），按文件头补全。
    if (!path.extname(name)) {
      const extension = detectFileExtension(content);
      if (extension) name += extension;
    }

    const targetPath = path.join(directoryPath, name);
    let descriptor;
    try {
      descriptor = fs.openSync(targetPath, 'wx');
    } catch (error) {
      if (error && error.code === 'EEXIST') {
        throw new Error(`目标文件夹已存在同名文件：${name}`);
      }
      throw error;
    }
    try {
      fs.writeFileSync(descriptor, content);
    } catch (error) {
      fs.closeSync(descriptor);
      try {
        fs.unlinkSync(targetPath);
      } catch {
        // Keep the original write error.
      }
      throw error;
    }
    fs.closeSync(descriptor);

    return {
      workspace: workspaceName,
      path: path.join(relativePath, name).split(path.sep).join('/'),
      name,
      size: content.length,
    };
  }

  async handleMessage(ws, data) {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
      return;
    }

    const sendResult = (result) => {
      ws.send(JSON.stringify({ type: 'result', id: msg.id, ...result }));
    };

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong' }));
      return;
    }

    if (!this.executor) {
      sendResult({ ok: false, error: 'CDP not connected' });
      return;
    }

    try {
      switch (msg.type) {
        case 'send':
          if (!msg.text) { sendResult({ ok: false, error: 'text required' }); return; }
          await this.executor.sendMessage(msg.text);
          sendResult({ ok: true });
          break;
        case 'approve':
          sendResult(await this.executor.approve(msg.index));
          break;
        case 'reject':
          sendResult(await this.executor.reject(msg.index));
          break;
        case 'selectOption':
          if (!msg.label) { sendResult({ ok: false, error: 'label required' }); return; }
          sendResult(await this.executor.selectOption(msg.index, msg.label));
          break;
        case 'newChat':
          sendResult(await this.executor.newChat());
          break;
        case 'stop':
          sendResult(await this.executor.stopGeneration());
          break;
        case 'setModel':
          if (!msg.model) { sendResult({ ok: false, error: 'model required' }); return; }
          sendResult(await this.executor.setModel(msg.model));
          break;
        case 'getModels':
          sendResult(await this.executor.getModels());
          break;
        case 'downloadFile':
          if (!msg.path) { sendResult({ ok: false, error: 'path required' }); return; }
          sendResult({ ok: true, file: this.downloadWorkspaceFile(msg.path) });
          break;
        case 'listWorkspaceDirectory':
          sendResult({
            ok: true,
            ...this.listWorkspaceDirectory(msg.path || '', msg.workspace || ''),
          });
          break;
        case 'uploadWorkspaceFile':
          if (typeof msg.name !== 'string' || typeof msg.contentBase64 !== 'string') {
            sendResult({ ok: false, error: 'name and contentBase64 required' });
            return;
          }
          sendResult({
            ok: true,
            uploadedFile: this.uploadWorkspaceFile(
              msg.path || '',
              msg.name,
              msg.contentBase64,
              msg.workspace || ''
            ),
          });
          break;
        case 'switchSession':
          if (!msg.sessionId) { sendResult({ ok: false, error: 'sessionId required' }); return; }
          sendResult(await this.executor.switchSession(msg.sessionId));
          break;
        case 'switchWorkspace': {
          const target = msg.workspacePath || msg.workspace;
          if (!target) { sendResult({ ok: false, error: 'workspacePath required' }); return; }
          const previousTargets = await this.cdp.getPageTargets();
          const previousTargetIds = new Set(previousTargets.map((page) => page.id));
          const opened = openWorkspace(target);
          if (!opened.ok) {
            sendResult(opened);
            break;
          }

          const pageTarget = await this.findWorkspaceTarget(target, previousTargetIds);
          if (!pageTarget) {
            sendResult({
              ok: false,
              error: '工作区已打开，但未找到对应的 Trae 窗口。请确认新窗口已加载完成后重试。',
            });
            break;
          }

          await this.connectCdpTarget(pageTarget);
          sendResult({ ok: true, workspace: target, targetId: pageTarget.id });
          break;
        }
        case 'refreshSessions':
          sendResult({ ok: true, sessions: await this.extractor.extractSessions() });
          break;
        case 'refreshWorkspaces': {
          const list = listRecentWorkspaces();
          const current = (this.lastState && this.lastState.workspace) || '';
          for (const w of list) {
            w.isActive = !!current && (w.name === current || w.path.endsWith(current));
          }
          sendResult({ ok: true, workspaces: list });
          break;
        }
        default:
          sendResult({ ok: false, error: `Unknown type: ${msg.type}` });
      }
    } catch (e) {
      sendResult({ ok: false, error: e.message });
    }
  }

  stop() {
    clearInterval(this.pollTimer);
    clearTimeout(this.reconnectTimer);
    this.cdp.close();
    this.wss?.close();
  }
}
