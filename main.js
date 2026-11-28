'use strict';
const { Plugin, Notice, setIcon, PluginSettingTab, Setting } = require('obsidian');

// 既知の入力エラーだけを利用者へ通知し、内部API例外の詳細は露出させない。
class DisplayError extends Error {}

function bounds(items) {
  const boxes = [...items].map(n => n.getBBox());
  if (!boxes.length) throw new DisplayError('There is nothing to display.');
  for (const b of boxes) {
    if (!b || !['minX', 'minY', 'maxX', 'maxY'].every(k => Number.isFinite(b[k])) || b.maxX < b.minX || b.maxY < b.minY) {
      throw new DisplayError('Cannot read the selected bounds.');
    }
  }
  const b = { minX: Math.min(...boxes.map(b => b.minX)), minY: Math.min(...boxes.map(b => b.minY)), maxX: Math.max(...boxes.map(b => b.maxX)), maxY: Math.max(...boxes.map(b => b.maxY)) };
  if (b.maxX === b.minX) { b.minX -= .5; b.maxX += .5; }
  if (b.maxY === b.minY) { b.minY -= .5; b.maxY += .5; }
  return b;
}
const afterLayout = win => new Promise(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
const appSessions = new WeakMap();
function fitCanvas(view, bbox) {
  const c = view.canvas; c.onResize(); c.zoomToBbox(bbox);
  const rect = c.canvasRect;
  if (!rect || ![rect.width, rect.height].every(n => Number.isFinite(n) && n > 0)) throw new DisplayError('Cannot read the Canvas display area.');
  const width = bbox.maxX - bbox.minX, height = bbox.maxY - bbox.minY;
  const scale = Math.min(rect.width / (width * 1.1), rect.height / (height * 1.1));
  if (!Number.isFinite(scale) || scale <= 0) throw new DisplayError('Cannot calculate the Canvas display scale.');
  c.setViewport(bbox.minX + width / 2, bbox.minY + height / 2, Math.log2(scale));
}


class FullscreenController {
  constructor(view, notify, changed = () => {}) {
    this.view = view;
    this.doc = view.containerEl.ownerDocument;
    this.notify = notify;
    this.changed = changed;
    this.session = null;
    this.disposed = false;
    this.onFullscreen = () => {
      const s = this.session;
      if (!s) return;
      const el = this.view.containerEl;
      const action = this.doc.fullscreenElement === el
        ? (this.disposed ? this.exit() : this.fit(s))
        : (!el.matches(':fullscreen') && s.entered ? this.restore(s) : Promise.resolve());
      action.catch(() => this.recover(s));
    };
    this.doc.addEventListener('fullscreenchange', this.onFullscreen);
  }
  async enter(mode) {
    if (this.disposed) return;
    if (this.session) { this.notify('Fullscreen is already starting or active. Exit before trying again.'); return; }
    const el = this.view.containerEl, c = this.view.canvas;
    if (appSessions.has(this.doc) || this.doc.fullscreenElement) { this.notify('Exit the other fullscreen view before trying again.'); return; }
    if (typeof el.requestFullscreen !== 'function' || !this.doc.fullscreenEnabled) { this.notify('Fullscreen is not supported in this environment.'); return; }
    let bbox;
    try {
      const items = mode === 'selection' ? c.selection : c.nodes.values();
      if (mode === 'selection' && !c.selection.size) throw new DisplayError('Select a group or card first.');
      if (mode !== 'selection' && !c.nodes.size) throw new DisplayError('Cannot display an empty Canvas.');
      bbox = bounds(items);
      if (![c.x, c.y, c.zoom].every(Number.isFinite)) throw new DisplayError('Cannot read the original viewport.');
    } catch (error) { this.notify(error instanceof DisplayError ? error.message : 'The Canvas display API is not supported.'); return; }
    const s = { x: c.x, y: c.y, zoom: c.zoom, bbox, entered: false, fitted: false };
    this.session = s;
    try {
      // ユーザー操作の有効期間を保つため、この呼出しより前にawaitしない。
      await el.requestFullscreen();
      if (this.session !== s) {
        if (this.doc.fullscreenElement === el) await this.doc.exitFullscreen();
        return;
      }
      if (this.doc.fullscreenElement !== el || this.disposed) { await this.exit(); return; }
      await this.fit(s);
    } catch (error) {
      await this.recover(s, error instanceof DisplayError ? undefined : 'Could not start fullscreen. Try pressing the button again.');
    }
  }
  async fit(s) {
    if (s.fitted || s.fitting || this.session !== s) return;
    s.fitting = true; s.entered = true;
    try {
      this.changed(true);
      await afterLayout(this.doc.defaultView);
      if (this.session !== s || this.doc.fullscreenElement !== this.view.containerEl) return;
      fitCanvas(this.view, s.bbox);
      s.fitted = true;
    } finally { s.fitting = false; }
  }
  async restore(s) {
    if (this.session !== s || s.restoring) return;
    s.restoring = true;
    await afterLayout(this.doc.defaultView);
    if (this.session !== s) return;
    let failed = false;
    try { this.view.canvas.onResize(); } catch (_) { failed = true; }
    try { this.view.canvas.setViewport(s.x, s.y, s.zoom); } catch (_) { failed = true; }
    this.session = null;
    this.changed(false);
    if (this.disposed) this.doc.removeEventListener('fullscreenchange', this.onFullscreen);
    if (failed) this.notify('Could not fully restore the original viewport. Check Canvas API compatibility.');
  }
  async recover(s, message = 'The Canvas display operation failed. Exiting fullscreen.') {
    if (s.recovering || this.session !== s) return;
    s.recovering = true;
    this.notify(message);
    await this.exit();
  }
  async exit() {
    const s = this.session;
    if (!s) return true;
    const el = this.view.containerEl;
    if (this.doc.fullscreenElement !== el && el.matches(':fullscreen')) {
      this.notify('Exit the other fullscreen view before exiting Canvas fullscreen.');
      return false;
    }
    if (this.doc.fullscreenElement === el) {
      try { await this.doc.exitFullscreen(); }
      catch (_) { this.notify('Could not exit fullscreen. Press Esc.'); return false; }
    }
    await this.restore(s);
    return true;
  }
  async dispose() {
    this.disposed = true;
    await this.exit();
    // 解除が拒否された場合も、後のEscによる解除で復元する経路は残す。
    if (!this.session) this.doc.removeEventListener('fullscreenchange', this.onFullscreen);
  }
}

const APP_GEOMETRY = ['--canvas-fullscreen-app-left', '--canvas-fullscreen-app-top', '--canvas-fullscreen-app-width', '--canvas-fullscreen-app-height'];
const hasModal = doc => !!doc.querySelector('dialog[open], .modal-container');
class AppMaximizeController {
  constructor(view, notify) { this.view = view; this.doc = view.containerEl.ownerDocument; this.notify = notify; this.session = null; this.disposed = false; }
  area(host) {
    const win = this.doc.defaultView, r = host.getBoundingClientRect();
    if (![r.left, r.top, r.width, r.height].every(Number.isFinite) || r.width <= 0 || r.height <= 0) throw new DisplayError('Cannot read the Obsidian work area.');
    let left = Math.max(0, r.left), top = Math.max(0, r.top), right = Math.min(win.innerWidth, r.right), bottom = Math.min(win.innerHeight, r.bottom);
    const title = this.doc.querySelector('.titlebar')?.getBoundingClientRect();
    if (title?.width > 0 && title.height > 0) top = Math.max(top, title.bottom);
    const status = this.doc.querySelector('.status-bar')?.getBoundingClientRect();
    if (status?.width > 0 && status.height > 0 && status.top > top && status.bottom >= bottom - 1) bottom = Math.min(bottom, status.top);
    if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) throw new DisplayError('Cannot read the Obsidian work area.');
    return [left, top, right - left, bottom - top];
  }
  async enter(mode) {
    if (this.disposed) return;
    if (this.session) {
      if (this.session.mode === mode && this.session.fitted) await this.exit();
      else this.notify('A Canvas view is already starting or active. Exit before trying again.');
      return;
    }
    const el = this.view.containerEl, c = this.view.canvas, win = this.doc.defaultView;
    if (typeof el.showPopover !== 'function' || typeof el.hidePopover !== 'function' || el.hasAttribute('popover')) { this.notify('Maximize in Obsidian is not supported for this view.'); return; }
    try {
      if (appSessions.has(this.doc) || this.doc.fullscreenElement || hasModal(this.doc) || this.doc.querySelector('[popover]:popover-open')) { this.notify('Exit the other expanded view or dialog before trying again.'); return; }
    } catch (_) { this.notify('Maximize in Obsidian is not supported for this view.'); return; }
    let s;
    try {
      const host = el.closest('.workspace');
      if (!host) throw new DisplayError('Cannot read the Obsidian work area.');
      if (mode === 'selection' && !c.selection.size) throw new DisplayError('Select a group or card first.');
      if (mode !== 'selection' && !c.nodes.size) throw new DisplayError('Cannot display an empty Canvas.');
      const bbox = bounds(mode === 'selection' ? c.selection : c.nodes.values());
      if (![c.x, c.y, c.zoom].every(Number.isFinite)) throw new DisplayError('Cannot read the original viewport.');
      const area = this.area(host), inline = el.style;
      s = {mode, host, bbox, x:c.x, y:c.y, zoom:c.zoom, css:APP_GEOMETRY.map(k=>[inline.getPropertyValue(k),inline.getPropertyPriority(k)]), popover:el.getAttribute('popover'), tabindex:el.getAttribute('tabindex'), focus:this.doc.activeElement, fitted:false};
      this.session = s; appSessions.set(this.doc, this);
      const geometry = values => values.forEach((v,i)=>inline.setProperty(APP_GEOMETRY[i], `${v}px`));
      geometry(area); el.classList.add('canvas-fullscreen-app-active'); el.setAttribute('popover', 'manual'); el.setAttribute('tabindex', '-1');
      s.key = event => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || this.doc.fullscreenElement || hasModal(this.doc)) return;
        if (event.target?.closest?.('input, textarea, [contenteditable="true"], [contenteditable=""]')) return;
        event.preventDefault(); event.stopPropagation(); this.exit();
      };
      s.fullscreen = () => { if (this.disposed && !this.doc.fullscreenElement) this.exit(); };
      s.toggle = event => { if (event.target === el && event.newState === 'closed') this.exit(); };
      s.resize = () => {
        if (this.session !== s || s.resizing || this.disposed) return;
        s.resizing = true;
        Promise.resolve().then(async()=>{
          if (this.session !== s) return;
          geometry(this.area(host)); await afterLayout(win);
          if (this.session === s && el.matches(':popover-open')) fitCanvas(this.view, s.bbox);
        }).catch(()=>{this.notify('The Canvas display operation failed. Restoring the original view.');this.exit();}).finally(()=>{s.resizing=false;});
      };
      this.doc.addEventListener('keydown', s.key); this.doc.addEventListener('fullscreenchange', s.fullscreen); el.addEventListener('toggle', s.toggle); win.addEventListener('resize', s.resize);
      if (typeof win.ResizeObserver === 'function') { s.observer = new win.ResizeObserver(s.resize); s.observer.observe(host); }
      el.showPopover();
      if (!el.matches(':popover-open')) throw new DisplayError('Could not maximize the Canvas in Obsidian.');
      el.focus({preventScroll:true}); await afterLayout(win);
      if (this.session !== s || this.disposed) return;
      if (!el.matches(':popover-open')) throw new DisplayError('Could not maximize the Canvas in Obsidian.');
      fitCanvas(this.view, bbox); s.fitted = true;
    } catch (error) {
      this.notify(error instanceof DisplayError ? error.message : 'Could not maximize the Canvas in Obsidian.');
      if (s && this.session === s) await this.exit();
    }
  }
  async exit() {
    const s = this.session;
    if (!s || s.restoring) return true;
    if (this.doc.fullscreenElement) { if (!this.disposed) this.notify('Exit the other fullscreen view first.'); return false; }
    s.restoring = true;
    const el = this.view.containerEl, win = this.doc.defaultView, inline = el.style;
    this.doc.removeEventListener('keydown', s.key); this.doc.removeEventListener('fullscreenchange', s.fullscreen); el.removeEventListener('toggle', s.toggle); win.removeEventListener('resize', s.resize); s.observer?.disconnect();
    try { if (el.matches(':popover-open')) el.hidePopover(); } catch (_) { this.notify('Could not close the expanded view.'); }
    if (s.popover === null) el.removeAttribute('popover'); else el.setAttribute('popover', s.popover);
    if (s.tabindex === null) el.removeAttribute('tabindex'); else el.setAttribute('tabindex', s.tabindex);
    el.classList.remove('canvas-fullscreen-app-active');
    APP_GEOMETRY.forEach((key,i)=>{const [value,priority]=s.css[i];if(value)inline.setProperty(key,value,priority);else inline.removeProperty(key);});
    await afterLayout(win);
    let failed = false;
    try { this.view.canvas.onResize(); } catch (_) { failed = true; }
    try { this.view.canvas.setViewport(s.x,s.y,s.zoom); } catch (_) { failed = true; }
    this.session = null; if (appSessions.get(this.doc) === this) appSessions.delete(this.doc);
    if (s.focus?.isConnected) { try { s.focus.focus({preventScroll:true}); } catch (_) {} }
    if (failed) this.notify('Could not fully restore the original viewport. Check Canvas API compatibility.');
    return true;
  }
  async dispose() { this.disposed = true; await this.exit(); }
}
function normalizeSettings(value) {
  return {displayMode: value && !Array.isArray(value) && value.displayMode === 'fullscreen' ? 'fullscreen' : 'app'};
}
class CanvasFullscreenSettingsTab extends PluginSettingTab {
  display() {
    this.containerEl.replaceChildren();
    new Setting(this.containerEl).setName('Display mode').setDesc('Applies to both Canvas icons. Saved for this vault; configuration sync may share it with your other devices.').addDropdown(dropdown => {
      dropdown.addOption('app', 'Maximize in Obsidian').addOption('fullscreen', 'Fullscreen').setValue(this.plugin.settings.displayMode).onChange(async value => {
        await this.plugin.setDisplayMode(value); dropdown.setValue(this.plugin.settings.displayMode);
      });
    });
  }
}

module.exports = class CanvasFullscreenTrial extends Plugin {
  async loadSettings() {
    this.saveQueue ||= Promise.resolve();
    try { this.settings = normalizeSettings(await this.loadData()); }
    catch (_) { this.settings = normalizeSettings(null); new Notice('Could not load display settings. Using Maximize in Obsidian.'); }
  }
  async setDisplayMode(mode) {
    if (!['app', 'fullscreen'].includes(mode)) return false;
    this.saveQueue ||= Promise.resolve();
    this.saveQueue = this.saveQueue.then(async()=>{
      try { await this.saveData({displayMode:mode}); this.settings = {displayMode:mode}; for (const entry of this.entries?.values() || []) entry.updateLabels(); return true; }
      catch (_) { new Notice('Could not save display settings. The previous mode is unchanged.'); return false; }
    });
    return this.saveQueue;
  }
  async onload() {
    this.stopped = false;
    this.entries = new Map();
    await this.loadSettings();
    if (this.stopped) return;
    this.addSettingTab(new CanvasFullscreenSettingsTab(this.app, this));
    this.refresh = () => {
      if (this.stopped) return;
      const live = new Set(this.app.workspace.getLeavesOfType('canvas').map(l => l.view));
      for (const [view, entry] of this.entries) {
        if (!live.has(view)) { entry.cleanup(); this.entries.delete(view); }
      }
      for (const view of live) {
        if (this.entries.has(view) || !view.canvas) continue;
        const host = view.containerEl.querySelector('.canvas-controls');
        if (!host) continue;
        const doc = host.ownerDocument;
        const group = doc.createElement('div');
        group.className = 'canvas-control-group mod-raised canvas-fullscreen-trial';
        const button = (label, icon, callback, className = 'clickable-icon') => {
          const b = doc.createElement('button'); b.type = 'button';
          b.className = className; b.title = label; b.setAttribute('aria-label', label);
          b.setAttribute('data-tooltip-position', 'top'); setIcon(b, icon);
          // Canvas本体の選択処理へ伝播させず、現在の選択を保つ。
          b.addEventListener('pointerdown', e => e.stopPropagation());
          b.addEventListener('mousedown', e => { e.stopPropagation(); e.preventDefault(); });
          b.addEventListener('click', e => { e.stopPropagation(); callback(); });
          return b;
        };
        const controller = new FullscreenController(view, message => new Notice(message), active => {
          view.containerEl.classList.toggle('canvas-fullscreen-trial-active', active);
        });
        const appController = new AppMaximizeController(view, message => new Notice(message));
        const start = mode => {
          if (appController.session) return appController.enter(mode);
          if (controller.session) return controller.enter(mode);
          return this.settings.displayMode === 'fullscreen' ? controller.enter(mode) : appController.enter(mode);
        };
        const allButton = button('Fullscreen canvas', 'expand', () => start('all'), 'canvas-control-item clickable-icon');
        group.appendChild(allButton);
        const selectionButton = button('Fullscreen selection', 'expand', () => start('selection'));
        const updateLabels = () => {
          const labels = this.settings.displayMode === 'fullscreen' ? ['Fullscreen canvas','Fullscreen selection'] : ['Maximize canvas in Obsidian','Maximize selection in Obsidian'];
          [allButton,selectionButton].forEach((b,i)=>{b.title=labels[i];b.setAttribute('aria-label',labels[i]);});
        };
        updateLabels();
        selectionButton.classList.add('canvas-fullscreen-selection');
        let disposed = false;
        const syncSelection = () => {
          if (disposed || this.stopped) return;
          // 文言や言語に依存せず、実アプリの標準ズームアイコンを目印にする。
          const menu = view.containerEl.querySelector('.canvas-menu');
          const zoom = menu?.querySelector('svg.zoom-to-selection')?.closest('button');
          if (!view.canvas.selection.size || !zoom || zoom.parentElement !== menu) {
            if (selectionButton.parentElement) selectionButton.remove();
            return;
          }
          if (zoom.nextElementSibling !== selectionButton) zoom.after(selectionButton);
        };
        const observer = new doc.defaultView.MutationObserver(syncSelection);
        observer.observe(view.containerEl, {childList: true, subtree: true});
        host.prepend(group); syncSelection();
        this.entries.set(view, {controller, appController, group, updateLabels, cleanup: () => {
          disposed = true; observer.disconnect(); selectionButton.remove(); group.remove();
          appController.dispose(); controller.dispose(); view.containerEl.classList.remove('canvas-fullscreen-trial-active');
        }});
      }
    };
    this.registerEvent(this.app.workspace.on('layout-change', this.refresh));
    this.app.workspace.onLayoutReady(this.refresh);
  }
  onunload() {
    this.stopped = true;
    for (const entry of this.entries.values()) entry.cleanup();
    this.entries.clear();
  }
};
module.exports.FullscreenController = FullscreenController;
module.exports.bounds = bounds;

module.exports.AppMaximizeController = AppMaximizeController;
module.exports.normalizeSettings = normalizeSettings;
