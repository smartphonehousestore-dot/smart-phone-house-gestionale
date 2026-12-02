<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#0b0b0d"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<title>Smart Phone House | Gestionale</title>
<link rel="manifest" href="manifest.webmanifest"><link rel="icon" type="image/png" sizes="512x512" href="assets/icon-512.png"><link rel="apple-touch-icon" href="assets/apple-touch-icon.png"><link rel="icon" type="image/png" sizes="64x64" href="assets/favicon-64.png">
<link rel="stylesheet" href="style.css">
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script src="config.js"></script>
</head>
<body>
<div id="login" class="login-wrap">
  <div class="login-card">
    <img class="login-logo" src="assets/logo-original.png" alt="Logo Smart Phone House"><p class="eyebrow">SMART PHONE HOUSE</p>
    <h1>Gestionale</h1><p class="muted">Area riservata amministratore</p>
    <form id="loginForm"><label>Email amministratore</label><input id="email" type="email" value="smartphonehousestore@gmail.com" required>
    <label>Password</label><input id="password" type="password" autocomplete="current-password" required>
    <button class="primary">Accedi</button></form>
    <p id="loginMsg" class="message"></p><p class="tiny">Accesso consentito esclusivamente all'amministratore autorizzato.</p>
  </div>
</div>
<div id="app" class="shell hidden">
  <aside class="sidebar">
    <div class="brand"><img class="brand-icon" src="assets/icon-192.png" alt="Logo Smart Phone House"><div><b>SMART PHONE HOUSE</b><small>GESTIONALE</small></div></div>
    <nav>
      <button class="nav active" data-page="dashboard">▦ <span>Dashboard</span></button>
      <button class="nav" data-page="movimenti">↕ <span>Vendite e acquisti</span></button>
      <button class="nav" data-page="magazzino">▣ <span>Magazzino</span></button>
      <button class="nav" data-page="spese">€ <span>Spese</span></button>
      <button class="nav" data-page="report">▤ <span>Report</span></button>
    </nav>
    <div class="sidebar-bottom"><small id="userEmail"></small><button id="logout" class="logout">Esci ↗</button></div>
  </aside>
  <main class="main">
    <header><div><p class="eyebrow">SMART PHONE HOUSE / <span id="crumb">PANORAMICA</span></p><h1 id="pageTitle">Dashboard</h1></div><div class="header-right"><span class="live-dot"></span><span>Area privata</span></div></header>
    <section id="dashboard" class="page">
      <div class="panel assistant-panel">
        <div class="panel-head"><div><p class="eyebrow">INSERIMENTO RAPIDO</p><h3>Assistente Smart Phone House</h3></div></div>
        <p class="muted">Parla in italiano: registra vendite, acquisti, spese e carichi di magazzino oppure chiedi come sta andando il negozio. Ogni operazione viene mostrata in anteprima e richiede la tua conferma.</p>
        <textarea id="assistantText" rows="3" placeholder="Es. Ho venduto iPhone 16 a 600 euro, mi era costato 390. Oppure: quanto margine ho fatto questo mese?"></textarea>
        <div class="assistant-actions"><button id="assistantAnalyze" class="primary" type="button">Chiedi all’assistente</button><span class="tiny">Nessun dato viene salvato senza la tua conferma.</span></div>
        <div id="assistantAnswer" class="assistant-answer hidden" aria-live="polite"></div><div id="assistantPreview" class="assistant-preview hidden" aria-live="polite"></div>
      </div>
      <div class="welcome"><div><p class="eyebrow">IL TUO NEGOZIO, SOTTO CONTROLLO</p><h2>Buon lavoro.</h2><p>Qui trovi l'andamento aggiornato della tua attività.</p></div><div class="goal"><span>OBIETTIVO UTILE MENSILE</span><strong>€ 6.000</strong></div></div>
      <div class="stats">
        <article class="stat"><span>Vendite del mese</span><strong id="kSales">€ 0,00</strong><small>Incassi registrati</small></article>
        <article class="stat"><span>Margine lordo del mese</span><strong id="kMargin">€ 0,00</strong><small>Vendite meno costo merce</small></article>
        <article class="stat"><span>Acquisti del mese</span><strong id="kPurchases">€ 0,00</strong><small>Merci acquistate</small></article>
        <article class="stat"><span>Spese del mese</span><strong id="kExpenses">€ 0,00</strong><small>Costi registrati</small></article>
      </div>
      <div class="panel"><div class="panel-head"><div><p class="eyebrow">ATTIVITÀ RECENTE</p><h3>Ultimi movimenti</h3></div><button class="subtle" data-goto="movimenti">Vai ai movimenti →</button></div><div id="recent" class="table-wrap"><p class="muted pad">Ancora nessun movimento registrato.</p></div></div>
      <p class="notice">Il margine mostrato è un dato gestionale indicativo: non equivale automaticamente all'utile netto o al risultato fiscale, soprattutto per i beni usati soggetti al regime IVA del margine.</p>
    </section>
    <section id="movimenti" class="page hidden">
      <div class="panel">
        <div class="panel-head"><div><p class="eyebrow">REGISTRAZIONE</p><h3>Nuovo movimento</h3></div></div>
        <form id="movementForm" class="form-grid">
          <div><label>Tipo</label><select id="mType"><option value="sale">Vendita</option><option value="purchase">Acquisto merce</option></select></div>
          <div><label>Data</label><input id="mDate" type="date" required></div>
          <div class="span2"><label>Dispositivo / descrizione</label><input id="mProduct" placeholder="Es. iPhone 16 Pro 256 GB titanio" required></div>
          <div><label>Costo merce (€)</label><input id="mCost" type="number" step=".01" min="0" value="0"></div>
          <div><label>Importo vendita/acquisto (€)</label><input id="mAmount" type="number" step=".01" min="0" required></div>
          <div class="span2"><label>Note / permuta</label><input id="mNotes" placeholder="Dettagli facoltativi"></div>
          <div class="span2"><button class="primary">Salva movimento</button></div>
        </form>
      </div>
      <div class="panel"><div class="panel-head"><h3>Storico movimenti</h3><button id="exportMovements" class="subtle">Esporta CSV ↓</button></div><div id="movementTable" class="table-wrap"></div></div>
    </section>
    <section id="magazzino" class="page hidden">
      <div class="panel"><div class="panel-head"><h3>Aggiungi al magazzino</h3></div>
        <form id="stockForm" class="form-grid">
          <div class="span2"><label>Prodotto</label><input id="sProduct" placeholder="Es. iPhone 15 Pro Max 256 GB" required></div>
          <div><label>Quantità</label><input id="sQty" type="number" min="1" value="1" required></div>
          <div><label>Costo unitario (€)</label><input id="sCost" type="number" min="0" step=".01" required></div>
          <div><label>Prezzo previsto (€)</label><input id="sPrice" type="number" min="0" step=".01"></div>
          <div class="align-end"><button class="primary">Aggiungi prodotto</button></div>
        </form>
      </div>
      <div class="panel"><div class="panel-head"><h3>Disponibilità</h3></div><div id="stockTable" class="table-wrap"></div></div>
    </section>
    <section id="spese" class="page hidden">
      <div class="panel"><div class="panel-head"><h3>Registra una spesa</h3></div>
        <form id="expenseForm" class="form-grid">
          <div><label>Data</label><input id="eDate" type="date" required></div>
          <div><label>Categoria</label><select id="eCategory"><option>Affitto negozio</option><option>Utenze</option><option>Personale</option><option>Trasporti</option><option>Commercialista</option><option>Software e servizi</option><option>Altro</option></select></div>
          <div class="span2"><label>Descrizione</label><input id="eDescription" placeholder="Descrizione spesa" required></div>
          <div><label>Importo (€)</label><input id="eAmount" type="number" min="0" step=".01" required></div>
          <div class="align-end"><button class="primary">Salva spesa</button></div>
        </form>
      </div><div class="panel"><div class="panel-head"><h3>Spese registrate</h3></div><div id="expenseTable" class="table-wrap"></div></div>
    </section>
    <section id="report" class="page hidden">
      <div class="panel"><div class="panel-head"><div><p class="eyebrow">RIEPILOGO</p><h3>Report del mese corrente</h3></div></div><div id="reportContent" class="report-grid"></div><button id="exportAll" class="primary">Esporta dati CSV</button></div>
    </section>
    <footer>Smart Phone House · Gestionale privato · Sincronizzazione cloud dopo la configurazione</footer>
  </main>
</div>
<div id="toast" class="toast"></div>
<script src="app.js"></script><script src="assistente-smart-phone-house.js"></script>
</body></html>
