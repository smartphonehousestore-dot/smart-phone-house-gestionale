const ADMIN='smartphonehousestore@gmail.com';
let db=null, currentUser=null, cache={movements:[],stock:[],expenses:[]};
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(Number(n||0));
const today=()=>new Date().toISOString().slice(0,10);
$('mDate').value=today();$('eDate').value=today();
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2600)}
function configured(){return window.SPH_CONFIG&&SPH_CONFIG.url&&SPH_CONFIG.anonKey&&!SPH_CONFIG.url.includes('INSERISCI')}
function showLogin(msg=''){ $('login').classList.remove('hidden');$('app').classList.add('hidden');$('loginMsg').textContent=msg; }
function showApp(){ $('login').classList.add('hidden');$('app').classList.remove('hidden');$('userEmail').textContent=currentUser.email;loadAll();watchMonthlyTarget(); }
async function boot(){
 if(!configured()){showLogin('Configurazione cloud da completare: consulta INSTALLAZIONE.txt nel pacchetto.');$('loginForm').addEventListener('submit',e=>e.preventDefault());return;}
 db=window.supabase.createClient(SPH_CONFIG.url,SPH_CONFIG.anonKey);
 const {data:{session}}=await db.auth.getSession();
 if(session){currentUser=session.user;if(currentUser.email.toLowerCase()===ADMIN)showApp();else{await db.auth.signOut();showLogin('Account non autorizzato.');}}
 db.auth.onAuthStateChange(async(_event,session)=>{if(session&&session.user.email.toLowerCase()===ADMIN){currentUser=session.user;showApp()}else if(!session){currentUser=null;unwatchMonthlyTarget();showLogin()}});
}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();if(!db){showLogin('Prima configura il progetto cloud seguendo INSTALLAZIONE.txt.');return}
 const email=$('email').value.trim().toLowerCase();if(email!==ADMIN){showLogin('Questo indirizzo non è autorizzato.');return}
 const {error}=await db.auth.signInWithPassword({email,password:$('password').value});if(error)showLogin('Accesso non riuscito: verifica password e configurazione.');});
$('logout').onclick=async()=>{if(db)await db.auth.signOut()};
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>navigate(b.dataset.goto));
function navigate(page){document.querySelectorAll('.page').forEach(p=>p.classList.add('hidden'));$(page).classList.remove('hidden');document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===page));$('pageTitle').textContent=({dashboard:'Dashboard',movimenti:'Vendite e acquisti',magazzino:'Magazzino',spese:'Spese',report:'Report'})[page];$('crumb').textContent=page.toUpperCase();if(page==='report')renderReport();}
async function getRows(table){const {data,error}=await db.from(table).select('*').order('created_at',{ascending:false});if(error)throw error;return data||[]}
async function loadAll(){loadMonthlyTarget();try{cache.movements=await getRows('movements');cache.stock=await getRows('inventory');cache.expenses=await getRows('expenses');renderAll()}catch(e){toast('Errore caricamento dati: '+e.message)}}

// Obiettivo utile mensile: legge target_amount e achieved_amount da monthly_targets (dicembre 2026).
const TARGET_YEAR=2026, TARGET_MONTH=12, TARGET_DEFAULTS={target:6000,achieved:1798};
let targetChannel=null, targetPoll=null;
const groupInt=n=>String(Math.trunc(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
function euro(n){n=Number(n||0);const cents=Math.round(Math.abs(n)*100)%100;return (n<0?'-':'')+groupInt(n)+(cents?','+String(cents).padStart(2,'0'):'')+' €'}
function isTargetMonth(r){
 const ym=`${TARGET_YEAR}-${String(TARGET_MONTH).padStart(2,'0')}`;
 for(const k of ['month','target_month','period','month_year','reference_month','month_start','date']){const v=r[k];if(typeof v==='string'&&(v.startsWith(ym)||v===`${TARGET_MONTH}/${TARGET_YEAR}`||v===`${TARGET_MONTH}-${TARGET_YEAR}`))return true}
 return Number(r.year)===TARGET_YEAR&&Number(r.month)===TARGET_MONTH;
}
function renderMonthlyTarget(target,achieved,source,state){
 target=Math.max(0,Number(target)||0);achieved=Number(achieved)||0;
 const pct=target>0?achieved/target*100:0, remaining=Math.max(0,target-achieved), width=Math.min(100,Math.max(0,pct));
 const pctText=new Intl.NumberFormat('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(pct)+'%';
 $('tAchieved').textContent=euro(achieved);$('tTarget').textContent=euro(target);$('tPercent').textContent=pctText;$('tRemaining').textContent=euro(remaining);
 $('goalHeadline').textContent=euro(target);$('tScaleEnd').textContent=euro(target);
 $('tBarFill').style.width=width+'%';$('tBar').classList.toggle('done',pct>=100);
 $('tBar').setAttribute('aria-valuenow',width.toFixed(2));$('tBar').setAttribute('aria-valuetext',pctText+' raggiunto');
 const s=$('targetSource');s.textContent=source;s.className='target-source '+(state||'');
}
async function loadMonthlyTarget(){
 if(!db)return;
 const {data,error}=await db.from('monthly_targets').select('*');
 if(error){renderMonthlyTarget(TARGET_DEFAULTS.target,TARGET_DEFAULTS.achieved,'Valori iniziali · lettura Supabase non riuscita','warn');return}
 const row=(data||[]).find(isTargetMonth);
 if(!row){renderMonthlyTarget(TARGET_DEFAULTS.target,TARGET_DEFAULTS.achieved,'Valori iniziali · riga dicembre 2026 non trovata','warn');return}
 renderMonthlyTarget(row.target_amount,row.achieved_amount,'Sincronizzato con Supabase','live');
}
function watchMonthlyTarget(){
 if(!db||targetChannel)return;
 targetChannel=db.channel('sph-monthly-targets').on('postgres_changes',{event:'*',schema:'public',table:'monthly_targets'},()=>loadMonthlyTarget()).subscribe();
 targetPoll=setInterval(()=>{if(!document.hidden)loadMonthlyTarget()},30000);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&targetChannel)loadMonthlyTarget()});
function unwatchMonthlyTarget(){if(targetChannel){db.removeChannel(targetChannel);targetChannel=null}if(targetPoll){clearInterval(targetPoll);targetPoll=null}}
function monthRows(rows,dateField='date'){const m=today().slice(0,7);return rows.filter(r=>(r[dateField]||'').slice(0,7)===m)}
function renderAll(){renderDashboard();renderMovements();renderStock();renderExpenses();renderReport()}
function table(headers,rows){if(!rows.length)return '<p class="muted pad">Nessun dato registrato.</p>';return '<table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>'}
function renderDashboard(){const ms=monthRows(cache.movements),sales=ms.filter(x=>x.type==='sale'),purchases=ms.filter(x=>x.type==='purchase'),expenses=monthRows(cache.expenses);const sum=(a,k)=>a.reduce((s,x)=>s+Number(x[k]||0),0);$('kSales').textContent=money(sum(sales,'amount'));$('kMargin').textContent=money(sales.reduce((s,x)=>s+Number(x.amount||0)-Number(x.cost||0),0));$('kPurchases').textContent=money(sum(purchases,'amount'));$('kExpenses').textContent=money(sum(expenses,'amount'));const recent=[...cache.movements.slice(0,5).map(x=>({...x,kind:x.type==='sale'?'Vendita':'Acquisto'})),...cache.expenses.slice(0,3).map(x=>({...x,kind:'Spesa',product:x.description}))].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,6);$('recent').innerHTML=table(['Data','Tipo','Descrizione','Importo'],recent.map(x=>`<tr><td>${x.date||''}</td><td>${x.kind}</td><td>${esc(x.product||'')}</td><td>${money(x.amount)}</td></tr>`))}
function renderMovements(){$('movementTable').innerHTML=table(['Data','Tipo','Prodotto','Costo','Importo','Margine'],cache.movements.map(x=>`<tr><td>${x.date}</td><td>${x.type==='sale'?'Vendita':'Acquisto'}</td><td>${esc(x.product)}</td><td>${money(x.cost)}</td><td>${money(x.amount)}</td><td class="${x.type==='sale'?'positive':''}">${money(x.type==='sale'?Number(x.amount)-Number(x.cost):0)}</td></tr>`))}
function renderStock(){$('stockTable').innerHTML=table(['Prodotto','Quantità','Costo unit.','Prezzo previsto','Valore costo'],cache.stock.map(x=>`<tr><td>${esc(x.product)}</td><td>${x.quantity}</td><td>${money(x.unit_cost)}</td><td>${money(x.expected_price)}</td><td>${money(x.quantity*x.unit_cost)}</td></tr>`))}
function renderExpenses(){$('expenseTable').innerHTML=table(['Data','Categoria','Descrizione','Importo'],cache.expenses.map(x=>`<tr><td>${x.date}</td><td>${esc(x.category)}</td><td>${esc(x.description)}</td><td>${money(x.amount)}</td></tr>`))}
function renderReport(){const ms=monthRows(cache.movements),sales=ms.filter(x=>x.type==='sale'),purchases=ms.filter(x=>x.type==='purchase'),ex=monthRows(cache.expenses);const sum=(a,k)=>a.reduce((s,x)=>s+Number(x[k]||0),0);const gross=sales.reduce((s,x)=>s+Number(x.amount)-Number(x.cost),0);const vals=[['Vendite',sum(sales,'amount')],['Acquisti merce',sum(purchases,'amount')],['Margine lordo vendite',gross],['Spese registrate',sum(ex,'amount')],['Differenza gestionale indicativa',gross-sum(ex,'amount')]];$('reportContent').innerHTML=vals.map(([k,v])=>`<div class="report-item"><span>${k}</span><strong>${money(v)}</strong></div>`).join('')}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('movementForm').onsubmit=async e=>{e.preventDefault();const row={type:$('mType').value,date:$('mDate').value,product:$('mProduct').value.trim(),cost:Number($('mCost').value||0),amount:Number($('mAmount').value),notes:$('mNotes').value.trim(),user_id:currentUser.id};const {error}=await db.from('movements').insert(row);if(error){toast(error.message);return}e.target.reset();$('mDate').value=today();$('mCost').value='0';toast('Movimento salvato');await loadAll()};
$('stockForm').onsubmit=async e=>{e.preventDefault();const row={product:$('sProduct').value.trim(),quantity:Number($('sQty').value),unit_cost:Number($('sCost').value),expected_price:Number($('sPrice').value||0),user_id:currentUser.id};const {error}=await db.from('inventory').insert(row);if(error){toast(error.message);return}e.target.reset();$('sQty').value='1';toast('Prodotto aggiunto al magazzino');await loadAll()};
$('expenseForm').onsubmit=async e=>{e.preventDefault();const row={date:$('eDate').value,category:$('eCategory').value,description:$('eDescription').value.trim(),amount:Number($('eAmount').value),user_id:currentUser.id};const {error}=await db.from('expenses').insert(row);if(error){toast(error.message);return}e.target.reset();$('eDate').value=today();toast('Spesa registrata');await loadAll()};

// Assistente rapido: interpreta operazioni comuni e chiede sempre conferma.
let assistantDraft=null;
const euroNumber=s=>Number(String(s).replace(/\./g,'').replace(',','.'));
function parseAssistant(raw){
 const t=raw.trim(); if(!t) throw new Error('Scrivi prima un’operazione.');
 const date=t.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})\b/);
 const isoDate=date?`${date[3]}-${date[2].padStart(2,'0')}-${date[1].padStart(2,'0')}`:today();
 const nums=[...t.matchAll(/(?:€\s*)?(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:euro|€)?/gi)].map(m=>({value:euroNumber(m[1]),index:m.index,text:m[0]}));
 let type=null, amount=null, cost=0, product=t;
 if(/\b(vendut[oaie]|vendita|incassat[oaie])\b/i.test(t)){
   type='sale';
   const am=t.match(/\b(?:a|per|incassat[oaie])\s*(?:€\s*)?(\d[\d.,]*)\s*(?:euro|€)?/i);
   const co=t.match(/\b(?:pagat[oaie]|cost[oa]|comprat[oa]|acquistat[oa])\s*(?:€\s*)?(\d[\d.,]*)\s*(?:euro|€)?/i);
   if(am) amount=euroNumber(am[1]); else if(nums.length) amount=nums[0].value;
   if(co) cost=euroNumber(co[1]); else if(nums.length>1) cost=nums[1].value;
   if(amount==null||!co&&nums.length<2) throw new Error('Per una vendita indicami sia il prezzo incassato sia quanto ti era costato. Esempio: “Venduto iPhone 16 a 600 euro, pagato 390 euro”.');
   product=t.replace(/\b(ho\s+)?vendut[oaie]\b/i,'').replace(/\b(vendita)\b/i,'').replace(/\b(?:a|per|incassat[oaie])\s*(?:€\s*)?\d[\d.,]*\s*(?:euro|€)?/i,'').replace(/\b(?:pagat[oaie]|cost[oa]|comprat[oa]|acquistat[oa])\s*(?:€\s*)?\d[\d.,]*\s*(?:euro|€)?/i,'').trim();
 } else if(/\b(comprat[oaie]|acquistat[oaie]|acquisto)\b/i.test(t)){
   type='purchase'; const m=t.match(/\b(?:a|per|spes[oa])\s*(?:€\s*)?(\d[\d.,]*)\s*(?:euro|€)?/i); amount=m?euroNumber(m[1]):(nums.length?nums[0].value:null);
   if(amount==null) throw new Error('Indica il costo dell’acquisto. Esempio: “Comprato iPhone 15 Pro a 350 euro”.');
   product=t.replace(/\b(ho\s+)?(comprat[oaie]|acquistat[oaie]|acquisto)\b/i,'').replace(/\b(?:a|per|spes[oa])\s*(?:€\s*)?\d[\d.,]*\s*(?:euro|€)?/i,'').trim(); cost=amount;
 } else if(/\b(spesa|speso|pagat[oa])\b/i.test(t)){
   type='expense'; const m=t.match(/(?:€\s*)?(\d[\d.,]*)\s*(?:euro|€)?/i); amount=m?euroNumber(m[1]):null;
   if(amount==null) throw new Error('Indica l’importo della spesa. Esempio: “Spesa luce 120 euro”.');
   product=t.replace(/\b(ho\s+)?(registr[oa]|spes[oa]|pagat[oa])\b/i,'').replace(/(?:€\s*)?\d[\d.,]*\s*(?:euro|€)?/i,'').trim();
 } else if(/\b(magazzino|permuta|ritirat[oa])\b/i.test(t)){
   throw new Error('Per evitare errori, permute e carichi di magazzino li gestiamo nel modulo Magazzino per ora.');
 } else throw new Error('Non riconosco ancora il tipo. Usa “venduto”, “comprato” oppure “spesa”.');
 product=product.replace(/^[:,-\s]+|[:,-\s]+$/g,'')||'Operazione senza descrizione';
 return {type,date:isoDate,product,cost,amount,notes:'Registrato tramite Assistente Smart Phone House'};
}
function showAssistantPreview(d){assistantDraft=d;const typeName={sale:'Vendita',purchase:'Acquisto merce',expense:'Spesa'}[d.type];
 $('assistantPreview').innerHTML=`<strong>Controlla prima di salvare</strong><div class="assistant-fields"><label class="wide">Descrizione<input id="aProduct" value="${esc(d.product)}"></label><label>Tipo<select id="aType"><option value="sale" ${d.type==='sale'?'selected':''}>Vendita</option><option value="purchase" ${d.type==='purchase'?'selected':''}>Acquisto</option><option value="expense" ${d.type==='expense'?'selected':''}>Spesa</option></select></label><label>Data<input id="aDate" type="date" value="${d.date}"></label><label>Costo merce (€)<input id="aCost" type="number" min="0" step="0.01" value="${d.cost}"></label><label>Importo (€)<input id="aAmount" type="number" min="0" step="0.01" value="${d.amount}"></label></div><div class="actions"><button id="assistantSave" class="primary" type="button">Conferma e salva</button><button id="assistantCancel" type="button">Annulla</button></div>`;
 $('assistantPreview').classList.remove('hidden');$('assistantSave').onclick=saveAssistantDraft;$('assistantCancel').onclick=()=>{$('assistantPreview').classList.add('hidden');assistantDraft=null};
}
$('assistantAnalyze').onclick=()=>{try{showAssistantPreview(parseAssistant($('assistantText').value))}catch(e){toast(e.message)}};
async function saveAssistantDraft(){if(!assistantDraft)return;const d={...assistantDraft,type:$('aType').value,date:$('aDate').value,product:$('aProduct').value.trim(),cost:Number($('aCost').value||0),amount:Number($('aAmount').value)};
 if(!d.product||!d.date||!Number.isFinite(d.amount)||d.amount<0||!Number.isFinite(d.cost)||d.cost<0){toast('Controlla descrizione e importi.');return}
 let error;
 if(d.type==='expense') {const r=await db.from('expenses').insert({date:d.date,category:'Altro',description:d.product,amount:d.amount,user_id:currentUser.id});error=r.error}
 else {const r=await db.from('movements').insert({type:d.type,date:d.date,product:d.product,cost:d.cost,amount:d.amount,notes:d.notes,user_id:currentUser.id});error=r.error}
 if(error){toast('Errore salvataggio: '+error.message);return}
 $('assistantPreview').classList.add('hidden');$('assistantText').value='';assistantDraft=null;toast('Operazione registrata nel cloud');await loadAll();
}

function downloadCSV(filename,rows){if(!rows.length){toast('Non ci sono dati da esportare');return}const cols=Object.keys(rows[0]);const csv=[cols.join(';'),...rows.map(r=>cols.map(c=>'"'+String(r[c]??'').replace(/"/g,'""')+'"').join(';'))].join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download=filename;a.click();URL.revokeObjectURL(a.href)}
$('exportMovements').onclick=()=>downloadCSV('smart-phone-house-movimenti.csv',cache.movements);
$('exportAll').onclick=()=>downloadCSV('smart-phone-house-report.csv',[...cache.movements.map(x=>({...x,tabella:'movimenti'})),...cache.expenses.map(x=>({...x,tabella:'spese'})),...cache.stock.map(x=>({...x,tabella:'magazzino'}))]);
boot();

if('serviceWorker' in navigator && location.protocol.startsWith('http')) window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
