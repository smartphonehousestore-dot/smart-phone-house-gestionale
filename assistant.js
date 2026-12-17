/* Assistente Smart Phone House — chat della Dashboard.
 * Il browser invia solo il token di sessione dell'amministratore alle funzioni /api/assistant/*:
 * nessuna chiave AI o credenziale riservata è presente nel client.
 */
(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const root = el('sphChat');
  if (!root) return;

  const log = el('sphLog');
  const form = el('sphForm');
  const input = el('sphInput');
  const sendBtn = el('sphSend');
  const historyBox = el('sphHistory');
  const historyBtn = el('sphHistoryBtn');
  const expandBtn = el('sphExpandBtn');
  const LAST_KEY = 'sph-assistant-last-conversation';

  const KIND_LABEL = { sale: 'Vendita', purchase: 'Acquisto merce', expense: 'Spesa', inventory_add: 'Carico magazzino' };
  const TABLE_LABEL = { movements: 'Vendite e acquisti', expenses: 'Spese', inventory: 'Magazzino' };
  const STATUS = {
    pending: ['In attesa di conferma', 'pending'],
    processing: ['Salvataggio in corso', 'pending'],
    confirmed: ['Salvato', 'ok'],
    cancelled: ['Annullato', 'off'],
  };
  const FIELDS = {
    sale: [['date', 'Data', 'date'], ['product', 'Prodotto'], ['amount', 'Incasso', 'eur'], ['cost', 'Costo merce', 'eur'], ['_margin', 'Margine lordo', 'eur'], ['notes', 'Note']],
    purchase: [['date', 'Data', 'date'], ['product', 'Prodotto'], ['amount', 'Importo', 'eur'], ['notes', 'Note']],
    expense: [['date', 'Data', 'date'], ['category', 'Categoria'], ['description', 'Descrizione'], ['amount', 'Importo', 'eur']],
    inventory_add: [['product', 'Prodotto'], ['quantity', 'Quantità'], ['unit_cost', 'Costo unitario', 'eur'], ['expected_price', 'Prezzo previsto', 'eur'], ['_total', 'Valore a costo', 'eur']],
  };
  const SUGGESTIONS = [
    { label: 'Come sta andando il mese?', text: 'Come sta andando questo mese? Dammi vendite, margine, spese e risultato.' },
    { label: 'Obiettivo 6.000 €', text: 'Quanto manca all’obiettivo mensile di 6.000 € e quanto devo fare al giorno?' },
    { label: 'Valore magazzino', text: 'Qual è il valore attuale del magazzino e il margine potenziale?' },
    { label: 'Registra una vendita', text: 'Ho venduto ', fill: true },
  ];

  let conversationId = null;
  let busy = false;

  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = (n) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Number(n || 0));
  const itDate = (d) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' }) : d || '');
  const when = (ts) => new Date(ts).toLocaleString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

  function renderRich(text) {
    const lines = escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').split('\n');
    let html = '';
    let inList = false;
    for (const raw of lines) {
      const line = raw.trim();
      const item = line.match(/^[-•*]\s+(.*)$/);
      if (item) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${item[1]}</li>`;
        continue;
      }
      if (inList) { html += '</ul>'; inList = false; }
      if (line) html += `<p>${line.replace(/^#{1,4}\s*/, '')}</p>`;
    }
    if (inList) html += '</ul>';
    return html;
  }

  async function api(path, options = {}) {
    if (typeof db === 'undefined' || !db) throw new Error('Configurazione cloud non disponibile.');
    const { data } = await db.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error('Accedi al gestionale per usare l’assistente.');
    const res = await fetch(path, {
      ...options,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
    let body = {};
    try { body = await res.json(); } catch { /* risposta non JSON */ }
    if (!res.ok) throw new Error(body.error || `Errore ${res.status}`);
    return body;
  }

  function scrollToEnd() {
    log.scrollTop = log.scrollHeight;
  }

  function bubble(role, html, extraClass = '') {
    const wrap = document.createElement('div');
    wrap.className = `sph-msg sph-msg--${role} ${extraClass}`.trim();
    const b = document.createElement('div');
    b.className = 'sph-bubble';
    b.innerHTML = html;
    wrap.appendChild(b);
    log.appendChild(wrap);
    scrollToEnd();
    return wrap;
  }

  function renderWelcome() {
    log.innerHTML = '';
    const w = bubble('bot', renderRich('Ciao! Sono il tuo assistente. Analizzo **vendite, margini, spese e magazzino** direttamente dal gestionale e preparo le registrazioni: salvo solo dopo la tua conferma.'));
    const chips = document.createElement('div');
    chips.className = 'sph-chips';
    for (const s of SUGGESTIONS) {
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'sph-chip';
      c.textContent = s.label;
      c.onclick = () => {
        if (s.fill) { input.value = s.text; autoGrow(); input.focus(); return; }
        send(s.text);
      };
      chips.appendChild(c);
    }
    w.appendChild(chips);
  }

  function fieldValue(kind, p, [key, , fmt]) {
    if (key === '_margin') return Number(p.amount) - Number(p.cost);
    if (key === '_total') return Number(p.quantity) * Number(p.unit_cost);
    const v = p[key];
    if (fmt === 'date') return itDate(v);
    return v;
  }

  function actionCard(action) {
    const card = document.createElement('div');
    card.className = 'sph-action';
    card.dataset.id = action.id;
    const draw = (a, errorMsg) => {
      const [statusLabel, tone] = STATUS[a.status] || [a.status, 'off'];
      const rows = (FIELDS[a.kind] || [])
        .map((f) => {
          const raw = fieldValue(a.kind, a.payload || {}, f);
          if (raw === '' || raw == null) return '';
          const value = f[2] === 'eur' ? eur(raw) : escapeHtml(raw);
          return `<div class="sph-row${f[0] === '_margin' ? ' sph-row--hl' : ''}"><dt>${f[1]}</dt><dd>${value}</dd></div>`;
        })
        .join('');
      const saved = a.status === 'confirmed' && a.result_table ? `<p class="sph-action-note">Registrato in ${TABLE_LABEL[a.result_table] || a.result_table}.</p>` : '';
      const err = errorMsg ? `<p class="sph-action-error" role="alert">${escapeHtml(errorMsg)}</p>` : '';
      const buttons = a.status === 'pending'
        ? `<div class="sph-action-buttons"><button type="button" class="primary" data-decision="confirm">Conferma e salva</button><button type="button" class="subtle" data-decision="cancel">Annulla</button></div>`
        : '';
      card.className = `sph-action sph-action--${tone}`;
      card.innerHTML = `<div class="sph-action-head"><span class="sph-action-kind">Anteprima · ${KIND_LABEL[a.kind] || 'Operazione'}</span><span class="sph-badge sph-badge--${tone}">${statusLabel}</span></div><dl>${rows}</dl>${saved}${err}${buttons}`;
      card.querySelectorAll('[data-decision]').forEach((btn) => {
        btn.onclick = async () => {
          const decision = btn.dataset.decision;
          card.querySelectorAll('button').forEach((b) => (b.disabled = true));
          btn.textContent = decision === 'confirm' ? 'Salvataggio…' : 'Annullamento…';
          try {
            const { action: updated } = await api('/api/assistant/action', { method: 'POST', body: JSON.stringify({ actionId: a.id, decision }) });
            draw(updated);
            if (decision === 'confirm') {
              if (typeof toast === 'function') toast('Operazione salvata nel gestionale');
              if (typeof loadAll === 'function') loadAll();
            }
          } catch (e) {
            draw(a, e.message);
          }
        };
      });
    };
    draw(action);
    return card;
  }

  function renderBotMessage(m) {
    const wrap = bubble('bot', renderRich(m.content));
    for (const a of m.actions || []) wrap.appendChild(actionCard(a));
    scrollToEnd();
  }

  function setBusy(v) {
    busy = v;
    sendBtn.disabled = v;
    sendBtn.textContent = v ? '…' : 'Invia';
    root.setAttribute('aria-busy', String(v));
  }

  async function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    if (!conversationId && log.querySelector('.sph-chips')) log.innerHTML = '';
    bubble('user', renderRich(message));
    input.value = '';
    autoGrow();
    setBusy(true);
    const typing = bubble('bot', '<span class="sph-typing" aria-label="L’assistente sta analizzando i dati"><i></i><i></i><i></i></span><span class="sph-typing-label">Analizzo i dati del gestionale…</span>', 'sph-msg--typing');
    try {
      const res = await api('/api/assistant/chat', { method: 'POST', body: JSON.stringify({ conversationId, message }) });
      conversationId = res.conversationId;
      try { localStorage.setItem(LAST_KEY, conversationId); } catch { /* storage non disponibile */ }
      typing.remove();
      renderBotMessage(res.message);
      if (!historyBox.classList.contains('hidden')) loadHistory();
    } catch (e) {
      typing.remove();
      bubble('bot', `<p>${escapeHtml(e.message)}</p>`, 'sph-msg--error');
    } finally {
      setBusy(false);
    }
  }

  async function openConversation(id) {
    setBusy(true);
    log.innerHTML = '';
    bubble('bot', '<span class="sph-typing-label">Carico la conversazione…</span>', 'sph-msg--typing');
    try {
      const res = await api(`/api/assistant/conversations?id=${encodeURIComponent(id)}`);
      conversationId = res.conversation.id;
      try { localStorage.setItem(LAST_KEY, conversationId); } catch { /* storage non disponibile */ }
      log.innerHTML = '';
      for (const m of res.messages) {
        if (m.role === 'user') bubble('user', renderRich(m.content));
        else renderBotMessage(m);
      }
      if (!res.messages.length) renderWelcome();
    } catch (e) {
      try { localStorage.removeItem(LAST_KEY); } catch { /* storage non disponibile */ }
      conversationId = null;
      renderWelcome();
      if (!/non trovata/i.test(e.message)) bubble('bot', `<p>${escapeHtml(e.message)}</p>`, 'sph-msg--error');
    } finally {
      setBusy(false);
    }
  }

  function newConversation() {
    conversationId = null;
    try { localStorage.removeItem(LAST_KEY); } catch { /* storage non disponibile */ }
    renderWelcome();
    toggleHistory(false);
    input.focus();
  }

  async function loadHistory() {
    historyBox.innerHTML = '<p class="sph-history-empty">Caricamento…</p>';
    try {
      const { conversations } = await api('/api/assistant/conversations');
      if (!conversations.length) {
        historyBox.innerHTML = '<p class="sph-history-empty">Nessuna conversazione salvata.</p>';
        return;
      }
      historyBox.innerHTML = '<ul class="sph-history-list"></ul>';
      const list = historyBox.firstChild;
      for (const c of conversations) {
        const li = document.createElement('li');
        li.className = c.id === conversationId ? 'is-active' : '';
        li.innerHTML = `<button type="button" class="sph-history-open"><span>${escapeHtml(c.title)}</span><small>${when(c.updated_at)}</small></button><button type="button" class="sph-history-del" aria-label="Elimina conversazione: ${escapeHtml(c.title)}">Elimina</button>`;
        li.querySelector('.sph-history-open').onclick = () => { toggleHistory(false); openConversation(c.id); };
        li.querySelector('.sph-history-del').onclick = async () => {
          if (!confirm('Eliminare questa conversazione dallo storico? I dati del gestionale non vengono toccati.')) return;
          try {
            await api(`/api/assistant/conversations?id=${encodeURIComponent(c.id)}`, { method: 'DELETE' });
            if (c.id === conversationId) newConversation();
            loadHistory();
          } catch (e) {
            if (typeof toast === 'function') toast(e.message);
          }
        };
        list.appendChild(li);
      }
    } catch (e) {
      historyBox.innerHTML = `<p class="sph-history-empty">${escapeHtml(e.message)}</p>`;
    }
  }

  function toggleHistory(force) {
    const open = typeof force === 'boolean' ? force : historyBox.classList.contains('hidden');
    historyBox.classList.toggle('hidden', !open);
    historyBtn.setAttribute('aria-expanded', String(open));
    if (open) loadHistory();
  }

  function toggleExpand(force) {
    const full = typeof force === 'boolean' ? force : !root.classList.contains('sph-chat--full');
    root.classList.toggle('sph-chat--full', full);
    document.body.classList.toggle('sph-lock', full);
    expandBtn.textContent = full ? 'Chiudi' : 'Espandi';
    expandBtn.setAttribute('aria-pressed', String(full));
    expandBtn.setAttribute('aria-label', full ? 'Chiudi schermo intero' : 'Apri a schermo intero');
    scrollToEnd();
  }

  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 140) + 'px';
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
  input.addEventListener('input', autoGrow);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    if (e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    send(input.value);
  });
  historyBtn.onclick = () => toggleHistory();
  el('sphNewBtn').onclick = newConversation;
  expandBtn.onclick = () => toggleExpand();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('sph-chat--full')) toggleExpand(false); });

  renderWelcome();

  if (typeof db !== 'undefined' && db) {
    let resumed = false;
    db.auth.onAuthStateChange((event, session) => {
      if (!session) {
        resumed = false;
        conversationId = null;
        toggleExpand(false);
        renderWelcome();
        return;
      }
      if (resumed) return;
      resumed = true;
      let last = null;
      try { last = localStorage.getItem(LAST_KEY); } catch { /* storage non disponibile */ }
      if (last) setTimeout(() => openConversation(last), 0);
    });
  }
})();
