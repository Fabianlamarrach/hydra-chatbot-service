/**
 * Hydra SAS Chatbot Widget
 * Embed with: <script src="https://your-service.railway.app/widget.js" data-api-key="YOUR_KEY"></script>
 */
(function () {
  'use strict';

  var currentScript = document.currentScript || (function () {
    var scripts = document.getElementsByTagName('script');
    return scripts[scripts.length - 1];
  })();

  var API_KEY = currentScript.getAttribute('data-api-key');
  var SERVICE_URL = currentScript.getAttribute('data-service-url') || currentScript.src.replace('/widget.js', '');
  var BOT_NAME = currentScript.getAttribute('data-bot-name') || 'Assistant';
  var PRIMARY_COLOR = currentScript.getAttribute('data-color') || '#2563eb';

  if (!API_KEY) {
    console.error('[HydraChat] data-api-key is required');
    return;
  }

  var sessionId = null;

  // ── Styles ──────────────────────────────────────────────────────────────────
  var style = document.createElement('style');
  style.textContent = [
    '#hydra-chat-launcher{position:fixed;bottom:24px;right:24px;width:56px;height:56px;border-radius:50%;background:' + PRIMARY_COLOR + ';border:none;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center;z-index:9999}',
    '#hydra-chat-launcher svg{fill:#fff;width:24px;height:24px}',
    '#hydra-chat-frame{position:fixed;bottom:92px;right:24px;width:360px;max-height:520px;background:#fff;border-radius:16px;box-shadow:0 8px 32px rgba(0,0,0,.15);display:flex;flex-direction:column;z-index:9998;overflow:hidden;transition:opacity .2s,transform .2s}',
    '#hydra-chat-frame.hidden{opacity:0;pointer-events:none;transform:translateY(12px)}',
    '#hydra-chat-header{background:' + PRIMARY_COLOR + ';color:#fff;padding:16px;font-family:sans-serif;font-weight:600;font-size:15px}',
    '#hydra-chat-messages{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:8px;font-family:sans-serif;font-size:14px;line-height:1.5}',
    '.hc-msg{max-width:80%;padding:10px 14px;border-radius:14px;word-wrap:break-word}',
    '.hc-msg.bot{background:#f1f5f9;align-self:flex-start;border-bottom-left-radius:4px}',
    '.hc-msg.user{background:' + PRIMARY_COLOR + ';color:#fff;align-self:flex-end;border-bottom-right-radius:4px}',
    '#hydra-chat-input-row{display:flex;padding:12px;border-top:1px solid #e2e8f0;gap:8px}',
    '#hydra-chat-input{flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;font-size:14px;font-family:sans-serif;outline:none;resize:none;max-height:80px}',
    '#hydra-chat-send{background:' + PRIMARY_COLOR + ';color:#fff;border:none;border-radius:8px;padding:8px 14px;cursor:pointer;font-size:14px;white-space:nowrap}',
    '#hydra-chat-send:disabled{opacity:.5;cursor:default}',
  ].join('');
  document.head.appendChild(style);

  // ── DOM ──────────────────────────────────────────────────────────────────────
  var launcher = document.createElement('button');
  launcher.id = 'hydra-chat-launcher';
  launcher.setAttribute('aria-label', 'Open chat');
  launcher.innerHTML = '<svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>';

  var frame = document.createElement('div');
  frame.id = 'hydra-chat-frame';
  frame.className = 'hidden';
  frame.innerHTML = [
    '<div id="hydra-chat-header">' + BOT_NAME + '</div>',
    '<div id="hydra-chat-messages"></div>',
    '<div id="hydra-chat-input-row">',
    '  <textarea id="hydra-chat-input" rows="1" placeholder="Type a message…"></textarea>',
    '  <button id="hydra-chat-send">Send</button>',
    '</div>',
  ].join('');

  document.body.appendChild(launcher);
  document.body.appendChild(frame);

  var messagesEl = document.getElementById('hydra-chat-messages');
  var inputEl = document.getElementById('hydra-chat-input');
  var sendBtn = document.getElementById('hydra-chat-send');

  // ── Logic ────────────────────────────────────────────────────────────────────
  function addMessage(text, role) {
    var div = document.createElement('div');
    div.className = 'hc-msg ' + role;
    div.textContent = text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function setLoading(loading) {
    sendBtn.disabled = loading;
    inputEl.disabled = loading;
    sendBtn.textContent = loading ? '…' : 'Send';
  }

  function sendMessage() {
    var text = inputEl.value.trim();
    if (!text) return;

    addMessage(text, 'user');
    inputEl.value = '';
    setLoading(true);

    var body = JSON.stringify({ message: text, sessionId: sessionId });

    fetch(SERVICE_URL + '/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': API_KEY,
      },
      body: body,
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (data.sessionId) sessionId = data.sessionId;
        if (data.reply) addMessage(data.reply, 'bot');
        if (data.error) addMessage('Sorry, something went wrong. Please try again.', 'bot');
      })
      .catch(function () {
        addMessage('Connection error. Please try again.', 'bot');
      })
      .finally(function () {
        setLoading(false);
        inputEl.focus();
      });
  }

  launcher.addEventListener('click', function () {
    var hidden = frame.classList.toggle('hidden');
    if (!hidden && messagesEl.children.length === 0) {
      addMessage('Hello! How can I help you today?', 'bot');
    }
    if (!hidden) inputEl.focus();
  });

  sendBtn.addEventListener('click', sendMessage);

  inputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
})();
