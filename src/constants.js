// OAuth/login hostnames that must stay inside the app (not opened externally)
const AUTH_HOSTNAMES = [
  'accounts.google.com',
  'accounts.youtube.com',
  'auth.openai.com',
  'auth0.openai.com',
  'appleid.apple.com',
  'login.microsoftonline.com',
  'login.live.com',
  'x.com',
  'twitter.com'
];

// Platform configurations and selectors
const PLATFORMS = {
  CHATGPT: {
    name: 'ChatGPT',
    webviewId: 'chatgpt',
    selectors: {
      editor: [
        '.ProseMirror[contenteditable="true"]',
        'div[contenteditable="true"]#prompt-textarea',
        '[data-placeholder*="무엇이든"]'
      ],
      submitButton: [
        'button[data-testid="send-button"]',
        'button[aria-label*="프롬프트 보내기"]',
        'button[aria-label*="Send"]',
        'form button[type="submit"]'
      ]
    },
    type: 'contenteditable',
    submitDelay: 100
  },

  PERPLEXITY: {
    name: 'Perplexity',
    webviewId: 'perplexity',
    selectors: {
      editor: [
        'textarea#ask-input',
        'div[contenteditable="true"]#ask-input',
        '[data-lexical-editor="true"]',
        'div[contenteditable="true"]',
        'textarea[placeholder*="추가"]',
        '[aria-placeholder*="아무거나"]',
        '[role="textbox"]'
      ],
      submitButton: [
        'button[data-testid="submit-button"]',
        'button[aria-label="Submit"]',
        'button[aria-label*="제출"]',
        'button[aria-label*="送信"]'
      ]
    },
    type: 'hybrid', // can be textarea or contenteditable
    submitDelay: 300,
    focusDelay: 200,
    retryCount: 5,
    retryDelay: 1000
  },

  GROK: {
    name: 'Grok',
    webviewId: 'grok',
    selectors: {
      editor: [
        '.tiptap.ProseMirror[contenteditable="true"]',
        '.ProseMirror[contenteditable="true"]',
        'div[contenteditable="true"].tiptap',
        'div[contenteditable="true"]'
      ],
      submitButton: [
        'button[type="submit"][aria-label="Submit"]',
        'button[type="submit"]',
        'button[aria-label="Submit"]',
        'form button[type="submit"]'
      ]
    },
    type: 'contenteditable',
    submitDelay: 100,
    focusDelay: 200,
    retryCount: 5,
    retryDelay: 1000
  },

  GEMINI: {
    name: 'Gemini',
    webviewId: 'gemini',
    selectors: {
      editor: [
        'rich-textarea .ql-editor.textarea[contenteditable="true"]',
        '.ql-editor.textarea[contenteditable="true"]',
        'div.ql-editor[role="textbox"]',
        'rich-textarea [contenteditable="true"]'
      ],
      submitButton: [
        'button.send-button.submit',
        '.send-button-container button.send-button',
        'button[aria-label*="送信"]',
        'button[aria-label*="Send"]',
        'button[mattooltip*="送信"]'
      ]
    },
    type: 'contenteditable',
    submitDelay: 500,
    submitPollCount: 15,
    submitPollDelay: 200,
    focusDelay: 200,
    retryCount: 5,
    retryDelay: 1000
  }
};
module.exports = { PLATFORMS, AUTH_HOSTNAMES };