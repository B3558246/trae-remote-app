/**
 * Command Executor - performs actions in Trae via CDP.
 * Trae-specific selectors.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const selectors = JSON.parse(readFileSync(join(__dirname, '..', 'selectors.json'), 'utf-8'));

// 与 dom-extractor 保持一致：用于定位审批/提问卡片，索引顺序必须相同。
const INTERACTION_SELECTOR = [
  selectors.approval.approvalMessage,
  selectors.approval.confirmationWidget,
  '[class*="chat-permission-widget"]',
  '[class*="chat-ask-question"]',
  '[class*="chat-question-widget"]',
].join(',');

const COLLECT_WIDGETS_JS = `
  const SEL = ${JSON.stringify(INTERACTION_SELECTOR)};
  const isVisible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const candidates = Array.from(document.querySelectorAll(SEL)).filter(isVisible);
  const widgets = candidates.filter((el) => !candidates.some((other) => other !== el && other.contains(el)));
  const labelOf = (b) => (b.textContent || b.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim();
  const buttonsOf = (w) => Array.from(w.querySelectorAll('button, [role="button"]')).filter(isVisible);
`;

export class CommandExecutor {
  constructor(cdpClient) {
    this.cdp = cdpClient;
  }

  /** Send a chat message: focus input, clear, type, send. */
  async sendMessage(text) {
    const inputSel = selectors.composer.input;

    // Focus the input
    const focusRes = await this.cdp.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(inputSel)});
      if (!el) return { ok: false, error: 'input not found' };
      el.focus();
      // Clear existing content
      el.innerHTML = '';
      return { ok: true };
    })()`);

    if (!focusRes.ok) {
      throw new Error(`Cannot focus input: ${focusRes.error}`);
    }

    // Insert text via CDP (works with Monaco/contenteditable)
    await this.cdp.insertText(text);

    // Small delay then press Enter to send
    await new Promise(r => setTimeout(r, 150));

    // Try clicking send button first; fallback to Enter key
    const sendBtnSel = selectors.composer.sendButton;
    const sendRes = await this.cdp.evaluate(`(() => {
      const btn = document.querySelector(${JSON.stringify(sendBtnSel)});
      if (btn && !btn.disabled) {
        btn.click();
        return { ok: true, method: 'button' };
      }
      return { ok: false };
    })()`);

    if (!sendRes.ok) {
      // Fallback: press Enter
      await this.cdp.dispatchKey('keyDown', { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await this.cdp.dispatchKey('keyUp', { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    }

    return { ok: true };
  }

  /** Click the new chat button. */
  async newChat() {
    await this.cdp.click(selectors.toolbar.newChatButton);
    return { ok: true };
  }

  /** Stop generation - click stop button if present, or send Escape. */
  async stopGeneration() {
    const res = await this.cdp.evaluate(`(() => {
      const btns = document.querySelectorAll('button');
      for (const b of btns) {
        const cls = (b.className || '').toString();
        const aria = b.getAttribute('aria-label') || '';
        if (/stop|停止|中止/i.test(cls + aria)) {
          b.click();
          return { ok: true };
        }
      }
      return { ok: false };
    })()`);
    if (!res.ok) {
      // Fallback: Escape key
      await this.cdp.dispatchKey('keyDown', { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await this.cdp.dispatchKey('keyUp', { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
    return { ok: true };
  }

  /** Open the model selector dropdown (click the model trigger). */
  async openModelSelector() {
    const wasOpen = await this.cdp.evaluate(`(() => {
      return document.querySelector(${JSON.stringify(selectors.model.trigger)})?.getAttribute('aria-expanded') === 'true';
    })()`);
    if (wasOpen) return { openedByCommand: false };

    const result = await this.cdp.clickAt(selectors.model.trigger);
    if (!result.ok) throw new Error('Model selector not found or not visible');
    await new Promise((r) => setTimeout(r, 250));

    const opened = await this.cdp.evaluate(`(() => {
      return document.querySelector(${JSON.stringify(selectors.model.trigger)})?.getAttribute('aria-expanded') === 'true';
    })()`);
    if (!opened) throw new Error('Trae model menu did not open');
    return { openedByCommand: true };
  }

  /** Return the visible model choices from Trae's native selector. */
  async getModels() {
    const menu = await this.openModelSelector();
    let models = [];
    try {
      models = await this.cdp.evaluate(`(() => {
        const root = document.querySelector(${JSON.stringify(selectors.model.portal)});
        if (!root) return [];
        return Array.from(root.querySelectorAll('[role="option"][data-option-value]'))
          .filter((item) => {
            const rect = item.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && item.getAttribute('aria-disabled') !== 'true';
          })
          .map((item) => {
            const label = item.querySelector('.icube-model-select-portal-model-item-name');
            return {
              value: item.getAttribute('data-option-value') || '',
              label: (label?.textContent || item.textContent || '').replace(/\\s+/g, ' ').trim(),
              isCurrent: item.getAttribute('aria-selected') === 'true',
            };
          })
          .filter((item) => item.value && item.label);
      })()`);
    } finally {
      if (menu.openedByCommand) await this.cdp.clickAt(selectors.model.trigger);
    }
    if (!models?.length) return { ok: false, error: 'No model choices found in Trae selector' };
    return { ok: true, models };
  }

  /** Switch model by name (opens dropdown then clicks matching item). */
  async setModel(modelValue) {
    const menu = await this.openModelSelector();
    const target = String(modelValue || '');
    const point = await this.cdp.evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(selectors.model.portal)});
      if (!root) return null;
      const items = root.querySelectorAll('[role="option"][data-option-value]');
      for (const item of items) {
        const label = item.querySelector('.icube-model-select-portal-model-item-name');
        if (item.getAttribute('data-option-value') !== ${JSON.stringify(target)}
          || item.getAttribute('aria-disabled') === 'true') continue;
        item.scrollIntoView({ block: 'center' });
        const rect = item.getBoundingClientRect();
        return rect.width && rect.height
          ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, label: label?.textContent?.trim() || '' }
          : null;
      }
      return null;
    })()`);
    if (!point) {
      if (menu.openedByCommand) await this.cdp.clickAt(selectors.model.trigger);
      return { ok: false, error: 'model not found' };
    }
    await this.cdp.clickCoordinates(point.x, point.y);
    return { ok: true, model: point.label };
  }

  /** Approve a tool call. Clicks the approve button in the target widget. */
  async approve(widgetIndex = -1) {
    return this.clickInteractionButton(widgetIndex, /批准|同意|允许|确认|Approve|Allow|Yes/i);
  }

  /** Reject a tool call. */
  async reject(widgetIndex = -1) {
    return this.clickInteractionButton(widgetIndex, /拒绝|取消|否|Reject|Deny|No/i);
  }

  /** 选择某个交互卡片里的选项按钮（如让 AI 在若干方案中二选一）。 */
  async selectOption(widgetIndex, label) {
    const want = String(label || '');
    if (!want) return { ok: false, error: 'label required' };
    return this.cdp.evaluate(`(() => {
      ${COLLECT_WIDGETS_JS}
      const target = widgets[${Number(widgetIndex) || 0}];
      if (!target) return { ok: false, error: '未找到对应的交互卡片' };
      const buttons = buttonsOf(target);
      const btn = buttons.find((b) => labelOf(b) === ${JSON.stringify(want)})
        || buttons.find((b) => labelOf(b).includes(${JSON.stringify(want)}));
      if (!btn) return { ok: false, error: '未找到该选项' };
      btn.click();
      return { ok: true, label: labelOf(btn) };
    })()`);
  }

  /**
   * 在交互卡片中按文本匹配点击按钮。
   * widgetIndex < 0 时按顺序遍历所有可见卡片，找不到则回退到全页面按钮扫描。
   */
  async clickInteractionButton(widgetIndex, pattern) {
    const result = await this.cdp.evaluate(`(() => {
      ${COLLECT_WIDGETS_JS}
      const pattern = ${pattern.toString()};
      const order = ${widgetIndex >= 0 ? `[${widgetIndex}]` : 'widgets.map((_, i) => i)'};
      for (const i of order) {
        const w = widgets[i];
        if (!w) continue;
        for (const b of buttonsOf(w)) {
          const label = labelOf(b);
          if (pattern.test(label)) { b.click(); return { ok: true, label }; }
        }
      }
      // 回退：卡片选择器未命中时，扫描页面内所有可见按钮。
      const all = Array.from(document.querySelectorAll('button')).filter(isVisible);
      for (const b of all) {
        const label = labelOf(b);
        if (pattern.test(label)) { b.click(); return { ok: true, label }; }
      }
      return { ok: false, error: 'no matching button' };
    })()`);
    return result;
  }

  /** Switch to a chat session by title. Opens the history panel and clicks the match. */
  async switchSession(sessionTitle) {
    // Open the history panel only if it is not already showing.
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

    const res = await this.cdp.evaluate(`(() => {
      const S = ${JSON.stringify(selectors)};
      const target = ${JSON.stringify(sessionTitle)};
      const items = document.querySelectorAll(S.sessions.item);
      for (const item of items) {
        const titleEl = item.querySelector(S.sessions.title) || item;
        const title = (titleEl.textContent || '').trim();
        if (title === target || title.includes(target)) {
          item.click();
          return { ok: true, matched: title };
        }
      }
      return { ok: false, error: 'session not found' };
    })()`);

    if (!res.ok && !wasOpen) {
      await this.cdp.click(selectors.toolbar.historyButton);
    }
    return res;
  }
}
