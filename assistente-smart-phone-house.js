/* Smart Phone House - Assistente AI flottante
 * Richiede config.js con window.SPH_CONFIG.url e anonKey, e la Edge Function sph-assistant su Supabase.
 * Non contiene chiavi segrete: usa la sessione autenticata dell'amministratore.
 */
(() => {
  'use strict';
  if (window.__SPH_ASSISTANT_WIDGET__) return;
  window.__SPH_ASSISTANT_WIDGET__ = true;

  const css = `
  #sph-ai-launch{position:fixed;right:18px;bottom:22px;z-index:99998;border:0;border-radius:999px;background:#c9aa6e;color:#17130c;font:700 15px system-ui;padding:15px 19px;box-shadow:0 8px 30px #0008;cursor:pointer}
  #sph-ai-box{position:fixed;right:14px;bottom:82px;z-index:99999;width:min(390px,calc(100vw - 28px));height:min(570px,calc(100dvh - 115px));background:#151517;color:#f5f2eb;border:1px solid #6b5836;border-radius:18px;box-shadow:0 18px 55px #000b;display:none;overflow:hidden;font:14px system-ui}
  #sph-ai-box *{box-sizing:border-box} #sph-ai-head{display:flex;align-items:center;justify-content:space-between;padding:15px 16px;background:#211d17;border-bottom:1px solid #51432b}
  #sph-ai-head strong{font-size:15px;letter-spacing:.3px} #sph-ai-close{background:transparent;color:#fff;border:0;font-size:25px;padding:0 5px;cursor:pointer}
  #sph-ai-log{height:calc(100% - 132px);overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
  .sph-ai-msg{padding:11px 12px;border-radius:12px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;max-width:95%}
  .sph-ai-msg.bot{background:#242427;align-self:flex-start}.sph-ai-msg.user{background:#4b3b20;align-self:flex-end}
  #sph-ai-form{position:absolute;bottom:0;left:0;right:0;padding:10px;background:#1c1c1f;border-top:1px solid #39393d;display:flex;gap:8px}
  #sph-ai-input{min-width:0;flex:1;resize:none;height:48px;max-height:100px;border-radius:10px;border:1px solid #555;background:#0d0d0f;color:#fff;padding:10px;font:14px system-ui}
  #sph-ai-send{border:0;border-radius:10px;background:#c9aa6e;color:#17130c;font-weight:700;padding:0 14px}
  .sph-ai-confirm{margin-top:8px;padding:10px;border:1px solid #8a7042;border-radius:10px;background:#201c15}.sph-ai-confirm button{margin:8px 8px 0 0;padding:9px 12px;border:0;border-radius:8px;font-weight:700}.sph-ai-ok{background:#c9aa6e;color:#17130c}.sph-ai-cancel{background:#444;color:white}
  `;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const launch = document.createElement('button'); launch.id='sph-ai-launch'; launch.type='button'; launch.textContent='✦ Assistente AI';
  const box = document.createElement('section'); box.id='sph-ai-box'; box.setAttribute('aria-label','Assistente Smart Phone House');
  box.innerHTML = `<div id="sph-ai-head"><strong>✦ Assistente Smart Phone House</strong><button id="sph-ai-close" aria-label="Chiudi">×</button></div><div id="sph-ai-log"><div class="sph-ai-msg bot">Ciao! Sono l’assistente del tuo gestionale. Posso aiutarti a leggere vendite, margini, spese e magazzino, oppure preparare un movimento da confermare.</div></div><form id="sph-ai-form"><textarea id="sph-ai-input" placeholder="Scrivi qui…" required></textarea><button id="sph-ai-send" type="submit">Invia</button></form>`;
  document.body.append(launch,box);
  const $ = id => document.getElementById(id);
  const log = $('sph-ai-log');
  let client = null, pending = null;
  function say(text, who='bot'){const el=document.createElement('div');el.className='sph-ai-msg '+who;el.textContent=text;log.appendChild(el);log.scrollTop=log.scrollHeight;return el;}
  function eur(v){return Number(v||0).toLocaleString('it-IT',{style:'currency',currency:'EUR'});}
  function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
  async function getClient(){
    if(client)return client;
    if(!window.supabase?.createClient || !window.SPH_CONFIG?.url || !window.SPH_CONFIG?.anonKey) throw new Error('Configurazione Supabase non trovata.');
    client=window.supabase.createClient(window.SPH_CONFIG.url,window.SPH_CONFIG.anonKey);
    const {data:{session}}=await client.auth.getSession();
    if(!session) throw new Error('Accedi prima al gestionale per usare l’assistente.');
    if((session.user.email||'').toLowerCase()!=='smartphonehousestore@gmail.com') throw new Error('Account non autorizzato.');
    return client;
  }
  async function snapshot(db){
    const [m,e,i]=await Promise.all([
      db.from('movements').select('*').order('created_at',{ascending:false}).limit(100),
      db.from('expenses').select('*').order('created_at',{ascending:false}).limit(80),
      db.from('inventory').select('*').order('created_at',{ascending:false}).limit(80)
    ]);
    if(m.error)throw m.error;if(e.error)throw e.error;if(i.error)throw i.error;
    const month=today().slice(0,7);
    return {movements:(m.data||[]).filter(x=>(x.date||'').slice(0,7)===month),expenses:(e.data||[]).filter(x=>(x.date||'').slice(0,7)===month),inventory:i.data||[]};
  }
  function showDraft(data){
    pending=data;
    const card=document.createElement('div');card.className='sph-ai-confirm';
    const type={sale:'Vendita',purchase:'Acquisto merce',expense:'Spesa',inventory_add:'Carico magazzino'}[data.kind]||'Operazione';
    const details=`${type}\n${data.product||''}\nData: ${data.date||today()}\nCosto: ${eur(data.cost)}\nImporto: ${eur(data.amount)}${data.category?'\nCategoria: '+data.category:''}`;
    const p=document.createElement('div');p.textContent='Anteprima da controllare:\n'+details;card.appendChild(p);
    const ok=document.createElement('button');ok.className='sph-ai-ok';ok.textContent='Conferma e salva';
    const no=document.createElement('button');no.className='sph-ai-cancel';no.textContent='Annulla';
    ok.onclick=async()=>{ok.disabled=true;try{const db=await getClient();const {data:{session}}=await db.auth.getSession();let result;
      if(data.kind==='sale'||data.kind==='purchase') result=await db.from('movements').insert({type:data.kind,date:data.date||today(),product:data.product,cost:Number(data.cost||0),amount:Number(data.amount||0),notes:data.notes||'Registrato tramite Assistente AI',user_id:session.user.id});
      else if(data.kind==='expense') result=await db.from('expenses').insert({date:data.date||today(),category:data.category||'Altro',description:data.product,amount:Number(data.amount||0),user_id:session.user.id});
      else if(data.kind==='inventory_add') {const q=Number(data.quantity||1);result=await db.from('inventory').insert({product:data.product,quantity:q,unit_cost:Number(data.cost||0),expected_price:Number(data.amount||0),user_id:session.user.id});}
      if(result?.error)throw result.error;say('Operazione salvata nel gestionale.');card.remove();pending=null;
    }catch(err){say('Non sono riuscito a salvare: '+(err.message||'errore'));ok.disabled=false;}};
    no.onclick=()=>{card.remove();pending=null;say('Operazione annullata.');};card.append(ok,no);log.appendChild(card);log.scrollTop=log.scrollHeight;
  }
  async function send(message){
    say(message,'user');const wait=say('Sto controllando i dati del gestionale…');
    try{const db=await getClient();const dataSnapshot=await snapshot(db);
      const {data,error}=await db.functions.invoke('sph-assistant',{body:{message,snapshot:dataSnapshot}});
      if(error)throw new Error(error.message||'Funzione AI non raggiungibile.');if(data?.error)throw new Error(data.error);
      wait.remove();if(data.kind==='question'){say(data.message||'Non ho trovato una risposta.');return;}
      if(!['sale','purchase','expense','inventory_add'].includes(data.kind))throw new Error('Risposta AI non riconosciuta.');
      showDraft(data);if(data.message)say(data.message);
    }catch(err){wait.remove();say('Attenzione: '+(err.message||'errore')+'. Verifica che la funzione sph-assistant sia attiva su Supabase e che OPENAI_API_KEY sia configurata nei Secrets.');}
  }
  launch.onclick=()=>{box.style.display='block';launch.style.display='none';$('sph-ai-input').focus();};
  $('sph-ai-close').onclick=()=>{box.style.display='none';launch.style.display='block';};
  $('sph-ai-form').onsubmit=e=>{e.preventDefault();const input=$('sph-ai-input');const value=input.value.trim();if(!value)return;input.value='';send(value);};
})();
