const ADMIN='smartphonehousestore@gmail.com';
let db=null, currentUser=null, cache={movements:[],stock:[],expenses:[]};
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(Number(n||0));
const today=()=>new Date().toISOString().slice(0,10);
$('mDate').value=today();$('eDate').value=today();
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2600)}
function configured(){return window.SPH_CONFIG&&SPH_CONFIG.url&&SPH_CONFIG.anonKey&&!SPH_CONFIG.url.includes('INSERISCI')}
function showLogin(msg=''){ $('login').classList.remove('hidden');$('app').classList.add('hidden');$('loginMsg').textContent=msg; }
function showApp(){ $('login').classList.add('hidden');$('app').classList.remove('hidden');$('userEmail').textContent=currentUser.email;loadAll(); }
async function boot(){
 if(!configured()){showLogin('Configurazione cloud da completare: consulta INSTALLAZIONE.txt nel pacchetto.');$('loginForm').addEventListener('submit',e=>e.preventDefault());return;}
 db=window.supabase.createClient(SPH_CONFIG.url,SPH_CONFIG.anonKey);
 const {data:{session}}=await db.auth.getSession();
 if(session){currentUser=session.user;if(currentUser.email.toLowerCase()===ADMIN)showApp();else{await db.auth.signOut();showLogin('Account non autorizzato.');}}
 db.auth.onAuthStateChange(async(_event,session)=>{if(session&&session.user.email.toLowerCase()===ADMIN){currentUser=session.user;showApp()}else if(!session){currentUser=null;showLogin()}});
}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();if(!db){showLogin('Prima configura il progetto cloud seguendo INSTALLAZIONE.txt.');return}
 const email=$('email').value.trim().toLowerCase();if(email!==ADMIN){showLogin('Questo indirizzo non è autorizzato.');return}
 const {error}=await db.auth.signInWithPassword({email,password:$('password').value});if(error)showLogin('Accesso non riuscito: verifica password e configurazione.');});
$('logout').onclick=async()=>{if(db)await db.auth.signOut()};
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>navigate(b.dataset.goto));
function navigate(page){document.querySelectorAll('.page').forEach(p=>p.classList.add('hidden'));$(page).classList.remove('hidden');document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===page));$('pageTitle').textContent=({dashboard:'Dashboard',movimenti:'Vendite e acquisti',magazzino:'Magazzino',spese:'Spese',report:'Report'})[page];$('crumb').textContent=page.toUpperCase();if(page==='report')renderReport();}
async function getRows(table){const {data,error}=await db.from(table).select('*').order('created_at',{ascending:false});if(error)throw error;return data||[]}
async function loadAll(){try{cache.movements=await getRows('movements');cache.stock=await getRows('inventory');cache.expenses=await getRows('expenses');renderAll()}catch(e){toast('Errore caricamento dati: '+e.message)}}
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

function downloadCSV(filename,rows){if(!rows.length){toast('Non ci sono dati da esportare');return}const cols=Object.keys(rows[0]);const csv=[cols.join(';'),...rows.map(r=>cols.map(c=>'"'+String(r[c]??'').replace(/"/g,'""')+'"').join(';'))].join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download=filename;a.click();URL.revokeObjectURL(a.href)}
$('exportMovements').onclick=()=>downloadCSV('smart-phone-house-movimenti.csv',cache.movements);
$('exportAll').onclick=()=>downloadCSV('smart-phone-house-report.csv',[...cache.movements.map(x=>({...x,tabella:'movimenti'})),...cache.expenses.map(x=>({...x,tabella:'spese'})),...cache.stock.map(x=>({...x,tabella:'magazzino'}))]);
boot();

if('serviceWorker' in navigator && location.protocol.startsWith('http')) window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
