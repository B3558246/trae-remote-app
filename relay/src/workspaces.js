/**
 * Workspace helpers.
 *
 * Listing recent workspaces reads Trae's own storage instead of driving the
 * command palette: the palette is localized (Chinese UI) and its fuzzy search
 * ranks unrelated "View: ...Recently Used..." commands above "File: Open
 * Recent", so automating it is unreliable and can execute the wrong command.
 *
 * Switching launches `Trae.exe <folder>`. VS Code forwards that to the already
 * running instance, which opens the folder in a new window.
 */
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const APP_DATA = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const GLOBAL_STORAGE = path.join(APP_DATA, 'Trae', 'User', 'globalStorage');
const STATE_DB = path.join(GLOBAL_STORAGE, 'state.vscdb');
const STORAGE_JSON = path.join(GLOBAL_STORAGE, 'storage.json');

const TRAE_EXE_CANDIDATES = [
  process.env.TRAE_EXE,
  'D:\\Trae\\Trae.exe',
  'C:\\Program Files\\Trae\\Trae.exe',
  'C:\\Program Files (x86)\\Trae\\Trae.exe',
].filter(Boolean);

function findTraeExe() {
  return (
    TRAE_EXE_CANDIDATES.find((p) => {
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    }) || ''
  );
}

/** Decode a VS Code `file://` URI into a native Windows path. */
function uriToPath(uri) {
  if (!uri || !/^file:/i.test(uri)) return '';
  try {
    let p = decodeURIComponent(uri.replace(/^file:\/\//i, '')); // "/e:/远程控制"
    p = p.replace(/^\//, ''); // "e:/远程控制"
    if (/^[a-zA-Z]:/.test(p)) p = p.replace(/\//g, '\\'); // "e:\远程控制"
    return p;
  } catch {
    return '';
  }
}

/** Return the workspace folder saved as Trae's last active window. */
export function getLastActiveWorkspacePath() {
  try {
    const storage = JSON.parse(fs.readFileSync(STORAGE_JSON, 'utf8'));
    const folderUri = storage.windowsState?.lastActiveWindow?.folder;
    return uriToPath(folderUri);
  } catch {
    return '';
  }
}

/** Return the workspace folder name saved as Trae's last active window. */
export function getLastActiveWorkspaceName() {
  return getLastActiveWorkspacePath().split(/[\\/]/).filter(Boolean).pop() || '';
}

/**
 * Read Trae's recently opened folders.
 * @returns {Array<{name: string, path: string, isActive: boolean}>}
 */
export function listRecentWorkspaces() {
  let db;
  try {
    if (!fs.existsSync(STATE_DB)) return [];
    db = new DatabaseSync(STATE_DB, { readOnly: true });
    const row = db.prepare('SELECT value FROM ItemTable WHERE key = ?').get('history.recentlyOpenedPathsList');
    if (!row) return [];

    let value = row.value;
    if (Buffer.isBuffer(value)) value = value.toString('utf8');
    const parsed = JSON.parse(value);
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];

    const out = [];
    const seen = new Set();
    for (const entry of entries) {
      const uri = entry.folderUri || (entry.workspace && entry.workspace.configPath) || '';
      const folderPath = uriToPath(uri);
      if (!folderPath || seen.has(folderPath)) continue;
      seen.add(folderPath);
      const name = folderPath.split(/[\\/]/).filter(Boolean).pop() || folderPath;
      out.push({ name, path: folderPath, isActive: false });
    }
    return out;
  } catch {
    return [];
  } finally {
    try {
      if (db) db.close();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Open a folder as a workspace by launching `Trae.exe <folder>`.
 * @returns {{ok: boolean, error?: string}}
 */
export function openWorkspace(folderPath) {
  if (!folderPath || typeof folderPath !== 'string') {
    return { ok: false, error: 'path required' };
  }
  const exe = findTraeExe();
  if (!exe) {
    return { ok: false, error: 'Trae.exe not found (set TRAE_EXE env var)' };
  }
  try {
    const child = spawn(exe, [folderPath], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
