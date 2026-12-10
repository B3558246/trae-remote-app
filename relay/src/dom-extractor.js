/**
 * DOM Extractor - extracts chat state from Trae's DOM via CDP.
 * Trae-specific: uses class names (turn__user-message, turn__agent-row, etc.)
 * NOT Cursor's data-message-* attributes (which Trae doesn't have).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const selectors = JSON.parse(readFileSync(join(__dirname, '..', 'selectors.json'), 'utf-8'));

/**
 * Build the extraction function as a string (runs in page context).
 * Returns structured chat state.
 */
function buildExtractionFunction() {
  return `(() => {
    const S = ${JSON.stringify(selectors)};
    const out = {
      timestamp: Date.now(),
      messages: [],
      inputValue: '',
      isGenerating: false,
      mode: '',
      model: '',
      approvals: [],
      workspace: '',
      sessions: [],
      workspaces: [],
    };

    // --- Current workspace from document.title ---
    // VS Code / Trae title format: "<file> - <folder> - TRAE" or "<folder> - TRAE"
    try {
      let title = (document.title || '').replace(/^[●\\u25CF\\s]+/, '').trim();
      // Drop the trailing app name (and any [Administrator]-style marker).
      title = title.replace(/\\s*-\\s*(Trae|Cursor|Visual Studio Code)(\\s*\\[[^\\]]*\\])?\\s*$/i, '').trim();
      // The workspace folder is the last " - " segment.
      const segs = title.split(' - ');
      let ws = segs.length >= 2 ? segs[segs.length - 1] : segs[0];
      ws = (ws || '').split(/[\\\\/]/).filter(Boolean).pop() || ws || '';
      out.workspace = ws;
    } catch(e) {}

    // --- Current mode ---
    try {
      const modeEl = document.querySelector(S.mode.currentMode);
      if (modeEl) out.mode = modeEl.textContent.trim();
    } catch(e) {}

    // --- Current model ---
    try {
      const modelEl = document.querySelector(S.model.value);
      if (modelEl) out.model = modelEl.textContent.trim();
    } catch(e) {}

    // --- Input value ---
    try {
      const input = document.querySelector(S.composer.input);
      if (input) out.inputValue = input.textContent || '';
    } catch(e) {}

    // --- Streaming indicator ---
    try {
      out.isGenerating = !!document.querySelector(S.messages.streamingIndicator);
    } catch(e) {}

    // --- Messages (turns) ---
    try {
      const root = document.querySelector(S.chat.root);
      if (root) {
        function findReferencedFiles(turn, text) {
          const files = new Set();
          const inspect = (value) => {
            const source = String(value || '').replace(/\\\\/g, '/');
            const pattern = new RegExp(
              '(?:[A-Za-z]:/|[.]{1,2}/)?[A-Za-z0-9_@().+-]+(?:/[A-Za-z0-9_@().+-]+)*[.](?:ts|tsx|js|jsx|mjs|cjs|json|md|py|go|rs|java|kt|swift|html|css|scss|sql|ya?ml|toml|sh|bat|xml|txt|c|cpp|h|cs|vue|svelte|php|rb)(?![A-Za-z0-9])',
              'gi'
            );
            let match;
            while ((match = pattern.exec(source)) !== null && files.size < 8) {
              files.add(match[0].replace(/^[.][/]/, ''));
            }
          };

          inspect(text);
          const nodes = turn.querySelectorAll(
            'a[href], [title], [aria-label], [data-file-path], [data-path], [data-uri], [class*="file"], [class*="diff"], [class*="tool"]'
          );
          for (const node of nodes) {
            for (const attr of ['href', 'title', 'aria-label', 'data-file-path', 'data-path', 'data-uri']) {
              inspect(node.getAttribute(attr));
            }
            if (/file|diff|tool/i.test(node.className || '')) inspect(node.textContent);
            if (files.size >= 8) break;
          }
          return Array.from(files).map((path) => ({ path }));
        }

        const userTurns = Array.from(root.querySelectorAll(S.messages.userTurn));
        const agentTurns = Array.from(root.querySelectorAll(S.messages.agentTurn));

        const allTurns = [...userTurns, ...agentTurns].sort((a, b) => {
          const pos = a.compareDocumentPosition(b);
          return (pos & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1;
        });

        let turnIndex = 0;
        for (const turn of allTurns) {
          const cls = turn.className || '';
          const isUser = /turn__user-message/.test(cls);
          const isAgent = /turn__agent-row/.test(cls);
          if (!isUser && !isAgent) continue;

          const msg = {
            id: '',
            role: isUser ? 'user' : 'assistant',
            text: '',
            status: 'done',
            model: '',
            files: [],
          };

          if (isUser) {
            const textEl = turn.querySelector(S.messages.userText);
            if (textEl) msg.text = textEl.textContent.trim();
          } else {
            const titleEl = turn.querySelector(S.messages.agentTitle);
            if (titleEl) msg.model = titleEl.textContent.trim();
            const contentEl = turn.querySelector(S.messages.agentContent);
            if (contentEl) {
              const clone = contentEl.cloneNode(true);
              clone.querySelectorAll('button, [role="button"], .latest-assistant-bar').forEach(b => b.remove());
              msg.text = clone.textContent.trim();
            }
            if (turn.querySelector(S.messages.streamingIndicator)) {
              msg.status = 'streaming';
            }
            msg.files = findReferencedFiles(turn, msg.text);
          }

          // Keep FlatList keys stable while assistant text streams in.
          msg.id = (isUser ? 'u_' : 'a_') + turnIndex++;
          out.messages.push(msg);
        }
      }
    } catch(e) { out._error = e.message; }

    // --- Pending approvals / questions ---
    try {
      const SEL = [
        S.approval.approvalMessage,
        S.approval.confirmationWidget,
        '[class*="chat-permission-widget"]',
        '[class*="chat-ask-question"]',
        '[class*="chat-question-widget"]',
      ].join(',');
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const candidates = Array.from(document.querySelectorAll(SEL)).filter(visible);
      const widgets = candidates.filter((el) => !candidates.some((other) => other !== el && other.contains(el)));
      const isApprove = (label) => /^(批准|同意|允许|确认|是|Approve|Allow|Yes)$/i.test(label);
      const isReject = (label) => /^(拒绝|取消|否|Reject|Deny|No)$/i.test(label);
      for (const w of widgets) {
        const labels = Array.from(w.querySelectorAll('button, [role="button"]'))
          .filter(visible)
          .map((b) => (b.textContent || b.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim())
          .filter((label) => label && label.length <= 40);
        const clone = w.cloneNode(true);
        clone.querySelectorAll('button, [role="button"]').forEach((b) => b.remove());
        out.approvals.push({
          text: (clone.textContent || '').replace(/\\s+/g, ' ').trim().substring(0, 300),
          hasApprove: labels.some(isApprove),
          hasReject: labels.some(isReject),
          options: Array.from(new Set(labels.filter((label) => !isApprove(label) && !isReject(label)))),
          hasInput: !!w.querySelector('textarea, input[type="text"], [contenteditable="true"]'),
        });
      }
    } catch(e) {}

    // --- Chat sessions (history) ---
    // Try to read from the history panel if it's open, otherwise from session picker
    try {
      const sessionItems = document.querySelectorAll(S.sessions.item);
      if (sessionItems.length > 0) {
        for (const item of sessionItems) {
          const titleEl = item.querySelector(S.sessions.title) || item;
          const title = (titleEl.textContent || '').trim().substring(0, 80);
          if (!title) continue;
          out.sessions.push({
            id: hashCode(title).toString(36),
            title,
            isActive: item.classList.contains(S.sessions.activeClass.replace('.', '')) ||
                      !!item.querySelector(S.sessions.activeClass),
          });
        }
      }
    } catch(e) {}

    function hashCode(s) {
      let h = 0;
      for (let i = 0; i < s.length; i++) { h = ((h << 5) - h + s.charCodeAt(i)) | 0; }
      return h;
    }

    return out;
  })()`;
}

export class DomExtractor {
  constructor(cdpClient) {
    this.cdp = cdpClient;
    this.extractionFn = buildExtractionFunction();
    this._sessions = [];
  }

  /** Extract current chat state from Trae. */
  async extract() {
    try {
      const state = await this.cdp.evaluate(this.extractionFn);
      // Merge cached sessions (populated by an explicit refresh).
      if (this._sessions.length > 0) state.sessions = this._sessions;
      return state;
    } catch (e) {
      return { timestamp: Date.now(), error: e.message, messages: [], sessions: this._sessions, workspaces: [], workspace: '' };
    }
  }

  /**
   * Open the chat history panel (if needed) and extract the session list.
   * Returns array of { id, title, isActive }.
   */
  async extractSessions() {
    try {
      const wasOpen = await this.cdp.evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selectors.sessions.panelContainer)});
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && el.querySelectorAll(${JSON.stringify(selectors.sessions.item)}).length > 0;
      })()`);

      if (!wasOpen) {
        await this.cdp.click(selectors.toolbar.historyButton);
        await new Promise((r) => setTimeout(r, 800));
      }

      const sessions = await this.cdp.evaluate(`(() => {
        const S = ${JSON.stringify(selectors)};
        const result = [];
        for (const item of document.querySelectorAll(S.sessions.item)) {
          const titleEl = item.querySelector(S.sessions.title) || item;
          const title = (titleEl.textContent || '').trim().substring(0, 120);
          if (!title) continue;
          result.push({
            id: title,
            title,
            isActive: item.classList.contains(S.sessions.activeClass),
          });
        }
        return result;
      })()`);

      if (!wasOpen) {
        // Leave the UI as we found it.
        await this.cdp.click(selectors.toolbar.historyButton);
        await new Promise((r) => setTimeout(r, 300));
      }

      this._sessions = sessions;
      return sessions;
    } catch (e) {
      return [];
    }
  }

  setSessions(sessions) { this._sessions = sessions; }
}
