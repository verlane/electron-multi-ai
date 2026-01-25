const { ipcRenderer } = require('electron');
const { PLATFORMS, TIMING } = require('./src/constants.js');

// ===== DOM Elements =====
const elements = {
  chatgpt: document.getElementById('chatgpt'),
  perplexity: document.getElementById('perplexity'),
  gemini: document.getElementById('gemini'),
  grok: document.getElementById('grok'),
  input: document.getElementById('chat-input'),
  sendButton: document.getElementById('send-btn'),
  settingsButton: document.getElementById('settings-btn'),
  settingsModal: document.getElementById('settings-modal'),
  settingsClose: document.getElementById('settings-close'),
  views: document.querySelector('.views'),
  slots: [
    document.getElementById('slot-1'),
    document.getElementById('slot-2'),
    document.getElementById('slot-3'),
    document.getElementById('slot-4')
  ]
};

// ===== Settings Manager =====
const STORAGE_KEY = 'multi-ai-settings';
const DEFAULT_SETTINGS = ['chatgpt', 'perplexity', 'grok', ''];

class SettingsManager {
  static selectedAIs = [...DEFAULT_SETTINGS];

  static init() {
    this.load();
    this.setupEventHandlers();
    this.applySettings();
  }

  static load() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        this.selectedAIs = JSON.parse(saved);
      }
    } catch (e) {
      console.error('Failed to load settings:', e);
    }
    elements.slots.forEach((slot, i) => {
      slot.value = this.selectedAIs[i] || '';
    });
    this.updateSlotOptions();
  }

  static save() {
    this.selectedAIs = elements.slots.map(slot => slot.value);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.selectedAIs));
    this.updateSlotOptions();
    this.applySettings();
  }

  static updateSlotOptions() {
    const selectedValues = this.selectedAIs.filter(ai => ai !== '');
    elements.slots.forEach((slot, i) => {
      const options = slot.querySelectorAll('option');
      options.forEach(option => {
        if (option.value === '' || option.value === this.selectedAIs[i]) {
          option.disabled = false;
        } else {
          option.disabled = selectedValues.includes(option.value);
        }
      });
    });
  }

  static setupEventHandlers() {
    elements.settingsButton.addEventListener('click', () => this.openModal());
    elements.settingsClose.addEventListener('click', () => this.closeModal());
    elements.settingsModal.addEventListener('click', (e) => {
      if (e.target === elements.settingsModal) this.closeModal();
    });
    elements.slots.forEach(slot => {
      slot.addEventListener('change', () => this.save());
    });
  }

  static openModal() {
    elements.settingsModal.classList.remove('hidden');
  }

  static closeModal() {
    elements.settingsModal.classList.add('hidden');
    elements.input.focus();
  }

  static applySettings() {
    const activeAIs = this.selectedAIs.filter(ai => ai !== '');
    const count = activeAIs.length;
    const allWebviews = ['chatgpt', 'perplexity', 'gemini', 'grok'];

    allWebviews.forEach(id => {
      const webview = elements[id];
      const slotIndex = this.selectedAIs.indexOf(id);
      if (slotIndex !== -1 && this.selectedAIs[slotIndex] !== '') {
        webview.classList.remove('hidden');
        webview.style.order = slotIndex;
      } else {
        webview.classList.add('hidden');
        webview.style.order = 99;
      }
    });

    elements.views.className = 'views';
    if (count > 0) {
      elements.views.classList.add(`layout-${count}`);
    }
  }

  static getActiveAIs() {
    return this.selectedAIs.filter(ai => ai !== '');
  }
}

// ===== Platform Handlers =====
class PlatformHandler {
  static async sendToChatGPT(message) {
    const config = PLATFORMS.CHATGPT;
    try {
      const result = await elements.chatgpt.executeJavaScript(`
        (() => {
          const findElement = (selectors) => {
            for (const selector of selectors) {
              const element = document.querySelector(selector);
              if (element) return element;
            }
            return null;
          };

          const editor = findElement(${JSON.stringify(config.selectors.editor)});
          if (!editor) {
            return { success: false, error: 'Editor not found' };
          }

          editor.focus();
          editor.innerHTML = '';

          const paragraph = document.createElement('p');
          paragraph.textContent = ${JSON.stringify(message)};
          editor.appendChild(paragraph);

          const inputEvent = new Event('input', { bubbles: true });
          editor.dispatchEvent(inputEvent);
          const changeEvent = new Event('change', { bubbles: true });
          editor.dispatchEvent(changeEvent);

          setTimeout(() => {
            const submitButton = findElement(${JSON.stringify(config.selectors.submitButton)}) ||
                                Array.from(document.querySelectorAll('button')).find(btn => {
                                  const svg = btn.querySelector('svg');
                                  return svg && svg.innerHTML.includes('M8.99992 16V6.41407');
                                });

            if (submitButton && !submitButton.disabled) {
              submitButton.click();
              console.log('ChatGPT submit button clicked successfully');
            } else {
              console.log('ChatGPT submit button not found or disabled');
            }
          }, ${config.submitDelay});

          return { success: true, message: 'Text input completed', finalContent: editor.innerHTML };
        })();
      `);

      console.log('ChatGPT input result:', result);
    } catch (error) {
      console.error('Error inputting message to ChatGPT:', error);
    }
  }

  static async sendToPerplexity(message) {
    const config = PLATFORMS.PERPLEXITY;
    try {
      const result = await elements.perplexity.executeJavaScript(`
        (() => {
          return new Promise((resolve) => {
            const findElement = (selectors) => {
              for (const selector of selectors) {
                const element = document.querySelector(selector);
                if (element) return element;
              }
              return null;
            };

            const updateReactState = (element, value) => {
              const reactKey = Object.keys(element).find(key => 
                key.startsWith('__reactInternalInstance') || key.startsWith('__reactFiber')
              );
              if (reactKey) {
                const reactInstance = element[reactKey];
                if (reactInstance && reactInstance.memoizedProps && reactInstance.memoizedProps.onChange) {
                  reactInstance.memoizedProps.onChange({ target: { value } });
                }
              }
            };

            const dispatchEvents = (element, eventTypes) => {
              eventTypes.forEach(eventType => {
                let event;
                if (eventType === 'keyup' || eventType === 'keydown') {
                  event = new KeyboardEvent(eventType, { bubbles: true, key: 'a' });
                } else {
                  event = new Event(eventType, { bubbles: true });
                }
                element.dispatchEvent(event);
              });
            };

            const attemptInput = (retryCount = 0) => {
              const editor = findElement(${JSON.stringify(config.selectors.editor)});


              if (!editor) {
                if (retryCount < ${config.retryCount}) {
                  console.log('Perplexity editor not found, retrying...', retryCount);
                  setTimeout(() => attemptInput(retryCount + 1), ${config.retryDelay});
                  return;
                }
                resolve({ success: false, error: 'Editor not found after retries' });
                return;
              }

              editor.focus();

              setTimeout(() => {
                const text = ${JSON.stringify(message)};

                if (editor.tagName === 'TEXTAREA') {
                  editor.value = '';
                  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
                  nativeInputValueSetter.call(editor, text);
                  dispatchEvents(editor, ['focus', 'input', 'change', 'keyup', 'keydown']);
                  updateReactState(editor, text);
                } else {
                  editor.innerHTML = '<p><br></p>';
                  const range = document.createRange();
                  const selection = window.getSelection();
                  const p = editor.querySelector('p');
                  if (p) {
                    range.setStart(p, 0);
                    range.collapse(true);
                    selection.removeAllRanges();
                    selection.addRange(range);
                  }

                  document.execCommand('insertText', false, text);

                  if (editor.innerHTML === '<p><br></p>' || !editor.textContent.includes(text)) {
                    editor.innerHTML = '<p>' + text + '</p>';
                    dispatchEvents(editor, ['input', 'keyup', 'change', 'blur', 'focus']);
                  }
                }

                setTimeout(() => {
                  const submitButton = findElement(${JSON.stringify(config.selectors.submitButton)});


                  if (submitButton) {
                    if (!submitButton.disabled) {
                      submitButton.click();
                      console.log('Perplexity submit button clicked successfully');
                    } else {
                      // Try to wait a bit more for button to become enabled
                      setTimeout(() => {
                        if (!submitButton.disabled) {
                          submitButton.click();
                          console.log('Perplexity submit button clicked after delay');
                        } else {
                          console.log('Perplexity submit button still disabled after delay');
                        }
                      }, 500);
                    }
                  } else {
                    console.log('Perplexity submit button not found');
                  }
                }, ${config.submitDelay});

                resolve({ 
                  success: true, 
                  message: 'Text input completed',
                  finalContent: editor.tagName === 'TEXTAREA' ? editor.value : editor.innerHTML,
                  editorType: editor.tagName,
                  retryCount: retryCount
                });
              }, ${config.focusDelay});
            };

            attemptInput();
          });
        })();
      `);

      console.log('Perplexity input result:', result);
    } catch (error) {
      console.error('Error inputting message to Perplexity:', error);
    }
  }

  static async sendToGrok(message) {
    const config = PLATFORMS.GROK;
    try {
      const result = await elements.grok.executeJavaScript(`
        (() => {
          const findElement = (selectors) => {
            for (const selector of selectors) {
              const element = document.querySelector(selector);
              if (element) return element;
            }
            return null;
          };

          const editor = findElement(${JSON.stringify(config.selectors.editor)});
          if (!editor) {
            return { success: false, error: 'Editor not found' };
          }

          editor.focus();
          editor.innerHTML = '';

          const paragraph = document.createElement('p');
          paragraph.textContent = ${JSON.stringify(message)};
          editor.appendChild(paragraph);

          const inputEvent = new Event('input', { bubbles: true });
          editor.dispatchEvent(inputEvent);
          const changeEvent = new Event('change', { bubbles: true });
          editor.dispatchEvent(changeEvent);

          setTimeout(() => {
            const submitButton = findElement(${JSON.stringify(config.selectors.submitButton)});

            if (submitButton && !submitButton.disabled) {
              submitButton.click();
              console.log('Grok submit button clicked successfully');
            } else {
              console.log('Grok submit button not found or disabled');
            }
          }, ${config.submitDelay});

          return { success: true, message: 'Text input completed', finalContent: editor.innerHTML };
        })();
      `);

      console.log('Grok input result:', result);
    } catch (error) {
      console.error('Error inputting message to Grok:', error);
    }
  }

  static async sendToGemini(message) {
    const config = PLATFORMS.GEMINI;
    try {
      const result = await elements.gemini.executeJavaScript(`
        (async () => {
          const findElement = (selectors) => {
            for (const selector of selectors) {
              const element = document.querySelector(selector);
              if (element) return element;
            }
            return null;
          };

          const sleep = (ms) => new Promise(r => setTimeout(r, ms));

          const editor = findElement(${JSON.stringify(config.selectors.editor)});
          if (!editor) {
            return { success: false, error: 'Editor not found' };
          }

          const text = ${JSON.stringify(message)};

          // Focus editor
          editor.focus();

          // Select all existing content
          const selection = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(editor);
          selection.removeAllRanges();
          selection.addRange(range);
          await sleep(50);

          // Delete selected content
          document.execCommand('delete', false);
          await sleep(50);

          // Insert text via execCommand (bypasses Trusted Types)
          document.execCommand('insertText', false, text);
          await sleep(100);

          // Click submit button
          const submitButton = findElement(${JSON.stringify(config.selectors.submitButton)});

          if (submitButton) {
            const isDisabled = submitButton.getAttribute('aria-disabled') === 'true';
            if (!isDisabled) {
              submitButton.click();
              return { success: true, message: 'Sent' };
            } else {
              // Wait and retry
              await sleep(300);
              const btn = findElement(${JSON.stringify(config.selectors.submitButton)});
              if (btn && btn.getAttribute('aria-disabled') !== 'true') {
                btn.click();
                return { success: true, message: 'Sent after delay' };
              }
              return { success: false, error: 'Button still disabled' };
            }
          }
          return { success: false, error: 'Submit button not found' };
        })();
      `);

      console.log('Gemini input result:', result);
    } catch (error) {
      console.error('Error inputting message to Gemini:', error);
    }
  }
}

// ===== Input Management =====
class InputManager {
  static setupEventHandlers() {
    elements.input.addEventListener('keydown', this.handleKeydown);
    elements.sendButton.addEventListener('click', this.handleSendClick);
  }

  static handleKeydown(e) {
    if (e.isComposing) {
      return;
    }

    if (!e.ctrlKey && !e.shiftKey && e.key === 'Enter') {
      InputManager.sendMessage();
      e.preventDefault();
    }
  }

  static handleSendClick() {
    InputManager.sendMessage();
  }

  static sendMessage() {
    const message = elements.input.value.trim();
    if (message) {
      ipcRenderer.send('send-message', message);
      elements.input.value = '';
      InputManager.focus();
    }
  }

  static focus() {
    elements.input.focus();
  }
}

// ===== IPC Event Handlers =====
class IPCEventManager {
  static setupEventHandlers() {
    ipcRenderer.on('focus-chat', () => InputManager.focus());
    ipcRenderer.on('preload-space', this.handlePreloadSpace);
    ipcRenderer.on('clear-preload', this.handleClearPreload);
    ipcRenderer.on('dispatch-message', MessageDispatcher.handle);
  }

  static handlePreloadSpace() {
    elements.input.value = ' ';
    elements.input.focus();
  }

  static handleClearPreload() {
    if (elements.input.value === ' ') {
      elements.input.value = '';
    }
  }
}

// ===== Message Dispatcher =====
class MessageDispatcher {
  static platformHandlers = {
    chatgpt: PlatformHandler.sendToChatGPT.bind(PlatformHandler),
    perplexity: PlatformHandler.sendToPerplexity.bind(PlatformHandler),
    gemini: PlatformHandler.sendToGemini.bind(PlatformHandler),
    grok: PlatformHandler.sendToGrok.bind(PlatformHandler)
  };

  static async handle(_, message) {
    try {
      const activeAIs = SettingsManager.getActiveAIs();
      const promises = activeAIs
        .filter(ai => MessageDispatcher.platformHandlers[ai])
        .map(ai => MessageDispatcher.platformHandlers[ai](message));

      await Promise.allSettled(promises);
      InputManager.focus();
    } catch (error) {
      console.error('Error dispatching messages:', error);
    }
  }
}

// ===== Modal Management =====
class ModalManager {
  static startAutoClose() {
    const closeModalInterval = setInterval(() => {
      elements.perplexity.executeJavaScript(`(() => {
        const btn = document.querySelector('[data-testid="close-modal"]');
        if (btn) {
          btn.click();
          return 'clicked';
        }
        return 'button not found';
      })();`).then(result => {
        console.log('Modal close result:', result);
        if (result === 'clicked') {
          clearInterval(closeModalInterval);
        }
      });
    }, TIMING.MODAL_CHECK_INTERVAL);
  }
}

// ===== App Initialization =====
window.addEventListener('DOMContentLoaded', () => {
  SettingsManager.init();
  InputManager.setupEventHandlers();
  IPCEventManager.setupEventHandlers();
  ModalManager.startAutoClose();

  setTimeout(() => {
    InputManager.focus();
  }, TIMING.INITIAL_FOCUS_DELAY);
});
