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
          setTimeout(() => {
            const btn = findElement(${JSON.stringify(config.selectors.submitButton)});
            if (btn) {
              if (!btn.disabled) btn.click();
              else setTimeout(() => { if (!btn.disabled) btn.click(); }, 500);
            }
          }, ${config.submitDelay});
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

      const btn = findElement(${JSON.stringify(config.selectors.submitButton)});
      if (!btn) return { success: false, error: 'Submit button not found' };
      if (btn.getAttribute('aria-disabled') !== 'true') { btn.click(); return { success: true }; }
      await sleep(300);
      const btn2 = findElement(${JSON.stringify(config.selectors.submitButton)});
      if (btn2 && btn2.getAttribute('aria-disabled') !== 'true') { btn2.click(); return { success: true }; }
      return { success: false, error: 'Button still disabled' };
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
