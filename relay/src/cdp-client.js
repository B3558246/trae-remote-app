/**
 * CDP Client - connects to Trae's Chrome DevTools Protocol endpoint.
 * Uses Node's built-in global WebSocket (Node 22+).
 */
import http from 'node:http';

export class CdpClient {
  constructor(port = 9222) {
    this.port = port;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
    this.connected = false;
  }

  _httpGet(path) {
    return new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${this.port}${path}`, { timeout: 5000 }, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
        });
      }).on('error', reject);
    });
  }

  /** Get all workbench page targets. */
  async getPageTargets() {
    const targets = await this._httpGet('/json');
    return targets.filter(t => t.type === 'page' && /workbench\.html/.test(t.url));
  }

  /** Get a workbench page target. */
  async getPageTarget() {
    const pages = await this.getPageTargets();
    const page = pages[0];
    if (!page) throw new Error('No workbench page target found. Is Trae running with CDP?');
    return page;
  }

  /** Connect to a selected workbench page, or the default page if omitted. */
  async connect(webSocketDebuggerUrl = null) {
    if (this.ws) this.close();
    const target = webSocketDebuggerUrl ? null : await this.getPageTarget();
    const url = webSocketDebuggerUrl || target.webSocketDebuggerUrl;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.ws !== ws) return;
        this.connected = true;
        resolve(this);
      });

      ws.addEventListener('message', (event) => {
        if (this.ws !== ws) return;
        const msg = JSON.parse(event.data.toString());
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg);
        }
      });

      ws.addEventListener('error', (e) => {
        if (this.ws !== ws) return;
        this.connected = false;
        reject(e.error || e);
      });

      ws.addEventListener('close', () => {
        if (this.ws !== ws) return;
        this.connected = false;
        for (const { reject: rejectPending } of this.pending.values()) {
          rejectPending(new Error('CDP connection closed'));
        }
        this.pending.clear();
      });
    });
  }

  /** Send a CDP command and return the response. */
  send(method, params = {}) {
    if (!this.connected) throw new Error('CDP not connected');
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  /** Evaluate JS expression in the page context and return the value. */
  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: false,
    });
    if (res.result?.exceptionDetails) {
      throw new Error(res.result.exceptionDetails.text || 'JS exception');
    }
    return res.result?.result?.value;
  }

  /** Click an element by CSS selector. */
  async click(selector) {
    return this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, error: 'not found' };
      el.scrollIntoView({ block: 'center' });
      const rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: x, clientY: y }));
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: x, clientY: y }));
      el.click();
      return { ok: true };
    })()`);
  }

  /** Click a visible element through real CDP mouse input. */
  async clickAt(selector) {
    const point = await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);
    if (!point) return { ok: false, error: 'not found or not visible' };
    await this.clickCoordinates(point.x, point.y);
    return { ok: true };
  }

  /** Dispatch a real mouse click at viewport coordinates. */
  async clickCoordinates(x, y) {
    const point = { x, y };
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }

  /** Focus an element. */
  async focus(selector) {
    return this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false };
      el.focus();
      return { ok: true };
    })()`);
  }

  /** Type text into the currently focused element via CDP Input.insertText. */
  async insertText(text) {
    await this.send('Input.insertText', { text });
  }

  /** Dispatch a key event. */
  async dispatchKey(type, options = {}) {
    await this.send('Input.dispatchKeyEvent', { type, ...options });
  }

  /** Press a key (down + up). */
  async pressKey(key, code, keyCode) {
    await this.dispatchKey('keyDown', { key, code, windowsVirtualKeyCode: keyCode });
    await this.dispatchKey('keyUp', { key, code, windowsVirtualKeyCode: keyCode });
  }

  /** Close the connection. */
  close() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
      this.connected = false;
      for (const { reject } of this.pending.values()) {
        reject(new Error('CDP connection closed'));
      }
      this.pending.clear();
    }
  }
}
