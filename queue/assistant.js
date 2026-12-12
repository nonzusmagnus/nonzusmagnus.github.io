// Voice assistant on the client's job page.
// Clients tap the sound-wave button, ask about their edit out loud (or type), and hear the answer.
// Answers come from the backend "ask" action (Claude, using only this client's job facts).
(function () {
  var M = window.MFQ, esc = M.esc;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var VOICE_KEY = 'mfq-voice';

  var root = document.createElement('div');
  root.className = 'va';
  root.dataset.state = 'idle';
  root.hidden = true;
  root.innerHTML =
    '<section class="va-panel" id="vaPanel" role="dialog" aria-labelledby="vaTitle" hidden>' +
      '<div class="va-head">' +
        '<div><h2 id="vaTitle">Ask about your edit</h2>' +
        '<div class="small">Automated assistant. It answers from your job details only.</div></div>' +
        '<button class="va-x" type="button" id="vaClose" aria-label="Close assistant">' +
          '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg></button>' +
      '</div>' +
      '<div class="va-log" id="vaLog" aria-live="polite"></div>' +
      '<div class="va-try" id="vaTry">' +
        '<button type="button" class="va-chip">When is my draft due?</button>' +
        '<button type="button" class="va-chip">Where am I in line?</button>' +
        '<button type="button" class="va-chip">How do revisions work?</button>' +
      '</div>' +
      '<div class="va-talk">' +
        '<button class="va-mic" type="button" id="vaMic">' +
          '<span class="va-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' +
          '<span id="vaMicText">Tap and ask</span></button>' +
        '<div class="va-status small" id="vaStatus" role="status"></div>' +
      '</div>' +
      '<form class="va-type" id="vaForm">' +
        '<label class="sr" for="vaInput">Type a question</label>' +
        '<input id="vaInput" type="text" maxlength="300" placeholder="Or type a question" autocomplete="off">' +
        '<button class="btn" type="submit">Ask</button>' +
      '</form>' +
      '<div class="va-foot small">' +
        '<span id="vaLeft"></span>' +
        '<label class="check"><input type="checkbox" id="vaVoice"> Read answers aloud</label>' +
      '</div>' +
    '</section>' +
    '<button class="va-fab" type="button" id="vaFab" aria-controls="vaPanel" aria-expanded="false" aria-label="Ask the assistant about your edit">' +
      '<span class="va-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' +
    '</button>';
  document.body.appendChild(root);

  var $ = function (id) { return document.getElementById(id); };
  var panel = $('vaPanel'), fab = $('vaFab'), log = $('vaLog'), statusEl = $('vaStatus');
  var getSession = function () { return null; };
  var history = [], busy = false, rec = null, listening = false;

  var voiceOn = true;
  try { voiceOn = localStorage.getItem(VOICE_KEY) !== 'off'; } catch (e) {}
  $('vaVoice').checked = voiceOn;
  $('vaVoice').onchange = function () {
    voiceOn = this.checked;
    try { localStorage.setItem(VOICE_KEY, voiceOn ? 'on' : 'off'); } catch (e) {}
    if (!voiceOn) stopSpeaking();
  };

  if (!SR) {
    $('vaMic').hidden = true;
    statusEl.textContent = "Voice questions don't work in this browser. Type yours below.";
  }

  function setState(st, text) {
    root.dataset.state = st;
    $('vaMicText').textContent = st === 'listening' ? 'Listening… tap to stop' : st === 'speaking' ? 'Tap to stop' : 'Tap and ask';
    if (text != null) statusEl.textContent = text;
  }

  function open() {
    panel.hidden = false;
    fab.setAttribute('aria-expanded', 'true');
    if (!log.children.length) {
      var s = getSession();
      add('assistant', "Hi! I can tell you where " + (s && s.project ? s.project : 'your edit') + " is, when the draft is due, and how the next steps work. What would you like to know?", true);
    }
    (SR ? $('vaMic') : $('vaInput')).focus();
  }
  function close() {
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
    stopListening(); stopSpeaking(); setState('idle', SR ? '' : null);
    fab.focus();
  }
  fab.onclick = function () { panel.hidden ? open() : close(); };
  $('vaClose').onclick = close;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });

  function add(role, text, noHistory) {
    var el = document.createElement('div');
    el.className = 'va-msg ' + role;
    el.innerHTML = esc(text);
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    if (!noHistory) history.push({ role: role, text: text });
    return el;
  }

  /* ---------- speaking ---------- */
  // Uses the voice built into the client's phone or browser (free).
  // A downloaded voice model (e.g. a Piper .onnx voice) can replace this function later.
  var voice = null;
  function pickVoice() {
    if (!window.speechSynthesis) return;
    var vs = speechSynthesis.getVoices();
    var pref = ['en-IE', 'en-GB', 'en-AU', 'en-US'];
    for (var i = 0; i < pref.length && !voice; i++) {
      voice = vs.filter(function (v) { return v.lang.replace('_', '-') === pref[i]; })
        .sort(function (a, b) { return /natural|neural|enhanced|premium/i.test(b.name) - /natural|neural|enhanced|premium/i.test(a.name); })[0] || null;
    }
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = function () { voice = null; pickVoice(); }; }

  function speak(text) {
    if (!voiceOn || !window.speechSynthesis) { setState('idle', ''); return; }
    stopSpeaking();
    var u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang : 'en-GB';
    u.rate = 1.02;
    u.onstart = function () { setState('speaking', ''); };
    u.onend = u.onerror = function () { if (root.dataset.state === 'speaking') setState('idle', ''); };
    speechSynthesis.speak(u);
  }
  function stopSpeaking() {
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (root.dataset.state === 'speaking') setState('idle', '');
  }

  /* ---------- listening ---------- */
  function startListening() {
    stopSpeaking();
    rec = new SR();
    rec.lang = 'en-IE';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    var finalText = '', live = null;
    rec.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript; else interim += e.results[i][0].transcript;
      }
      if (!live) live = add('user', '', true);
      live.textContent = (finalText + interim).trim();
      live.classList.add('live');
    };
    rec.onerror = function (e) {
      listening = false;
      var msg = e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? 'Microphone is blocked. Allow it in your browser settings, or type your question below.'
        : e.error === 'no-speech' ? "I didn't hear anything. Tap and try again." : 'Voice input stopped. Try again or type below.';
      setState('idle', msg);
    };
    rec.onend = function () {
      listening = false;
      if (live) live.remove();
      var q = finalText.trim() || (live && live.textContent.trim());
      if (q) ask(q); else if (root.dataset.state === 'listening') setState('idle', "I didn't catch that. Tap and try again.");
    };
    try { rec.start(); listening = true; setState('listening', ''); }
    catch (e) { setState('idle', 'Voice input stopped. Try again or type below.'); }
  }
  function stopListening() { if (rec && listening) { try { rec.stop(); } catch (e) {} } }

  $('vaMic').onclick = function () {
    if (busy) return;
    if (listening) return stopListening();
    if (root.dataset.state === 'speaking') return stopSpeaking();
    startListening();
  };

  /* ---------- asking ---------- */
  async function ask(q) {
    q = String(q || '').trim().slice(0, 300);
    var s = getSession();
    if (!q || busy || !s) return;
    busy = true;
    $('vaTry').hidden = true;
    var past = history.slice(-8);
    add('user', q);
    setState('thinking', 'Thinking…');
    var req = s.adminKey
      ? { action: 'ask', ref: s.ref, adminKey: s.adminKey, question: q, history: past }
      : { action: 'ask', ref: s.ref, password: s.password, question: q, history: past };
    var answer;
    try {
      var data = await M.call(req);
      if (data.ok) {
        answer = data.answer;
        add('assistant', answer);
        showLeft(data.left);
      } else {
        answer = data.error === 'limit' ? "You've used today's questions. Message Magnus Forever on WhatsApp during contact hours, or ask again tomorrow."
          : data.error === 'busy' ? "The assistant is resting for today. Message Magnus Forever on WhatsApp during contact hours."
          : "Sorry, I couldn't answer that just now. Try again in a minute, or message Magnus Forever on WhatsApp.";
        add('assistant', answer, true);
        history.pop();
        if (data.error === 'limit') showLeft(0);
      }
    } catch (e) {
      answer = "I couldn't connect. Check your connection and try again.";
      add('assistant', answer, true);
      history.pop();
    }
    busy = false;
    setState('idle', '');
    speak(answer);
  }

  function showLeft(n) {
    if (typeof n !== 'number') return;
    $('vaLeft').textContent = n === 1 ? '1 question left today' : n + ' questions left today';
    var off = n <= 0;
    $('vaMic').disabled = off;
    $('vaForm').querySelector('button').disabled = off;
    $('vaInput').disabled = off;
  }

  $('vaForm').onsubmit = function (e) {
    e.preventDefault();
    var v = $('vaInput').value;
    $('vaInput').value = '';
    stopListening();
    ask(v);
  };
  root.querySelectorAll('.va-chip').forEach(function (b) { b.onclick = function () { ask(b.textContent); }; });

  window.MFQAssist = {
    // Shows the button for a signed-in client (or an admin preview); hides it otherwise.
    set: function (enabled, sessionFn) {
      if (sessionFn) getSession = sessionFn;
      var was = !root.hidden;
      root.hidden = !enabled;
      if (!enabled && was) { close(); log.innerHTML = ''; history = []; $('vaTry').hidden = false; $('vaLeft').textContent = ''; }
    }
  };
})();
