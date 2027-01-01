/**
 * Single-owner UI Screen & Modal Stack with Focus-on-Open, Focus Trap, and Focus Restore.
 * Replaces ad-hoc boolean / Escape if-else chains for Game UI/UX accessibility & gamepad navigation.
 */

const FOCUSABLE_SELECTOR = [
  'button:not([disabled]):not([hidden])',
  'a[href]:not([hidden])',
  'input:not([disabled]):not([type="hidden"]):not([hidden])',
  'select:not([disabled]):not([hidden])',
  'textarea:not([disabled]):not([hidden])',
  '[tabindex]:not([tabindex="-1"]):not([hidden])',
].join(", ");

function getVisibleFocusables(root) {
  if (!root || typeof root.querySelectorAll !== "function") return [];
  const all = [...root.querySelectorAll(FOCUSABLE_SELECTOR)];
  return all.filter((el) => {
    if (el.hidden || el.closest?.("[hidden]")) return false;
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
    }
    return true;
  });
}

/**
 * Pure stack state manager (Node unit-testable without DOM).
 */
export class ScreenStackModel {
  constructor() {
    this._stack = [];
  }

  get size() {
    return this._stack.length;
  }

  top() {
    return this._stack.length ? this._stack[this._stack.length - 1] : null;
  }

  has(id) {
    return this._stack.some((entry) => entry.id === id);
  }

  ids() {
    return this._stack.map((e) => e.id);
  }

  push(entry) {
    if (!entry?.id) return false;
    const existingIdx = this._stack.findIndex((e) => e.id === entry.id);
    if (existingIdx >= 0) {
      this._stack.splice(existingIdx, 1);
    }
    this._stack.push(entry);
    return true;
  }

  pop() {
    return this._stack.pop() || null;
  }

  remove(id) {
    const idx = this._stack.findIndex((e) => e.id === id);
    if (idx < 0) return null;
    return this._stack.splice(idx, 1)[0] || null;
  }

  clear() {
    const removed = [...this._stack];
    this._stack.length = 0;
    return removed;
  }
}

export class UiScreenStack {
  constructor({ fallbackFocusEl = null, onChange = null } = {}) {
    this.model = new ScreenStackModel();
    this.fallbackFocusEl = fallbackFocusEl;
    this.onChange = onChange;
    this._boundKeydown = this._onKeydown.bind(this);
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this._boundKeydown, true);
    }
  }

  get size() {
    return this.model.size;
  }

  top() {
    return this.model.top();
  }

  has(id) {
    return this.model.has(id);
  }

  /**
   * Push a screen/modal/popover onto the stack, save previous focus, and focus its first interactive control.
   */
  push(id, { element = null, close = null, trapFocus = true, autoFocus = true, isModal = true } = {}) {
    if (!id) return false;
    const prevFocus = typeof document !== "undefined" ? document.activeElement : null;
    const entry = {
      id,
      element,
      close,
      trapFocus: Boolean(trapFocus),
      isModal: Boolean(isModal),
      prevFocus,
    };
    this.model.push(entry);
    if (autoFocus && element) {
      this._focusFirst(element);
    }
    this.onChange?.(this.model.ids());
    return true;
  }

  /**
   * Pop the top-most screen, invoke its close callback, and restore focus to the screen beneath or canvas.
   */
  pop({ invokeClose = true } = {}) {
    const popped = this.model.pop();
    if (!popped) return null;
    if (invokeClose && typeof popped.close === "function") {
      try {
        popped.close();
      } catch {}
    }
    this._restoreFocus(popped);
    this.onChange?.(this.model.ids());
    return popped;
  }

  /**
   * Remove a specific screen if it was closed externally (e.g., backdrop click or close button).
   */
  remove(id, { restoreFocus = true } = {}) {
    const removed = this.model.remove(id);
    if (!removed) return null;
    if (restoreFocus) this._restoreFocus(removed);
    this.onChange?.(this.model.ids());
    return removed;
  }

  closeAll({ keep = null } = {}) {
    const kept = [];
    while (this.model.size > 0) {
      const top = this.model.pop();
      if (!top) break;
      if (keep && top.id === keep) {
        kept.push(top);
        continue;
      }
      if (typeof top.close === "function") {
        try {
          top.close();
        } catch {}
      }
    }
    for (const k of kept) this.model.push(k);
    if (!kept.length) {
      this.fallbackFocusEl?.focus?.();
    }
    this.onChange?.(this.model.ids());
  }

  /**
   * Move focus within the top-most screen (used by Gamepad D-pad / Left Stick).
   */
  moveFocus(delta = 1) {
    const top = this.model.top();
    if (!top?.element) return false;
    const focusables = getVisibleFocusables(top.element);
    if (!focusables.length) return false;
    const active = typeof document !== "undefined" ? document.activeElement : null;
    const curIdx = focusables.indexOf(active);
    const nextIdx = curIdx < 0
      ? (delta >= 0 ? 0 : focusables.length - 1)
      : (curIdx + delta + focusables.length) % focusables.length;
    focusables[nextIdx]?.focus?.({ preventScroll: false });
    return true;
  }

  activateFocused() {
    const top = this.model.top();
    if (!top?.element || typeof document === "undefined") return false;
    const active = document.activeElement;
    if (active && top.element.contains(active) && typeof active.click === "function") {
      active.click();
      return true;
    }
    const first = getVisibleFocusables(top.element)[0];
    if (first && typeof first.click === "function") {
      first.focus?.();
      first.click();
      return true;
    }
    return false;
  }

  _focusFirst(element) {
    if (!element) return;
    const focusables = getVisibleFocusables(element);
    if (focusables.length > 0) {
      focusables[0].focus?.({ preventScroll: true });
    } else if (typeof element.focus === "function") {
      if (!element.hasAttribute("tabindex")) element.setAttribute("tabindex", "-1");
      element.focus({ preventScroll: true });
    }
  }

  _restoreFocus(popped) {
    const nextTop = this.model.top();
    if (nextTop?.element) {
      this._focusFirst(nextTop.element);
      return;
    }
    const prev = popped?.prevFocus;
    if (prev && typeof prev.focus === "function" && prev.isConnected && !prev.hidden && !prev.closest?.("[hidden]")) {
      prev.focus({ preventScroll: true });
      return;
    }
    this.fallbackFocusEl?.focus?.({ preventScroll: true });
  }

  _onKeydown(ev) {
    const top = this.model.top();
    if (!top?.trapFocus || !top.element || ev.key !== "Tab") return;
    const focusables = getVisibleFocusables(top.element);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (ev.shiftKey) {
      if (active === first || !top.element.contains(active)) {
        ev.preventDefault();
        last.focus();
      }
    } else if (active === last || !top.element.contains(active)) {
      ev.preventDefault();
      first.focus();
    }
  }

  dispose() {
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", this._boundKeydown, true);
    }
    this.model.clear();
  }
}
