const { PLATFORMS, SUBMIT_TIMING } = require('./constants.js');

const findElement = `
  const findElement = (selectors) => {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el) return el;
    }
    return null;
  };
`;

const sleep = `
  const sleep = ms => new Promise(r => setTimeout(r, ms));
`;

// Clicks the first visible, enabled submit button, then confirms the send by
// watching the editor empty out. Only when the text is still there after the
// whole check window does it fall back to an Enter key, so a slow but
// successful click is not followed by a second submission.
const submitWithFallback = `
  const submitWithFallback = async (editor, selectors) => {
    const timing = ${JSON.stringify(SUBMIT_TIMING)};
    const readText = el => (el.tagName === 'TEXTAREA' ? el.value : el.textContent) || '';
    const isSent = () => !editor.isConnected || !readText(editor).trim();
    const isUsable = b => b.offsetParent !== null && !b.disabled &&
      b.getAttribute('aria-disabled') !== 'true';
    const findSubmit = () => {
      for (const selector of selectors) {
        const btn = Array.from(document.querySelectorAll(selector)).find(isUsable);
        if (btn) return btn;
      }
      return null;
    };
    const waitUntilSent = async () => {
      for (let i = 0; i < timing.sentCheckCount; i++) {
        await sleep(timing.sentCheckDelay);
        if (isSent()) return true;
      }
      return false;
    };
    const pressEnter = () => {
      ['keydown', 'keypress', 'keyup'].forEach(type => editor.dispatchEvent(
        new KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13, which: 13 })
      ));
    };

    if (!readText(editor).trim()) return { success: false, error: 'Text was not inserted' };
    let btn = null;
    for (let i = 0; i < timing.buttonPollCount && !btn; i++) {
      btn = findSubmit();
      if (!btn) await sleep(timing.buttonPollDelay);
    }
    if (btn) {
      btn.click();
      if (await waitUntilSent()) return { success: true };
    }
    pressEnter();
    if (await waitUntilSent()) return { success: true };
    return { success: false, error: btn ? 'Click and Enter both ignored' : 'Submit button not found' };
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
    (async () => {
      ${findElement}
      ${sleep}
      ${submitWithFallback}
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

      let editor = findElement(${JSON.stringify(config.selectors.editor)});
      for (let retry = 0; !editor && retry < ${config.retryCount}; retry++) {
        await sleep(${config.retryDelay});
        editor = findElement(${JSON.stringify(config.selectors.editor)});
      }
      if (!editor) return { success: false, error: 'Editor not found' };

      editor.focus();
      await sleep(${config.focusDelay});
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
          const fallback = document.createElement('p');
          fallback.textContent = text;
          editor.replaceChildren(fallback);
          dispatchEvents(editor, ['input', 'keyup', 'change', 'blur', 'focus']);
        }
      }
      await sleep(${config.submitDelay});
      return submitWithFallback(editor, ${JSON.stringify(config.selectors.submitButton)});
    })();
  `);
}

async function sendToGemini(webContents, message) {
  const config = PLATFORMS.GEMINI;
  return webContents.executeJavaScript(`
    (async () => {
      ${findElement}
      ${sleep}
      ${submitWithFallback}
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
      await sleep(${config.submitDelay});
      return submitWithFallback(editor, ${JSON.stringify(config.selectors.submitButton)});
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
