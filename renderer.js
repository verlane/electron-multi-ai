const { ipcRenderer } = require('electron');

const STORAGE_KEY = 'multi-ai-settings';
const DEFAULT_SETTINGS = ['chatgpt', 'perplexity', 'grok', ''];

const elements = {
  input: document.getElementById('chat-input'),
  sendButton: document.getElementById('send-btn'),
  settingsButton: document.getElementById('settings-btn'),
  settingsModal: document.getElementById('settings-modal'),
  settingsClose: document.getElementById('settings-close'),
  slots: [
    document.getElementById('slot-1'),
    document.getElementById('slot-2'),
    document.getElementById('slot-3'),
    document.getElementById('slot-4'),
  ],
};

// ===== Settings Manager =====
class SettingsManager {
  static selectedAIs = [...DEFAULT_SETTINGS];

  static init() {
    this.load();
    this.setupEventHandlers();
    this.notifyMain();
  }

  static load() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) this.selectedAIs = JSON.parse(saved);
    } catch (e) {
      this.selectedAIs = [...DEFAULT_SETTINGS];
    }
    elements.slots.forEach((slot, i) => { slot.value = this.selectedAIs[i] || ''; });
    this.updateSlotOptions();
  }

  static save() {
    this.selectedAIs = elements.slots.map(slot => slot.value);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.selectedAIs));
    this.updateSlotOptions();
    this.notifyMain();
  }

  static notifyMain() {
    ipcRenderer.send('settings-changed', this.selectedAIs);
  }

  static updateSlotOptions() {
    const selected = this.selectedAIs.filter(ai => ai !== '');
    elements.slots.forEach((slot, i) => {
      slot.querySelectorAll('option').forEach(opt => {
        opt.disabled = opt.value !== '' && opt.value !== this.selectedAIs[i] && selected.includes(opt.value);
      });
    });
  }

  static setupEventHandlers() {
    elements.settingsButton.addEventListener('click', () => this.openModal());
    elements.settingsClose.addEventListener('click', () => this.closeModal());
    elements.settingsModal.addEventListener('click', (e) => {
      if (e.target === elements.settingsModal) this.closeModal();
    });
    elements.slots.forEach(slot => slot.addEventListener('change', () => this.save()));
  }

  static openModal() {
    // Hide BrowserViews so the HTML modal is visible above them
    ipcRenderer.send('hide-views');
    elements.settingsModal.classList.remove('hidden');
  }

  static closeModal() {
    elements.settingsModal.classList.add('hidden');
    ipcRenderer.send('show-views');
    InputManager.focus();
  }
}

// ===== Input Manager =====
class InputManager {
  static composing = false;

  static setupEventHandlers() {
    elements.input.addEventListener('keydown', this.handleKeydown);
    elements.sendButton.addEventListener('click', () => this.sendMessage());
    elements.input.addEventListener('compositionstart', () => { InputManager.composing = true; });
    elements.input.addEventListener('compositionend', () => { InputManager.composing = false; });
    document.addEventListener('keydown', this.handleGlobalKeydown);
  }

  static handleKeydown(e) {
    if (e.isComposing) return;
    if (!e.ctrlKey && !e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      InputManager.sendMessage();
    }
  }

  static handleGlobalKeydown(e) {
    if (e.ctrlKey && e.key === 'r') {
      e.preventDefault();
      ipcRenderer.send('reload-views', e.shiftKey);
    }
  }

  static sendMessage() {
    const message = elements.input.value.trim();
    if (!message) return;
    ipcRenderer.send('send-message', message);
    elements.input.value = '';
    this.focus();
  }

  static focus() {
    elements.input.focus();
  }

  static restoreIMEFocus() {
    // Ask main process to reclaim TSF context, then focus input
    ipcRenderer.send('reclaim-focus');
    setTimeout(() => {
      elements.input.focus();
      elements.input.click();
      const len = elements.input.value.length;
      elements.input.setSelectionRange(len, len);
    }, 80);
  }
}

// ===== IPC Handlers =====
ipcRenderer.on('focus-input', () => InputManager.restoreIMEFocus());

// ===== Initialization =====
window.addEventListener('DOMContentLoaded', () => {
  SettingsManager.init();
  InputManager.setupEventHandlers();
  InputManager.focus();
});
