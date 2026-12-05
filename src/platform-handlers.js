const { PLATFORMS } = require('./constants.js');

const findElement = `
  const findElement = (selectors) => {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el) return el;
    }
    return null;
  };
`;

const pressEnter = `
  const pressEnter = (el) => {
    ['keydown', 'keypress', 'keyup'].forEach(type => el.dispatchEvent(
      new KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13, which: 13 })
    ));
  };
`;

async function sendToChatGPT(webContents, message) {
  const config = PLATFORMS.CHATGPT;
  return webContents.executeJavaScript(`
    (() => {
      ${findElement}
      const editor = findElement(${JSON.stringify(config.selectors.editor)});
      if (!editor) return { success: false, error: 'Editor not found' };

      editor.focus();
      editor.innerHTML = '';
      const p = document.createElement('p');
      p.textContent = ${JSON.stringify(message)};
      editor.appendChild(p);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));

      setTimeout(() => {
        const btn = findElement(${JSON.stringify(config.selectors.submitButton)}) ||
          Array.from(document.querySelectorAll('button')).find(b => {
            const svg = b.querySelector('svg');
            return svg && svg.innerHTML.includes('M8.99992 16V6.41407');
          });
        if (btn && !btn.disabled) btn.click();
      }, ${config.submitDelay});

      return { success: true };
    })();
  `);
}

async function sendToPerplexity(webContents, message) {
  const config = PLATFORMS.PERPLEXITY;
  return webContents.executeJavaScript(`
    (() => new Promise((resolve) => {
      ${findElement}
      ${pressEnter}
      const updateReactState = (el, value) => {
        const key = Object.keys(el).find(k =>
          k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber')
        );
        if (key) {
          const inst = el[key];
          if (inst?.memoizedProps?.onChange) inst.memoizedProps.onChange({ target: { value } });
        }
      };
      const dispatchEvents = (el, types) => {
        types.forEach(type => {
          const ev = (type === 'keyup' || type === 'keydown')
            ? new KeyboardEvent(type, { bubbles: true, key: 'a' })
            : new Event(type, { bubbles: true });
          el.dispatchEvent(ev);
        });
      };
      const attemptInput = (retry = 0) => {
        const editor = findElement(${JSON.stringify(config.selectors.editor)});
        if (!editor) {
          if (retry < ${config.retryCount}) {
            setTimeout(() => attemptInput(retry + 1), ${config.retryDelay});
            return;
          }
          resolve({ success: false, error: 'Editor not found' });
          return;
        }
        editor.focus();
        setTimeout(() => {
          const text = ${JSON.stringify(message)};
          if (editor.tagName === 'TEXTAREA') {
            editor.value = '';
            const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
            setter.call(editor, text);
            dispatchEvents(editor, ['focus', 'input', 'change', 'keyup', 'keydown']);
            updateReactState(editor, text);
          } else {
            editor.innerHTML = '<p><br></p>';
            const range = document.createRange();
            const sel = window.getSelection();
            const p = editor.querySelector('p');
            if (p) { range.setStart(p, 0); range.collapse(true); sel.removeAllRanges(); sel.addRange(range); }
            document.execCommand('insertText', false, text);
            if (!editor.textContent.includes(text)) {
              editor.innerHTML = '<p>' + text + '</p>';
              dispatchEvents(editor, ['input', 'keyup', 'change', 'blur', 'focus']);
            }
          }
          // aria-label follows the UI language, so fall back to the composer's
          // last button (the submit button appears there once text exists).
          const findSubmit = () => {
            const btn = findElement(${JSON.stringify(config.selectors.submitButton)});
            if (btn) return btn;
            let box = editor.parentElement;
            for (let i = 0; i < 8 && box; i++, box = box.parentElement) {
              const buttons = box.querySelectorAll('button');
              if (buttons.length >= 3) return buttons[buttons.length - 1];
            }
            return null;
          };
          const submit = (retry = 0) => {
            const btn = findSubmit();
            if (btn && !btn.disabled) { btn.click(); return; }
            if (retry < 2) { setTimeout(() => submit(retry + 1), 500); return; }
            pressEnter(editor);
          };
          setTimeout(() => submit(), ${config.submitDelay});
          resolve({ success: true });
        }, ${config.focusDelay});
      };
      attemptInput();
    }))();
  `);
}

async function sendToGemini(webContents, message) {
  const config = PLATFORMS.GEMINI;
  return webContents.executeJavaScript(`
    (async () => {
      ${findElement}
      ${pressEnter}
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const editor = findElement(${JSON.stringify(config.selectors.editor)});
      if (!editor) return { success: false, error: 'Editor not found' };

      editor.focus();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(editor);
      sel.removeAllRanges();
      sel.addRange(range);
      await sleep(50);
      document.execCommand('delete', false);
      await sleep(50);
      document.execCommand('insertText', false, ${JSON.stringify(message)});
      await sleep(100);

      // Hidden composers (e.g. edit-message forms) reuse the send-button class,
      // so scan every match and take the first visible, enabled one.
      const isUsable = b => b.offsetParent !== null && !b.disabled &&
        b.getAttribute('aria-disabled') !== 'true';
      const findSubmit = () => {
        for (const selector of ${JSON.stringify(config.selectors.submitButton)}) {
          const btn = Array.from(document.querySelectorAll(selector)).find(isUsable);
          if (btn) return btn;
        }
        return null;
      };
      // Angular enables the button only after it notices the input.
      let btn = null;
      for (let i = 0; i < ${config.submitPollCount} && !btn; i++) {
        btn = findSubmit();
        if (!btn) await sleep(${config.submitPollDelay});
      }
      if (btn) btn.click();
      await sleep(${config.submitDelay});
      // A successful send clears (or re-renders) the editor; text left behind
      // means the click was ignored.
      const isSent = () => !editor.isConnected || !editor.textContent.trim();
      if (isSent()) return { success: true };
      pressEnter(editor);
      await sleep(${config.submitDelay});
      if (isSent()) return { success: true };
      return { success: false, error: btn ? 'Click and Enter both ignored' : 'Submit button not found' };
    })();
  `);
}

async function sendToGrok(webContents, message) {
  const config = PLATFORMS.GROK;
  return webContents.executeJavaScript(`
    (() => {
      ${findElement}
      const editor = findElement(${JSON.stringify(config.selectors.editor)});
      if (!editor) return { success: false, error: 'Editor not found' };

      editor.focus();
      editor.innerHTML = '';
      const p = document.createElement('p');
      p.textContent = ${JSON.stringify(message)};
      editor.appendChild(p);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));

      setTimeout(() => {
        const btn = findElement(${JSON.stringify(config.selectors.submitButton)});
        if (btn && !btn.disabled) btn.click();
      }, ${config.submitDelay});

      return { success: true };
    })();
  `);
}

module.exports = { sendToChatGPT, sendToPerplexity, sendToGemini, sendToGrok };
