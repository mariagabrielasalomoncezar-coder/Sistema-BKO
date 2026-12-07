const CONFIG=window.VIVA_CONFIG||{};
const SB=CONFIG.supabaseUrl||''; const KEY=CONFIG.supabaseAnonKey||'';
const AUTH='vivaBkoAuthV1';
let session=null, dashboardState=null, orders=[], clients=[], rules=[];
let currentView='dashboard', tvTimer=null, tvZoom=1;
let currentCnpjData=null, commercialItemSeq=0, reportTab='all', pendingDeliveryFilter='';
const PRODUCT_SEED=['MÓVEL','TI','APARELHO','AVANÇADO','BANDA LARGA'];
const SUBPRODUCT_SEED=['ALTA','LINK DEDICADO','MIGRAÇÃO','MIGRAÇÃO LINA PARA VVN','PF/PJ','PORTABILIDADE','SIP','UPGRADE'];
const SUBITEM_SEED=['MDM','Pacote dados','Travel','1GB','3GB','6GB','10GB','12GB','15GB','20GB','25GB','30GB','40GB','50GB','60GB','80GB','100GB','400MBPS','500MBPS','600MBPS','700MBPS'];
const MONTH_OPTIONS=['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];
const SYSTEM_SEED=['ESTRUTURANTE','VIVOCORP','FENIX','OUTRO'];
const STATUS_SEED=['ANÁLISE BKO','ANÁLISE DE CRÉDITO','ANÁLISE DE FRAUDE','AGUARDANDO INFORMAÇÃO','EM ANDAMENTO','F1 GANHA','APROVADO','REPROVADO CRÉDITO','REPROVADO FRAUDE','CANCELADO'];
const DELIVERY_SEED=['','AGUARDANDO INSTALAÇÃO','AG. INSTALAÇÃO','AG. ENTREGA','F1 GANHA','LOGÍSTICA CONCLUÍDA','CONCLUÍDO','CANCELADO'];
const DEFAULT_BKO_RESPONSAVEIS=['Guilherme Chagas','Guilherme Aparecido','Alexa'];
const DRAFT_PREFIX='vivaBkoDraftV18_';
function applyTvZoom(){const el=document.querySelector('.tv-shell');if(el)el.style.zoom=String(tvZoom);const lbl=document.getElementById('tvZoomLabel');if(lbl)lbl.textContent=Math.round(tvZoom*100)+'%'}
function changeTvZoom(delta){tvZoom=Math.max(.7,Math.min(1.4,Math.round((tvZoom+delta)*10)/10));applyTvZoom()}
function resetTvZoom(){tvZoom=1;applyTvZoom()}
const STATUSES=STATUS_SEED;
const DELIVERY=DELIVERY_SEED;
const app=document.getElementById('app');
function token(){return session?.access_token||''} function uid(){return session?.user?.id||''}
function toast(m){const t=document.createElement('div');t.className='toast';t.textContent=m;document.body.appendChild(t);setTimeout(()=>t.remove(),2300)}
function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]))}
function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase()}
function money(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}

function parseNum(v){if(typeof v==='number')return Number.isFinite(v)?v:0;let x=String(v??'').trim().replace(/R\$/gi,'').replace(/\s/g,'');if(!x)return 0;if(x.includes(',')&&x.includes('.'))x=x.replace(/\./g,'').replace(',','.');else if(x.includes(','))x=x.replace(',','.');const n=Number(x);return Number.isFinite(n)?n:0}
function asArray(v){if(Array.isArray(v))return v.filter(Boolean);if(v==null||v==='')return[];return String(v).split(/[,;|]/).map(x=>x.trim()).filter(Boolean)}
function uniq(vals){return [...new Set(vals.filter(Boolean).map(x=>String(x).trim()).filter(Boolean))]}
function isAwaitingInstallation(o){const e=norm(o?.status_entrega);return e==='aguardando instalacao'||e==='ag. instalacao'||e.includes('aguardando instalacao')}
function catalog(key,fallback=[]){const cfg=ensureBkoConfig();const arr=cfg.catalogs?.[key];return Array.isArray(arr)?arr.filter(Boolean):[...fallback]}
function dynamicProductOptions(){return catalog('produtos',PRODUCT_SEED)}
function dynamicSubProductOptions(){return catalog('subprodutos',SUBPRODUCT_SEED)}
function dynamicSubItemOptions(){return catalog('subitens',SUBITEM_SEED)}
function systemOptions(){return catalog('sistemasVivo',SYSTEM_SEED)}
function statusOptions(){return catalog('statusPedido',STATUS_SEED)}
function deliveryOptions(){return catalog('statusEntrega',DELIVERY_SEED)}
function tramitationOptions(){return catalog('tramitacao',MONTH_OPTIONS)}
function forecastOptions(){return catalog('previsao',MONTH_OPTIONS)}
function dueDateOptions(){return catalog('vencimentos',[3,15,17,25]).map(Number).filter(Boolean).sort((a,b)=>a-b)}
function renderMultiSelect(id,options,selected=[],placeholder='Selecionar'){selected=asArray(selected);const canonical=new Map(options.map(o=>[norm(o),o]));selected=selected.map(v=>canonical.get(norm(v))||v);const merged=[...options,...selected];const seen=new Set();options=merged.filter(v=>{const k=norm(v);if(!k||seen.has(k))return false;seen.add(k);return true});selected=[...new Map(selected.map(v=>[norm(v),v])).values()];const selNorm=new Set(selected.map(norm));const label=selected.length?selected.join(', '):placeholder;return `<div class="multi-select" id="${id}"><button type="button" class="multi-select-toggle" onclick="toggleMultiSelect('${id}',event)"><span>${esc(label)}</span><b>⌄</b></button><div class="multi-select-menu"><input type="search" placeholder="Pesquisar" oninput="filterMultiSelect('${id}',this.value)"><div class="multi-select-options">${options.map(o=>`<label data-ms-opt="${esc(norm(o))}"><input type="checkbox" value="${esc(o)}" ${selNorm.has(norm(o))?'checked':''} onchange="multiSelectChanged('${id}')"><span>${esc(o)}</span></label>`).join('')}</div></div></div>`}
function toggleMultiSelect(id,e){e?.stopPropagation();document.querySelectorAll('.multi-select.open').forEach(x=>{if(x.id!==id)x.classList.remove('open')});document.getElementById(id)?.classList.toggle('open')}
function filterMultiSelect(id,q){const n=norm(q);document.querySelectorAll(`#${CSS.escape(id)} [data-ms-opt]`).forEach(x=>x.style.display=!n||x.dataset.msOpt.includes(n)?'flex':'none')}
function multiSelectValues(id){return [...(document.querySelectorAll(`#${CSS.escape(id)} input[type=checkbox]:checked`)||[])].map(x=>x.value)}
function refreshDeltaFields(){document.querySelectorAll('.commercial-item').forEach(el=>{const idx=el.dataset.itemIndex;const allowed=itemIsMigration({produto:multiSelectValues(`produto_${idx}`),sub_produto:multiSelectValues(`subproduto_${idx}`),sub_item:multiSelectValues(`subitem_${idx}`)});const input=el.querySelector('[data-field="delta"]');if(input){input.disabled=!allowed;input.required=allowed;if(!allowed)input.value='';}})}
function multiSelectChanged(id){const box=document.getElementById(id);if(!box)return;const vals=multiSelectValues(id);const span=box.querySelector('.multi-select-toggle span');if(span)span.textContent=vals.length?vals.join(', '):'Selecionar';refreshDeltaFields();scheduleDraftSave()}
document.addEventListener('click',e=>{if(!e.target.closest('.multi-select'))document.querySelectorAll('.multi-select.open').forEach(x=>x.classList.remove('open'))})
window.addEventListener('pagehide',()=>saveDraftNow());document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveDraftNow()})
function itemIsMigration(it){return [...asArray(it.produto),...asArray(it.sub_produto),...asArray(it.sub_item)].some(x=>norm(x)==='migracao')}
function dashboardRevenueForItem(it){return itemIsMigration(it)?parseNum(it.delta):parseNum(it.valor_contrato)}
function commercialItemsFromOrder(o){if(Array.isArray(o?.itens_comerciais)&&o.itens_comerciais.length)return o.itens_comerciais;if(typeof o?.itens_comerciais==='string'){try{const a=JSON.parse(o.itens_comerciais);if(Array.isArray(a)&&a.length)return a}catch{}}if(!o)return[];return [{debito_automatico:o.debito_automatico||'',quality:o.quality||'',vencimento:o.vencimento||'',tipo_cliente:o.tipo_cliente||'',produto:uniq([...asArray(o.produto_planilha||o.modalidade),...asArray(o.tronco)]),sub_produto:asArray(o.sub_produto||o.subproduto),sub_item:asArray(o.sub_item),delta:o.delta||'',outro:o.outro||'',quantidade:o.quantidade??1,valor_unitario:o.valor_unitario??'',valor_contrato:o.valor_contrato??0,dashboard_product:o.dashboard_product||'',dashboard_product_2:o.dashboard_product_2||'',subir_dashboard:o.subir_dashboard===true||!!o.dashboard_synced_at}]}
// Contagem por item comercial: não confundir número de pedidos/linhas com unidades.
function itemQuantity(it){return Math.max(0,parseNum(it?.quantidade??1))}
function productText(it){return [...asArray(it?.produto),...asArray(it?.sub_produto),...asArray(it?.dashboard_product),...asArray(it?.dashboard_product_2)].map(norm).join(' ')}
function operationalItems(list){return list.flatMap(o=>commercialItemsFromOrder(o).map(it=>({order:o,item:it,quantity:itemQuantity(it),text:productText(it)})))}
function isOperationalPending(o,it){const st=norm(it?.dados_pedido?.status_pedido||o.status_pedido),delivery=norm(it?.dados_entrega?.status_entrega||o.status_entrega);return !/(cancel|reprov|concluid)/.test(st)&&!/(cancel|concluid|instalad|entregue)/.test(delivery)}
function tramitationCounts(list){const r={movel:0,banda:0,renovacao:0};for(const {order,item,quantity,text} of operationalItems(list)){if(!isOperationalPending(order,item))continue;if(text.includes('banda larga')||text.includes('fibra'))r.banda+=quantity;else if(text.includes('movel')&&(text.includes('renov')||text.includes('migracao')))r.renovacao+=quantity;else if((text.includes('movel')||text.includes('portabilidade'))&&(text.includes('alta')||text.includes('portabilidade')))r.movel+=quantity;}return r}
function dateBR(value){if(!value)return '-';const d=String(value).slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)?`${d.slice(8,10)}/${d.slice(5,7)}/${d.slice(0,4)}`:d}
function orderSchedulingDate(o){return commercialItemsFromOrder(o).map(i=>i.dados_entrega?.data_agendamento).find(Boolean)||o.data_agendamento||''}
function productItemSummary(list){const m=new Map();for(const {order,item,quantity} of operationalItems(list)){const name=asArray(item.produto).join(', ')||order.produto_planilha||order.modalidade||'Não informado';const key=norm(name);if(!m.has(key))m.set(key,{name,pedidos:0,ids:new Set(),valor:0,quantidade:0,aprovados:0});const v=m.get(key);if(!v.ids.has(order.id)){v.ids.add(order.id);v.pedidos++;if(norm(item.dados_pedido?.status_pedido||order.status_pedido)==='aprovado')v.aprovados++}v.quantidade+=quantity;v.valor+=parseNum(item.valor_contrato)}return [...m.values()].sort((a,b)=>b.valor-a.valor)}
function draftKey(){return DRAFT_PREFIX+(uid()||'anon')}
function getDraft(){try{return JSON.parse(localStorage.getItem(draftKey())||'null')}catch{return null}}
function clearDraft(){localStorage.removeItem(draftKey())}
let draftTimer=null;
function scheduleDraftSave(){clearTimeout(draftTimer);draftTimer=setTimeout(saveDraftNow,250)}
function saveDraftNow(){if(currentView!=='novo'||!document.getElementById('orderForm'))return;try{const data=collectFormState(true);localStorage.setItem(draftKey(),JSON.stringify({savedAt:new Date().toISOString(),data}));const el=document.getElementById('draftStatus');if(el)el.textContent='Rascunho salvo automaticamente ✓'}catch(e){console.warn('draft',e)}}
function discardDraft(){if(confirm('Descartar o rascunho deste pedido?')){clearDraft();renderForm(null,true);toast('Rascunho descartado')}}
function formatCnpjInput(el){let v=cleanCnpj(el.value).slice(0,14);v=v.replace(/^(\d{2})(\d)/,'$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/,'$1.$2.$3').replace(/\.(\d{3})(\d)/,'.$1/$2').replace(/(\/\d{4})(\d)/,'$1-$2');el.value=v;if(cleanCnpj(v).length===14)lookupCnpj()}
function renderCnpjDetails(d){const box=document.getElementById('cnpjDetails');if(!box)return;if(!d){box.innerHTML='';return}const rows=[['Nome fantasia',d.nome_fantasia],['Situação',d.situacao],['Abertura',d.abertura],['CEP',d.cep],['Endereço',d.endereco],['Bairro',d.bairro],['Cidade',d.cidade],['UF',d.uf],['Telefone',d.telefone],['E-mail',d.email],['CNAE',d.cnae],['Porte',d.porte],['Natureza jurídica',d.natureza_juridica],['Matriz/Filial',d.matriz_filial],['Representante',d.representante]].filter(x=>x[1]);box.innerHTML=rows.length?`<div class="cnpj-details">${rows.map(([k,v])=>`<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>`:''}

function saveSession(s){session=s;if(s)localStorage.setItem(AUTH,JSON.stringify(s));else localStorage.removeItem(AUTH)}
function loadSession(){try{session=JSON.parse(localStorage.getItem(AUTH)||'null')}catch{session=null}}
async function api(path,opt={}){const headers={apikey:KEY,Authorization:`Bearer ${token()||KEY}`,'Content-Type':'application/json',...(opt.headers||{})};const r=await fetch(`${SB}${path}`,{...opt,headers});if(r.status===401&&session?.refresh_token){if(await refresh()){return api(path,opt)}}if(!r.ok){let b={};try{b=await r.json()}catch{};throw new Error(b.message||b.msg||b.error_description||`Erro ${r.status}`)}if(r.status===204)return null;const txt=await r.text();return txt?JSON.parse(txt):null}
async function refresh(){try{const r=await fetch(`${SB}/auth/v1/token?grant_type=refresh_token`,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:session.refresh_token})});if(!r.ok)throw 0;saveSession(await r.json());return true}catch{saveSession(null);return false}}
async function login(e){e.preventDefault();loginError.textContent='';try{const r=await fetch(`${SB}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({email:loginEmail.value.trim(),password:loginPassword.value})});const b=await r.json();if(!r.ok)throw new Error(b.error_description||'E-mail ou senha inválidos');saveSession(b);await boot()}catch(err){loginError.textContent=err.message}}
function logout(){saveSession(null);renderLogin()}
function renderLogin(){app.innerHTML=`<div class="login-shell"><div class="login-card"><img src="logo-viva.png"><h1>Sistema de Alimentação BKO</h1><p>Cadastre e acompanhe pedidos. Somente pedidos aprovados são enviados ao Dashboard Viva Conecta.</p><form onsubmit="login(event)"><label>E-mail</label><input id="loginEmail" type="email" required><label>Senha</label><input id="loginPassword" type="password" required><div id="loginError" class="login-error"></div><button class="btn primary login-btn">Entrar</button></form></div></div>`}
async function loadDashboard(){const rows=await api('/rest/v1/viva_state?id=eq.1&select=data');dashboardState=rows?.[0]?.data||null}
async function loadAll(){await Promise.all([loadDashboard(),loadOrders(),loadClients(),loadRules()])}
async function loadOrders(){orders=await api('/rest/v1/bko_orders?select=*&order=created_at.desc')||[]}
async function loadClients(){clients=await api('/rest/v1/bko_clients?select=*&order=razao_social.asc')||[]}
async function loadRules(){rules=await api('/rest/v1/bko_rules?select=*&order=modalidade.asc')||[]}
function dashboardConsultants(){return (dashboardState?.people||[]).filter(p=>p.active!==false)}
function ensureBkoConfig(){
  if(!dashboardState)dashboardState={};
  if(!dashboardState.bkoConfig||typeof dashboardState.bkoConfig!=='object')dashboardState.bkoConfig={};
  const cfg=dashboardState.bkoConfig;
  if(!Array.isArray(cfg.consultants))cfg.consultants=dashboardConsultants().map(p=>({name:p.name,team:p.team||'',active:true}));
  // Não reinserir consultores removidos pelo administrador (inclusive Clara).
  // A lista padrão é aplicada apenas quando ainda não existe uma lista salva.
  if(!Array.isArray(cfg.responsaveis))cfg.responsaveis=[...DEFAULT_BKO_RESPONSAVEIS];
  // Não reinserir responsáveis removidos pelo administrador (inclusive Alexa).
  if(!cfg.catalogs||typeof cfg.catalogs!=='object')cfg.catalogs={};
  const defaults={produtos:PRODUCT_SEED,subprodutos:SUBPRODUCT_SEED,subitens:SUBITEM_SEED,sistemasVivo:SYSTEM_SEED,statusPedido:STATUS_SEED,statusEntrega:DELIVERY_SEED,tramitacao:MONTH_OPTIONS,previsao:MONTH_OPTIONS,vencimentos:[3,15,17,25]};
  for(const [k,v] of Object.entries(defaults))if(!Array.isArray(cfg.catalogs[k]))cfg.catalogs[k]=[...v];
  // Normaliza nomes antigos sem alterar pedidos já salvos.
  cfg.catalogs.subprodutos=uniq(cfg.catalogs.subprodutos.map(x=>{const n=norm(x);if(n==='alta')return 'ALTA';if(n==='link dedicado')return 'LINK DEDICADO';if(n==='migracao lina/vn'||n==='migracaolina/vn'||n==='migracao lina para vvn')return 'MIGRAÇÃO LINA PARA VVN';return x}));
  // Subitens e status podem ser removidos pelo painel sem serem recriados.
  return cfg;
}
function consultants(){return ensureBkoConfig().consultants.filter(p=>p.active!==false)}
function bkoResponsaveis(){return ensureBkoConfig().responsaveis}
function products(){return dashboardState?.products||[]}
async function boot(){if(!SB||!KEY){app.innerHTML='<div class="empty">Configuração do Supabase não encontrada.</div>';return}loadSession();if(!session){renderLogin();return}try{await loadAll();render()}catch(e){console.error(e);if(String(e.message).includes('bko_orders')){app.innerHTML=`<div class="login-shell"><div class="login-card"><img src="logo-viva.png"><h1>Falta preparar o banco</h1><p>O sistema abriu, mas as tabelas do BKO ainda não existem. Execute o arquivo <b>BKO-SETUP.sql</b> no SQL Editor do mesmo Supabase usado pelo Dashboard.</p>${session?.user?.app_metadata?.bko_virada===true?'<button class="btn primary" onclick="abrirVirada()">Virar mês</button>':''}<button class="btn" onclick="logout()">Sair</button></div></div>`}else{toast(e.message);renderLogin()}}}
function nav(label,view){return `<button class="${currentView===view?'active':''}" onclick="go('${view}')">${label}</button>`}
function shell(inner){return `<div class="shell"><aside class="sidebar"><div class="brand"><img src="logo-viva.png"></div><div class="nav">${nav('Dashboard BKO','dashboard')}${nav('Modo TV','tv')}${nav('Pedidos','pedidos')}${nav('Novo pedido','novo')}${nav('Relatórios','relatorios')}${nav('Clientes','clientes')}${nav('Cadastros','cadastros')}${nav('Regras automáticas','regras')}</div><div class="sidebar-foot">Viva Conecta Telecom<br>Supabase conectado<br>Dashboard comercial preservado</div></aside><main class="content"><div class="topbar"><div><h1>Sistema BKO</h1><p>Uma entrada de informação → operação e Dashboard sincronizados.</p></div><div class="top-actions"><span class="pill"><i class="dot"></i>Online</span>${session?.user?.app_metadata?.bko_virada===true?'<button class="btn primary" onclick="abrirVirada()">Virar mês</button>':''}<button class="btn" onclick="logout()">Sair</button></div></div>${inner}</main></div>`}
function go(v){if(currentView==='novo')saveDraftNow();if(tvTimer){clearInterval(tvTimer);tvTimer=null}currentView=v;render()}
function statusClass(s){s=norm(s);if(s==='aprovado')return'aprovado';if(s.includes('reprov')||s.includes('cancel'))return'reprovado';if(s.includes('andamento')||s.includes('analise')||s.includes('aguard'))return'andamento';return'outro'}
function render(){if(currentView==='tv')return renderTvDashboard();if(currentView==='dashboard')return renderDashboardBko();if(currentView==='novo')return renderForm();if(currentView==='relatorios')return renderReports();if(currentView==='clientes')return renderClients();if(currentView==='cadastros')return renderCadastros();if(currentView==='regras')return renderRules();renderOrders()}
function statusCounts(list){
  const c={total:list.length,analiseBko:0,credito:0,fraude:0,aguardando:0,andamento:0,aprovado:0,reprovado:0,cancelado:0,concluido:0,synced:0,aguardandoInstalacao:0};
  for(const o of list){const st=norm(o.status_pedido),ent=norm(o.status_entrega);if(st==='analise bko')c.analiseBko++;if(st==='analise de credito')c.credito++;if(st==='analise de fraude')c.fraude++;if(st==='aguardando informacao')c.aguardando++;if(st==='em andamento')c.andamento++;if(st==='aprovado')c.aprovado++;if(st.includes('reprov'))c.reprovado++;if(st.includes('cancel'))c.cancelado++;if(ent==='concluido')c.concluido++;if(isAwaitingInstallation(o))c.aguardandoInstalacao++;if(o.dashboard_synced_at)c.synced++;}
  return c;
}
function renderDashboardBko(){
  const tr=tramitationCounts(orders),c=statusCounts(orders), uniqueClients=new Set(orders.map(o=>cleanCnpj(o.cnpj)).filter(Boolean)).size;
  const sellers=sellerFinancialSummary(orders).slice(0,8);
  const recent=orders.slice(0,8);
  app.innerHTML=shell(`<div class="section-title dashboard-title"><div><h2>Dashboard BKO</h2><p>Visão operacional de todos os pedidos, inclusive os que ainda não foram aprovados.</p></div><div class="dashboard-actions"><button class="btn" onclick="go('tv')">Abrir modo TV</button><button class="btn primary" onclick="go('novo')">+ Novo pedido</button></div></div>
  <div class="grid bko-status-grid">
    <div class="card status-card"><small>Total de pedidos</small><strong>${c.total}</strong></div>
    <div class="card status-card warn"><small>Análise BKO</small><strong>${c.analiseBko}</strong></div>
    <div class="card status-card warn"><small>Análise de crédito</small><strong>${c.credito}</strong></div>
    <div class="card status-card warn"><small>Análise de fraude</small><strong>${c.fraude}</strong></div>
    <div class="card status-card info"><small>Aguardando informação</small><strong>${c.aguardando}</strong></div>
    <div class="card status-card info"><small>Em andamento</small><strong>${c.andamento}</strong></div>
    <div class="card status-card ok"><small>Aprovados</small><strong>${c.aprovado}</strong></div>
    <div class="card status-card install clickable" onclick="showAwaitingInstallation()"><small>Aguardando Instalação</small><strong>${c.aguardandoInstalacao}</strong><em>Ver pedidos</em></div>
    <div class="card status-card bad"><small>Reprovados / Cancelados</small><strong>${c.reprovado+c.cancelado}</strong></div>
  </div>
  <div class="grid mini-kpis"><div class="card mini-kpi"><small>Móvel: Alta + Portabilidade em tramitação</small><b>${tr.movel.toLocaleString('pt-BR')}</b></div><div class="card mini-kpi"><small>Banda Larga em tramitação</small><b>${tr.banda.toLocaleString('pt-BR')}</b></div><div class="card mini-kpi"><small>Móvel: Renovação em tramitação</small><b>${tr.renovacao.toLocaleString('pt-BR')}</b></div></div>
  <div class="grid mini-kpis"><div class="card mini-kpi"><small>Clientes</small><b>${uniqueClients}</b></div><div class="card mini-kpi"><small>Enviados ao Dashboard</small><b>${c.synced}</b></div><div class="card mini-kpi"><small>Concluídos</small><b>${c.concluido}</b></div></div>
  <div class="dashboard-two"><div class="card section-card"><div class="section-title"><div><h2>Pedidos recentes</h2><p>Últimas movimentações cadastradas.</p></div><button class="btn" onclick="go('pedidos')">Ver todos</button></div><div class="table-wrap"><table class="table dashboard-table"><thead><tr><th>Cliente</th><th>Consultor</th><th>Status</th></tr></thead><tbody>${recent.length?recent.map(o=>`<tr class="order-row" onclick="editOrder('${o.id}')"><td><b>${esc(o.razao_social)}</b><br><small>${esc(o.numero_pedido||'')}</small></td><td>${esc(o.consultor)}</td><td><span class="badge ${statusClass(o.status_pedido)}">${esc(o.status_pedido)}</span></td></tr>`).join(''):'<tr><td colspan="3"><div class="empty">Nenhum pedido cadastrado.</div></td></tr>'}</tbody></table></div></div>
  <div class="card section-card"><div class="section-title"><div><h2>Por consultor</h2><p>Total vendido e valor de aparelhos separados.</p></div></div><div class="table-wrap"><table class="table dashboard-table"><thead><tr><th>Consultor</th><th>Total</th><th>Aparelhos</th></tr></thead><tbody>${sellers.length?sellers.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${money(x.valor)}</td><td>${money(x.aparelhos||0)}</td></tr>`).join(''):'<tr><td colspan="3"><div class="empty">Sem dados.</div></td></tr>'}</tbody></table></div></div></div>`);
}
function pct(part,total){return total?Math.round((part/total)*100):0}
function renderStatusBar(label,value,total,cls=''){const w=pct(value,total);return `<div class="tv-status-row"><div class="tv-status-head"><span>${esc(label)}</span><b>${value}</b></div><div class="tv-track"><i class="${cls}" style="width:${w}%"></i></div></div>`}
function tvClock(){const n=new Date();return n.toLocaleString('pt-BR',{weekday:'long',day:'2-digit',month:'long',hour:'2-digit',minute:'2-digit'}).replace(/^./,x=>x.toUpperCase())}
async function refreshTv(){try{await loadOrders();if(currentView==='tv')renderTvDashboard(false)}catch(e){console.error(e)}}
function renderTvDashboard(startTimer=true){
  const c=statusCounts(orders), uniqueClients=new Set(orders.map(o=>cleanCnpj(o.cnpj)).filter(Boolean)).size;
  const sellers=groupSummary(orders,o=>o.consultor).slice(0,6);
  const attention=orders.filter(o=>{const s=norm(o.status_pedido);return s.includes('analise')||s.includes('aguardando')||s==='em andamento'}).slice(0,7);
  const approvedRate=pct(c.aprovado,c.total), pending=c.analiseBko+c.credito+c.fraude+c.aguardando+c.andamento;
  app.innerHTML=`<div class="tv-shell"><header class="tv-head"><div class="tv-brand"><img src="logo-viva.png"><div><span>CENTRAL OPERACIONAL</span><h1>Dashboard BKO</h1></div></div><div class="tv-head-right"><div><b>Atualização automática</b><span id="tvClock">${tvClock()}</span></div><div class="tv-zoom" aria-label="Tamanho do painel"><button type="button" onclick="changeTvZoom(-0.1)" title="Diminuir">−</button><button type="button" id="tvZoomLabel" onclick="resetTvZoom()" title="Voltar para 100%">100%</button><button type="button" onclick="changeTvZoom(0.1)" title="Aumentar">+</button></div><button class="tv-exit" onclick="go('dashboard')">Sair do modo TV</button></div></header>
  <section class="tv-hero"><div><span class="tv-eyebrow">VISÃO GERAL DA OPERAÇÃO</span><h2>${c.total} pedidos acompanhados</h2><p>Atualização automática a cada 30 segundos • o envio ao Dashboard comercial é definido individualmente em cada pedido/produto: SIM ou NÃO.</p></div><div class="tv-rate"><strong>${approvedRate}%</strong><span>taxa de aprovação</span></div></section>
  <section class="tv-kpis">
    <article class="tv-kpi total"><span>Total de pedidos</span><strong>${c.total}</strong><small>${uniqueClients} cliente(s)</small></article>
    <article class="tv-kpi warning"><span>Em análise / andamento</span><strong>${pending}</strong><small>${c.credito} em crédito • ${c.analiseBko} no BKO</small></article>
    <article class="tv-kpi success"><span>Aprovados</span><strong>${c.aprovado}</strong><small>${c.synced} enviados ao Dashboard</small></article>
    <article class="tv-kpi danger"><span>Reprovados / cancelados</span><strong>${c.reprovado+c.cancelado}</strong><small>${c.reprovado} reprovados • ${c.cancelado} cancelados</small></article>
  </section>
  <section class="tv-grid">
    <article class="tv-panel status-panel"><div class="tv-panel-title"><div><span>PIPELINE</span><h3>Pedidos por status</h3></div><b>${c.total}</b></div>
      ${renderStatusBar('Análise BKO',c.analiseBko,c.total,'amber')}${renderStatusBar('Análise de crédito',c.credito,c.total,'amber')}${renderStatusBar('Análise de fraude',c.fraude,c.total,'orange')}${renderStatusBar('Aguardando informação',c.aguardando,c.total,'blue')}${renderStatusBar('Em andamento',c.andamento,c.total,'blue')}${renderStatusBar('Aprovados',c.aprovado,c.total,'green')}
    </article>
    <article class="tv-panel"><div class="tv-panel-title"><div><span>DESTAQUES</span><h3>Por consultor</h3></div><b>${sellers.length}</b></div><div class="tv-ranking">${sellers.length?sellers.map((x,i)=>`<div class="tv-rank"><span class="tv-pos">${i+1}º</span><div><b>${esc(x.name)}</b><small>${x.aprovados} aprovado(s) de ${x.pedidos}</small></div><strong>${x.pedidos}</strong></div>`).join(''):'<div class="tv-empty">Sem dados ainda.</div>'}</div></article>
    <article class="tv-panel attention-panel"><div class="tv-panel-title"><div><span>ATENÇÃO</span><h3>Pedidos em acompanhamento</h3></div><b>${attention.length}</b></div><div class="tv-attention-list">${attention.length?attention.map(o=>`<div class="tv-attention"><div><b>${esc(o.razao_social)}</b><small>${esc(o.consultor)} • ${esc(o.numero_pedido||'Sem nº pedido')}</small></div><span class="tv-status-pill ${statusClass(o.status_pedido)}">${esc(o.status_pedido)}</span></div>`).join(''):'<div class="tv-empty">Nenhum pedido pendente no momento.</div>'}</div></article>
  </section><footer class="tv-footer"><span>Viva Conecta • Sistema BKO</span><span>Operação acompanhada em tempo real</span></footer></div>`;
  applyTvZoom();
  if(startTimer&&!tvTimer)tvTimer=setInterval(refreshTv,30000);
}

function showAwaitingInstallation(){pendingDeliveryFilter='AGUARDANDO INSTALAÇÃO';currentView='pedidos';renderOrders()}
function orderFilteredList(){const q=norm(document.getElementById('q')?.value),st=norm(document.getElementById('statusFilter')?.value),ent=norm(document.getElementById('deliveryFilter')?.value);return orders.filter(o=>(!st||norm(o.status_pedido)===st)&&(!ent||(ent==='aguardando instalacao'?isAwaitingInstallation(o):norm(o.status_entrega)===ent))&&(!q||[o.cnpj,o.razao_social,o.consultor,o.numero_pedido,o.simulacao,o.modalidade,o.equipe,o.status_entrega].some(v=>norm(v).includes(q))))}
function orderFilterSummaryHtml(list){const c=statusCounts(list);return `<div class="filter-summary"><span><b>${c.total}</b> pedido(s)</span><span>Aprovados <b>${c.aprovado}</b></span><span>Aguardando instalação <b>${c.aguardandoInstalacao}</b></span><span>Análise BKO <b>${c.analiseBko}</b></span><span>Crédito <b>${c.credito}</b></span><span>Fraude <b>${c.fraude}</b></span><span>Em andamento <b>${c.andamento}</b></span><span>Reprovados <b>${c.reprovado}</b></span><span>Cancelados <b>${c.cancelado}</b></span></div>`}
function renderOrders(){const tr=tramitationCounts(orders);const c=statusCounts(orders);const pending=orders.length-c.aprovado-c.reprovado-c.cancelado;const deliveryPreset=pendingDeliveryFilter;pendingDeliveryFilter='';app.innerHTML=shell(`<div class="grid kpis"><div class="card kpi"><small>Total de pedidos</small><strong>${orders.length}</strong></div><div class="card kpi"><small>Em andamento</small><strong>${pending}</strong></div><div class="card kpi"><small>Aguardando instalação</small><strong>${c.aguardandoInstalacao}</strong></div><div class="card kpi"><small>Enviados ao Dashboard</small><strong>${c.synced}</strong></div></div><div class="grid mini-kpis"><div class="card mini-kpi"><small>Móvel Alta + Portabilidade em tramitação</small><b>${tr.movel.toLocaleString('pt-BR')}</b></div><div class="card mini-kpi"><small>Banda Larga em tramitação</small><b>${tr.banda.toLocaleString('pt-BR')}</b></div><div class="card mini-kpi"><small>Móvel Renovação em tramitação</small><b>${tr.renovacao.toLocaleString('pt-BR')}</b></div></div><div class="notice"><b>Regra ativa:</b> o envio ao Dashboard é definido individualmente em cada <b>Pedido/Produto</b> em <b>Adicionar ao Dashboard? SIM / NÃO</b>. O status do pedido e o status de entrega não controlam mais esse envio. Em <b>Migração</b>, continua subindo somente o valor do <b>Delta</b>.</div><div class="card toolbar"><div class="toolbar-left"><input class="search" id="q" placeholder="Buscar CNPJ, cliente, consultor ou nº pedido" oninput="filterOrders()"><select id="statusFilter" class="btn" onchange="filterOrders()"><option value="">Todos os status</option>${statusOptions().map(s=>`<option>${s}</option>`).join('')}</select><select id="deliveryFilter" class="btn" onchange="filterOrders()"><option value="">Todos os andamentos</option><option value="AGUARDANDO INSTALAÇÃO" ${deliveryPreset?'selected':''}>Aguardando Instalação</option>${deliveryOptions().filter(x=>x&&norm(x)!=='aguardando instalacao'&&norm(x)!=='ag. instalacao').map(x=>`<option>${x}</option>`).join('')}</select></div><div class="toolbar-right"><button class="btn primary" onclick="go('novo')">+ Novo pedido</button></div></div><div id="orderFilterSummary">${orderFilterSummaryHtml(deliveryPreset?orders.filter(isAwaitingInstallation):orders)}</div><div class="card table-card"><div class="table-wrap"><table class="table"><thead><tr><th>Data</th><th>Cliente</th><th>CNPJ</th><th>Consultor</th><th>Produto</th><th>Valor</th><th>Status</th><th>Instalação/Entrega</th><th>Data de Agendamento</th><th>Dashboard</th><th>Ações</th></tr></thead><tbody id="ordersBody">${ordersRows(deliveryPreset?orders.filter(isAwaitingInstallation):orders)}</tbody></table></div></div>`)}
function ordersRows(list){if(!list.length)return'<tr><td colspan="11"><div class="empty">Nenhum pedido cadastrado ainda.</div></td></tr>';return list.map(o=>`<tr class="order-row" role="button" tabindex="0" onclick="editOrder('${o.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();editOrder('${o.id}')}\"><td>${o.data_venda?new Date(o.data_venda+'T12:00:00').toLocaleDateString('pt-BR'):'-'}</td><td><b>${esc(o.razao_social)}</b><br><small>${esc([o.numero_pedido, o.simulacao?'Simulação: '+o.simulacao:''].filter(Boolean).join(' • '))}</small></td><td>${esc(o.cnpj)}</td><td>${esc(o.consultor)}<br><small>${esc(o.equipe||'')}</small></td><td>${esc(o.produto_planilha||o.modalidade||'')}<br><small>${commercialItemsFromOrder(o).length>1?commercialItemsFromOrder(o).length+' produtos':esc(o.dashboard_product||o.produto||'')}</small></td><td>${money(o.valor_contrato)}</td><td><span class="badge ${statusClass(o.status_pedido)}">${esc(o.status_pedido)}</span></td><td>${isAwaitingInstallation(o)?'<span class="badge andamento">Aguardando Instalação</span>':esc(o.status_entrega||'-')}</td><td>${esc(dateBR(orderSchedulingDate(o)))}</td><td>${o.dashboard_synced_at?'<span class="sync">Enviado ✓</span>':'-'}</td><td><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" onclick="event.stopPropagation();editOrder(\'${o.id}\')">Editar</button><button class="btn danger" onclick="event.stopPropagation();deleteOrder(\'${o.id}\')">Excluir</button></div></td></tr>`).join('')}
function filterOrders(){const x=orderFilteredList();ordersBody.innerHTML=ordersRows(x);const box=document.getElementById('orderFilterSummary');if(box)box.innerHTML=orderFilterSummaryHtml(x)}
function formOptions(arr,val=''){const values=[...arr];if(val&&!values.some(x=>norm(x)===norm(val)))values.push(val);return values.map(x=>`<option value="${esc(x)}" ${norm(x)===norm(val)?'selected':''}>${esc(x)}</option>`).join('')}
function consultantOptions(val=''){return consultants().map(p=>`<option value="${esc(p.name)}" ${p.name===val?'selected':''}>${esc(p.name)} • ${esc(p.team||'Sem equipe')}</option>`).join('')}
function productOptions(val=''){return products().map(p=>`<option value="${esc(p.name)}" ${p.name===val?'selected':''}>${esc(p.name)}</option>`).join('')}

function monthName(dateStr){
  if(!dateStr)return '';
  const m=Number(String(dateStr).slice(5,7));
  return ['','JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'][m]||'';
}

function rootStageFallback(o={},stage='cliente'){
  if(stage==='cliente')return {cnpj:o.cnpj||'',razao_social:o.razao_social||'',endereco_instalacao:o.endereco_instalacao||'',cidade:o.cidade||'',representante:o.representante||'',contato:o.contato||'',email:o.email||'',dados_cnpj:o.dados_cnpj||null};
  if(stage==='pedido')return {simulacao:o.simulacao||'',sistema_vivo:o.sistema_vivo||'',status_pedido:o.status_pedido||'ANÁLISE BKO',cotacao:o.cotacao||'',numero_pedido:o.numero_pedido||''};
  if(stage==='entrega')return {data_agendamento:o.data_agendamento||'',status_entrega:o.status_entrega||'',data_entrega:o.data_entrega||'',observacoes:o.observacoes||''};
  if(stage==='finalizacao')return {previsao_comissao:o.previsao_comissao||'',data_conclusao:o.data_conclusao||'',obs_extras:o.obs_extras||''};
  return {};
}
function stageData(item={},o={},stage='',idx=0){const k={cliente:'dados_cliente',pedido:'dados_pedido',entrega:'dados_entrega',finalizacao:'dados_finalizacao'}[stage];return item?.[k]||rootStageFallback(o,stage)}
function addButtonHtml(stage){const cfg={cliente:['+ Adicionar Dados do Cliente',"addStageItem('cliente')"],comercial:['+ Adicionar Produto','addCommercialItem()'],pedido:['+ Adicionar Dados do Pedido',"addStageItem('pedido')"],entrega:['+ Adicionar Entrega',"addStageItem('entrega')"],finalizacao:['+ Adicionar Finalização',"addStageItem('finalizacao')"]}[stage]||['+ Adicionar',''];return `<button type="button" class="btn primary" onclick="${cfg[1]}">${cfg[0]}</button>`}
function clientStageHtml(item={},idx=0,o={}){const d=stageData(item,o,'cliente',idx);return `<div class="stage-item" data-stage="cliente" data-item-index="${idx}" data-cnpj-json='${esc(JSON.stringify(d.dados_cnpj||null))}'><div class="stage-item-head"><b>Pedido ${idx+1}</b><span>Dados do cliente</span></div><div class="form-grid"><div class="field"><label>CNPJ *</label><input data-field="cnpj" value="${esc(d.cnpj||'')}" maxlength="18" oninput="formatCnpjInput(this)" onblur="lookupCnpjForItem(${idx})" required><small data-role="cnpjHint">Digite o CNPJ para buscar os dados automaticamente.</small></div><div class="field span2"><label>Razão Social *</label><input data-field="razao_social" value="${esc(d.razao_social||'')}" required></div><div class="field span2"><label>Endereço / Instalação</label><input data-field="endereco_instalacao" value="${esc(d.endereco_instalacao||'')}"></div><div class="field"><label>Cidade</label><input data-field="cidade" value="${esc(d.cidade||'')}"></div><div class="field"><label>Responsável *</label><input data-field="representante" value="${esc(d.representante||'')}" required></div><div class="field"><label>Telefone *</label><input data-field="contato" value="${esc(d.contato||'')}" required></div><div class="field span2"><label>E-mail *</label><input data-field="email" type="email" value="${esc(d.email||'')}" required></div></div></div>`}
function commercialItemHtml(item={},idx=0,canRemove=false){const prodOpts=dynamicProductOptions(),subOpts=dynamicSubProductOptions(),subItemOpts=dynamicSubItemOptions(),dues=dueDateOptions();const dash=item.subir_dashboard===true;return `<div class="commercial-item" data-item-index="${idx}"><div class="commercial-item-head"><div><b>Informações Comerciais – Pedido ${idx+1}</b><small>Produto ${idx+1}</small></div><div class="commercial-item-actions"><button type="button" class="btn" onclick="duplicateOrderSet(${idx})">Duplicar</button>${canRemove?`<button type="button" class="btn danger" onclick="removeOrderSet(${idx})">Remover pedido</button>`:''}</div></div><div class="form-grid"><div class="field"><label>Débito automático?</label><select data-field="debito_automatico"><option value="">Selecione</option>${formOptions(['SIM','NÃO'],item.debito_automatico)}</select></div><div class="field"><label>Quality?</label><select data-field="quality"><option value="">Selecione</option>${formOptions(['SIM','NÃO'],item.quality)}</select></div><div class="field"><label>Vencimento *</label><select data-field="vencimento" required><option value="">Selecionar vencimento</option>${dues.map(v=>`<option value="${v}" ${Number(item.vencimento)===v?'selected':''}>Dia ${String(v).padStart(2,'0')}</option>`).join('')}</select></div><div class="field"><label>Tipo de cliente</label><select data-field="tipo_cliente"><option value="">Selecione</option>${formOptions(['CARTEIRA','COCKPIT'],item.tipo_cliente)}</select></div><div class="field span2"><label>Produto *</label>${renderMultiSelect(`produto_${idx}`,prodOpts,item.produto,'Selecionar produto')}</div><div class="field"><label>Sub Produto</label>${renderMultiSelect(`subproduto_${idx}`,subOpts,item.sub_produto,'Selecionar sub produto')}</div><div class="field"><label>Sub Item</label>${renderMultiSelect(`subitem_${idx}`,subItemOpts,item.sub_item,'Selecionar sub item')}</div><div class="field"><label>Delta</label><input data-field="delta" inputmode="decimal" value="${esc(itemIsMigration(item)?item.delta||'':'')}" ${itemIsMigration(item)?'required':'disabled'} placeholder="Exclusivo para Migração"></div><div class="field"><label>Outro</label><input data-field="outro" value="${esc(item.outro||'')}"></div><div class="field"><label>Quantidade *</label><input data-field="quantidade" type="number" step="0.01" min="0" value="${esc(item.quantidade??1)}" oninput="calcItemTotal(this)"></div><div class="field"><label>Valor unitário</label><input data-field="valor_unitario" type="number" step="0.01" min="0" value="${esc(item.valor_unitario??'')}" oninput="calcItemTotal(this)"></div><div class="field"><label>Valor do contrato / Receita *</label><input data-field="valor_contrato" type="number" step="0.01" min="0" value="${esc(item.valor_contrato??'')}" required></div><div class="field"><label>Produto 1 no Dashboard</label><select data-field="dashboard_product"><option value="">Selecione</option>${productOptions(item.dashboard_product)}</select></div><div class="field"><label>Produto 2 no Dashboard <small>(opcional)</small></label><select data-field="dashboard_product_2"><option value="">Nenhum</option>${productOptions(item.dashboard_product_2)}</select><small>Delta permitido somente na modalidade Migração.</small></div><div class="field span2"><label>Pedido ${idx+1} • Adicionar ao Dashboard?</label><input type="hidden" data-field="subir_dashboard" value="${dash?'SIM':'NÃO'}"><div class="dashboard-choice item-dashboard-choice"><button type="button" data-dash="sim" class="${dash?'active':''}" onclick="setItemDashboardChoice(${idx},'SIM')">SIM</button><button type="button" data-dash="nao" class="${dash?'':'active'}" onclick="setItemDashboardChoice(${idx},'NÃO')">NÃO</button></div><small>Somente este pedido/produto será enviado quando estiver marcado como SIM.</small></div></div></div>`}

function orderStageHtml(item={},idx=0,o={}){const d=stageData(item,o,'pedido',idx);return `<div class="stage-item paired-order-data" data-stage="pedido" data-item-index="${idx}"><div class="stage-item-head"><b>Dados do Pedido ${idx+1}</b><span>Preencha os campos obrigatórios antes de finalizar</span></div><div class="form-grid"><div class="field"><label>Simulação *</label><input data-field="simulacao" value="${esc(d.simulacao||'')}" required></div><div class="field"><label>Sistema Vivo *</label><select data-field="sistema_vivo" required><option value="">Selecione</option>${formOptions(systemOptions(),d.sistema_vivo)}</select></div><div class="field"><label>Status do pedido *</label><select data-field="status_pedido" required><option value="">Selecione</option>${formOptions(statusOptions(),d.status_pedido||'')}</select></div><div class="field"><label>Cotação</label><input data-field="cotacao" value="${esc(d.cotacao||'')}"></div><div class="field"><label>Nº do pedido</label><input data-field="numero_pedido" value="${esc(d.numero_pedido||'')}"></div></div></div>`}

function deliveryStageHtml(item={},idx=0,o={}){const d=stageData(item,o,'entrega',idx);return `<div class="stage-item" data-stage="entrega" data-item-index="${idx}"><div class="stage-item-head"><b>Pedido ${idx+1}</b><span>Entrega / andamento</span></div><div class="form-grid"><div class="field span2"><label>Data de agendamento</label><input data-field="data_agendamento" value="${esc(d.data_agendamento||'')}" placeholder="Ex.: 24/09/2026 10:30 - 12:30"></div><div class="field"><label>Status de entrega</label><select data-field="status_entrega">${formOptions(deliveryOptions(),d.status_entrega||'')}</select></div><div class="field"><label>Data de entrega</label><input data-field="data_entrega" type="date" value="${esc(d.data_entrega||'')}"></div><div class="field span4"><label>Observações</label><textarea data-field="observacoes">${esc(d.observacoes||'')}</textarea></div></div></div>`}
function finalStageHtml(item={},idx=0,o={}){const d=stageData(item,o,'finalizacao',idx);return `<div class="stage-item" data-stage="finalizacao" data-item-index="${idx}"><div class="stage-item-head"><b>Pedido ${idx+1}</b><span>Finalização</span></div><div class="form-grid"><div class="field"><label>Previsão de comissão</label><select data-field="previsao_comissao"><option value="">Selecione</option>${formOptions(forecastOptions(),d.previsao_comissao||'')}</select></div><div class="field"><label>Data de conclusão</label><input data-field="data_conclusao" type="date" value="${esc(d.data_conclusao||'')}"></div><div class="field span4"><label>Observações extras</label><textarea data-field="obs_extras">${esc(d.obs_extras||'')}</textarea></div></div></div>`}

function orderPairHtml(item={},idx=0,canRemove=false,o={}){return `<div class="order-pair" data-pair-index="${idx}">${commercialItemHtml(item,idx,canRemove)}${orderStageHtml(item,idx,o)}${deliveryStageHtml(item,idx,idx===0?o:{})}${finalStageHtml(item,idx,idx===0?o:{})}</div>`}
function addCommercialItem(){const idx=commercialItemSeq++;document.getElementById('commercialItems')?.insertAdjacentHTML('beforeend',orderPairHtml({},idx,true,{}));refreshOrderSetLabels();scheduleDraftSave();toast(`Pedido ${document.querySelectorAll('.commercial-item').length} adicionado ✓`)}
function duplicateOrderSet(idx){let items;try{items=collectCommercialItems(false)}catch{return toast('Não foi possível duplicar este pedido')}const sourceEl=document.querySelector(`.commercial-item[data-item-index="${idx}"]`);if(!sourceEl)return;const pos=[...document.querySelectorAll('.commercial-item')].indexOf(sourceEl);const source=items[pos];if(!source)return;const copy=JSON.parse(JSON.stringify(source));copy.subir_dashboard=false;const newIdx=commercialItemSeq++;document.getElementById('commercialItems')?.insertAdjacentHTML('beforeend',orderPairHtml(copy,newIdx,true,{}));refreshOrderSetLabels();scheduleDraftSave();toast(`Pedido ${pos+1} duplicado ✓`)}
function nextMissingStageIndex(stage){const products=[...document.querySelectorAll('.commercial-item')].map(el=>Number(el.dataset.itemIndex));return products.find(idx=>!stageBox(idx,stage))}
function addStageItem(stage){const idx=nextMissingStageIndex(stage);if(idx===undefined)return toast('Todos os produtos já possuem esta etapa. Para criar outra, adicione mais um produto primeiro.');const target={cliente:'clientItems',pedido:'orderDataItems',entrega:'deliveryItems',finalizacao:'finalItems'}[stage];const html={cliente:()=>clientStageHtml({},idx,{}),pedido:()=>orderStageHtml({},idx,{}),entrega:()=>deliveryStageHtml({},idx,{}),finalizacao:()=>finalStageHtml({},idx,{})}[stage];if(!target||!html)return;document.getElementById(target)?.insertAdjacentHTML('beforeend',html());refreshOrderSetLabels();scheduleDraftSave();const label={cliente:'Dados do Cliente',pedido:'Dados do Pedido',entrega:'Entrega',finalizacao:'Finalização'}[stage];toast(`${label} do Pedido ${[...document.querySelectorAll('.commercial-item')].findIndex(el=>Number(el.dataset.itemIndex)===idx)+1} adicionado ✓`)}
function addOrderSet(){addCommercialItem()}
function removeOrderSet(idx){const all=[...document.querySelectorAll('.commercial-item')];if(all.length<=1)return toast('O cadastro precisa ter pelo menos um pedido');['cliente','entrega','finalizacao'].forEach(stage=>document.querySelector(`.stage-item[data-stage="${stage}"][data-item-index="${idx}"]`)?.remove());const pair=document.querySelector(`.order-pair[data-pair-index="${idx}"]`);if(pair)pair.remove();else{document.querySelector(`.stage-item[data-stage="pedido"][data-item-index="${idx}"]`)?.remove();document.querySelector(`.commercial-item[data-item-index="${idx}"]`)?.remove()}refreshOrderSetLabels();scheduleDraftSave()}
function removeCommercialItem(idx){removeOrderSet(idx)}
function refreshOrderSetLabels(){refreshDeltaFields();const products=[...document.querySelectorAll('.commercial-item')];products.forEach((el,pos)=>{const idx=el.dataset.itemIndex;const b=el.querySelector('.commercial-item-head b');if(b)b.textContent=`Informações Comerciais – Pedido ${pos+1}`;const sm=el.querySelector('.commercial-item-head small');if(sm)sm.textContent=`Produto ${pos+1}`;const lab=[...el.querySelectorAll('label')].find(x=>x.textContent.includes('Adicionar ao Dashboard'));if(lab)lab.textContent=`Pedido ${pos+1} • Adicionar ao Dashboard?`;const rm=el.querySelector('.commercial-item-head .danger');if(rm)rm.style.display=products.length>1?'inline-flex':'none';['cliente','pedido','entrega','finalizacao'].forEach(stage=>{const st=document.querySelector(`.stage-item[data-stage="${stage}"][data-item-index="${idx}"]`);if(st){const sb=st.querySelector('.stage-item-head b');if(sb)sb.textContent=stage==='pedido'?`Dados do Pedido ${pos+1}`:`Pedido ${pos+1}`}})})}
function refreshCommercialRemoveButtons(){refreshOrderSetLabels()}
function setItemDashboardChoice(idx,value){const box=document.querySelector(`.commercial-item[data-item-index="${idx}"]`);if(!box)return;const hidden=box.querySelector('[data-field="subir_dashboard"]');if(hidden)hidden.value=value;box.querySelector('[data-dash="sim"]')?.classList.toggle('active',value==='SIM');box.querySelector('[data-dash="nao"]')?.classList.toggle('active',value!=='SIM');scheduleDraftSave()}
function calcItemTotal(el){const box=el.closest('.commercial-item');if(!box)return;const q=parseNum(box.querySelector('[data-field="quantidade"]')?.value),u=parseNum(box.querySelector('[data-field="valor_unitario"]')?.value),total=box.querySelector('[data-field="valor_contrato"]');if(q&&u&&total)total.value=(q*u).toFixed(2);scheduleDraftSave()}
function stageBox(idx,stage){return document.querySelector(`.stage-item[data-stage="${stage}"][data-item-index="${idx}"]`)}
function collectStageData(idx,stage){const el=stageBox(idx,stage);if(!el)return null;const f=n=>el.querySelector(`[data-field="${n}"]`)?.value??'';if(stage==='cliente'){let dados_cnpj=null;try{dados_cnpj=JSON.parse(el.dataset.cnpjJson||'null')}catch{}return{cnpj:cleanCnpj(f('cnpj')),razao_social:f('razao_social').trim(),endereco_instalacao:f('endereco_instalacao').trim(),cidade:f('cidade').trim(),representante:f('representante').trim(),contato:f('contato').trim(),email:f('email').trim(),dados_cnpj}}if(stage==='pedido')return{simulacao:f('simulacao').trim(),sistema_vivo:f('sistema_vivo'),status_pedido:f('status_pedido'),cotacao:f('cotacao').trim(),numero_pedido:f('numero_pedido').trim()};if(stage==='entrega')return{data_agendamento:f('data_agendamento').trim(),status_entrega:f('status_entrega'),data_entrega:f('data_entrega'),observacoes:f('observacoes').trim()};if(stage==='finalizacao')return{previsao_comissao:f('previsao_comissao').trim(),data_conclusao:f('data_conclusao'),obs_extras:f('obs_extras').trim()};return{}}
async function lookupCnpjForItem(idx){const box=stageBox(idx,'cliente');if(!box)return;const f=n=>box.querySelector(`[data-field="${n}"]`);const c=cleanCnpj(f('cnpj')?.value);const hint=box.querySelector('[data-role="cnpjHint"]');if(c.length!==14){if(hint)hint.textContent='CNPJ deve ter 14 dígitos.';return}if(hint)hint.textContent='Consultando CNPJ...';const local=clients.find(x=>cleanCnpj(x.cnpj)===c);try{const result=await fetchCnpjData(c);const b=result.data||{};const arr=v=>Array.isArray(v)?v:(v&&typeof v==='object'?Object.values(v):[]);const qsa=[b.qsa,b.socios,b.quadro_societario,b.administradores].flatMap(arr).filter(Boolean);const rep=qsa[0]||{};const d={razao_social:firstText(b.razao_social,b.nome_empresarial,b.nome),endereco:joinAddress([firstText(b.logradouro,b.street,b.endereco),firstText(b.numero),firstText(b.complemento)]),cidade:firstText(b.municipio,b.cidade,b.city,b.localidade),representante:firstText(b.representante_normalizado,b.nome_representante_legal,b.representante,b.responsavel,rep.nome_socio,rep.nome,rep.name),telefone:formatPhone(firstText(b.ddd_telefone_1,b.ddd_telefone_2,b.telefone,b.phone)),email:firstText(b.email,b.correio_eletronico),fonte_consulta:result.source||''};if(!d.razao_social&&local?.razao_social)d.razao_social=local.razao_social;if(local?.dados_cnpj)d={...local.dados_cnpj,...d};box.dataset.cnpjJson=JSON.stringify(d);if(d.razao_social)f('razao_social').value=d.razao_social;if(d.endereco)f('endereco_instalacao').value=d.endereco;if(d.cidade)f('cidade').value=d.cidade;if(d.representante)f('representante').value=d.representante;if(d.telefone)f('contato').value=d.telefone;if(d.email)f('email').value=d.email;if(hint)hint.textContent=`Dados do CNPJ preenchidos automaticamente ✓${d.fonte_consulta?' ('+d.fonte_consulta+')':''}`;scheduleDraftSave()}catch(e){if(local){if(local.razao_social)f('razao_social').value=local.razao_social;if(local.dados_cnpj)box.dataset.cnpjJson=JSON.stringify(local.dados_cnpj);if(hint)hint.textContent='Cliente encontrado na base ✓'}else if(hint)hint.textContent='Não foi possível consultar agora. Você pode preencher manualmente.'}}
function collectCommercialItems(validate=true){const items=[...document.querySelectorAll('.commercial-item')].map(el=>{const idx=el.dataset.itemIndex;const f=n=>el.querySelector(`[data-field="${n}"]`)?.value??'';return {debito_automatico:f('debito_automatico')||null,quality:f('quality')||null,vencimento:f('vencimento')?Number(f('vencimento')):null,tipo_cliente:f('tipo_cliente')||null,produto:multiSelectValues(`produto_${idx}`),sub_produto:multiSelectValues(`subproduto_${idx}`),sub_item:multiSelectValues(`subitem_${idx}`),delta:f('delta').trim()||null,outro:f('outro').trim()||null,quantidade:parseNum(f('quantidade')),valor_unitario:f('valor_unitario')===''?null:parseNum(f('valor_unitario')),valor_contrato:parseNum(f('valor_contrato')),dashboard_product:f('dashboard_product'),dashboard_product_2:f('dashboard_product_2'),subir_dashboard:f('subir_dashboard')==='SIM',dados_cliente:collectStageData(idx,'cliente')||undefined,dados_pedido:collectStageData(idx,'pedido')||undefined,dados_entrega:collectStageData(idx,'entrega')||undefined,dados_finalizacao:collectStageData(idx,'finalizacao')||undefined}});for(const it of items){if(!itemIsMigration(it))it.delta=null;}if(validate){const baseClient=items.find(x=>x.dados_cliente)?.dados_cliente||{};const dues=dueDateOptions();for(let i=0;i<items.length;i++){const it=items[i],effectiveClient=it.dados_cliente||baseClient,pd=it.dados_pedido||{};if(effectiveClient.cnpj?.length!==14)throw new Error(`Confira o CNPJ do Pedido ${i+1}`);if(!effectiveClient.razao_social)throw new Error(`Informe a Razão Social do Pedido ${i+1}`);if(!effectiveClient.representante)throw new Error(`Informe o Responsável do Pedido ${i+1}`);if(!effectiveClient.email)throw new Error(`Informe o E-mail do Pedido ${i+1}`);if(!effectiveClient.contato)throw new Error(`Informe o Telefone do Pedido ${i+1}`);if(!it.produto.length)throw new Error(`Selecione o Produto ${i+1}`);if(it.subir_dashboard&&!it.dashboard_product)throw new Error(`Selecione o Produto 1 no Dashboard do Pedido ${i+1}`);if(it.dashboard_product_2&&norm(it.dashboard_product_2)===norm(it.dashboard_product))throw new Error(`No Pedido ${i+1}, escolha produtos diferentes no Dashboard`);if(itemIsMigration(it)&&!String(it.delta??'').trim())throw new Error(`Informe o Delta do Produto ${i+1} (Migração)`);if(!dues.includes(Number(it.vencimento)))throw new Error(`Selecione o vencimento do Produto ${i+1}`);if(!pd.simulacao)throw new Error(`Informe a Simulação do Pedido ${i+1}`);if(!pd.sistema_vivo)throw new Error(`Selecione o Sistema Vivo do Pedido ${i+1}`);if(!pd.status_pedido)throw new Error(`Selecione o Status do Pedido ${i+1}`)}}return items}

function collectFormState(withItems=true){const val=id=>document.getElementById(id)?.value??'';const items=withItems?collectCommercialItems(false):[];const first=items[0]||{};const c=first.dados_cliente||{},pd=first.dados_pedido||{},en=first.dados_entrega||{},fn=first.dados_finalizacao||{};return {data_venda:val('dataVenda'),mes:val('mes'),tramitacao:val('tramitacao'),cnpj:c.cnpj||'',razao_social:c.razao_social||'',endereco_instalacao:c.endereco_instalacao||'',cidade:c.cidade||'',representante:c.representante||'',contato:c.contato||'',email:c.email||'',consultor:val('consultor'),equipe:val('equipe'),bko_responsavel:val('bkoResponsavel'),subir_dashboard:items.some(x=>x.subir_dashboard===true),simulacao:pd.simulacao||'',sistema_vivo:pd.sistema_vivo||'',status_pedido:pd.status_pedido||'ANÁLISE BKO',cotacao:pd.cotacao||'',numero_pedido:pd.numero_pedido||'',data_agendamento:en.data_agendamento||'',status_entrega:en.status_entrega||'',data_entrega:en.data_entrega||'',observacoes:en.observacoes||'',previsao_comissao:fn.previsao_comissao||'',data_conclusao:fn.data_conclusao||'',obs_extras:fn.obs_extras||'',dados_cnpj:c.dados_cnpj||null,itens_comerciais:items}}
function renderForm(order=null,ignoreDraft=false){
  let draft=null;if(!order&&!ignoreDraft)draft=getDraft()?.data||null;
  const o=order||draft||{data_venda:new Date().toISOString().slice(0,10)};currentView='novo';currentCnpjData=o.dados_cnpj||null;
  const mesVal=o.mes||monthName(o.data_venda);let items=order?commercialItemsFromOrder(order):(Array.isArray(o.itens_comerciais)&&o.itens_comerciais.length?o.itens_comerciais:[{}]);items=items.map((it,i)=>({...it,subir_dashboard:typeof it.subir_dashboard==='boolean'?it.subir_dashboard:(o.subir_dashboard===true||!!o.dashboard_synced_at),...(i===0?{dados_cliente:it.dados_cliente||rootStageFallback(o,'cliente'),dados_pedido:it.dados_pedido||rootStageFallback(o,'pedido'),dados_entrega:it.dados_entrega||rootStageFallback(o,'entrega'),dados_finalizacao:it.dados_finalizacao||rootStageFallback(o,'finalizacao')}:{dados_pedido:it.dados_pedido||{}})}));commercialItemSeq=Math.max(items.length,...items.map((_,i)=>i+1));
  const sectionHead=(n,title,subtitle='',stage='')=>`<div class="commercial-section-head"><div><h3>${n}. ${title}</h3>${subtitle?`<p>${subtitle}</p>`:''}</div>${stage?addButtonHtml(stage):''}</div>`;
  app.innerHTML=shell(`<div class="card section-card"><div class="section-title"><div><h2>${order?'Editar pedido':draft?'Continuar pedido':'Novo pedido'}</h2><p>As listas do formulário podem ser administradas em <b>Cadastros</b>. Cada produto fica junto com seus próprios Dados do Pedido.</p><small id="draftStatus" class="draft-status">${draft?'Rascunho restaurado ✓':'Rascunho automático ativo'}</small></div><div>${order?`<span class="badge ${statusClass(o.status_pedido)}">${esc(o.status_pedido)}</span>`:'<button type="button" class="btn" onclick="discardDraft()">Descartar rascunho</button>'}</div></div><form id="orderForm" onsubmit="saveOrder(event,'${o.id||''}')" oninput="scheduleDraftSave()" onchange="scheduleDraftSave()"><div class="form-block"><h3>1. Dados da venda</h3><div class="form-grid"><div class="field"><label>Data da venda *</label><input id="dataVenda" type="date" value="${esc(o.data_venda||'')}" onchange="updateMonth()" required></div><div class="field"><label>Mês</label><input id="mes" class="readonly" value="${esc(mesVal)}" readonly></div><div class="field"><label>Tramitação *</label><select id="tramitacao" required><option value="">Selecione</option>${formOptions(tramitationOptions(),o.tramitacao||'')}</select></div><div class="field"><label>Consultor da filial *</label><select id="consultor" onchange="fillTeam()" required><option value="">Selecione</option>${consultantOptions(o.consultor)}</select></div><div class="field"><label>Equipe automática</label><input id="equipe" class="readonly" value="${esc(o.equipe||'')}" readonly></div><div class="field"><label>BKO responsável *</label><select id="bkoResponsavel" required><option value="">Selecione</option>${formOptions(bkoResponsaveis(),o.bko_responsavel||'')}</select></div></div></div><div class="form-block">${sectionHead(2,'Dados do cliente','Responsável, e-mail e telefone são obrigatórios.','cliente')}<div id="clientItems" class="stage-items">${items.map((it,i)=>i===0||it.dados_cliente?clientStageHtml(it,i,o):'').join('')}</div></div><div class="form-block">${sectionHead(3,'Informações comerciais + Dados do pedido + Entrega / andamento + Finalização','Cada novo produto cria um novo pedido completo. Use Duplicar para copiar um pedido e alterar somente o necessário.','comercial')}<div id="commercialItems" class="order-pairs">${items.map((it,i)=>orderPairHtml(it,i,items.length>1,o)).join('')}</div></div><div class="summary"><div class="summary-grid"><div>Pedidos neste cadastro<b id="sCliente">${items.length}</b></div><div>Consultor / Equipe<b id="sConsultor">${esc((o.consultor||'-')+(o.equipe?' • '+o.equipe:''))}</b></div><div>Dashboard<b id="sStatus">Definido em cada pedido</b></div><div>Fluxo<b id="sDashboard">Informações + Dados do Pedido juntos</b></div></div></div><div class="actions">${order?`<button type="button" class="btn danger" onclick="deleteOrder('${o.id}')">Excluir pedido</button>`:''}<button type="button" class="btn" onclick="go('pedidos')">Sair</button><button type="submit" class="btn primary">${order?'Salvar alterações':'Cadastrar pedido'}</button></div></form></div>`);
  setTimeout(()=>{fillTeam(false);updateMonth(false);refreshOrderSetLabels()},0)
}

function updateMonth(){const el=document.getElementById('mes');if(el)el.value=monthName(document.getElementById('dataVenda')?.value)}
function applyRuleFromProduct(){return}

function bindSummary(){return}
function fillTeam(update=true){const p=consultants().find(x=>x.name===consultor.value);equipe.value=p?.team||'';if(update&&window.sConsultor)sConsultor.textContent=(consultor.value||'-')+(equipe.value?' • '+equipe.value:'')}
function applyRule(){return}
function calcTotal(){return}
function cleanCnpj(v){return String(v||'').replace(/\D/g,'')}
function firstText(...values){for(const v of values){const t=String(v??'').trim();if(t)return t}return''}
function formatPhone(v){const n=String(v||'').replace(/\D/g,'');if(n.length===11)return`(${n.slice(0,2)}) ${n.slice(2,7)}-${n.slice(7)}`;if(n.length===10)return`(${n.slice(0,2)}) ${n.slice(2,6)}-${n.slice(6)}`;return String(v||'').trim()}
function joinAddress(parts){return parts.map(v=>String(v??'').trim()).filter(Boolean).join(', ').replace(/,\s*,/g,', ')}
async function fetchJsonWithTimeout(url,timeout=9000){const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),timeout);try{const r=await fetch(url,{signal:ctrl.signal,headers:{Accept:'application/json'}});if(!r.ok)throw new Error(`HTTP ${r.status}`);return await r.json()}finally{clearTimeout(timer)}}
async function lookupCepAddress(cep){const clean=String(cep||'').replace(/\D/g,'');if(clean.length!==8)return null;const urls=[`https://brasilapi.com.br/api/cep/v2/${clean}`,`https://brasilapi.com.br/api/cep/v1/${clean}`,`https://viacep.com.br/ws/${clean}/json/`];for(const url of urls){try{const b=await fetchJsonWithTimeout(url,7000);if(b?.erro)continue;return{logradouro:firstText(b.street,b.logradouro),bairro:firstText(b.neighborhood,b.bairro),cidade:firstText(b.city,b.localidade,b.municipio),uf:firstText(b.state,b.uf)}}catch{}}return null}
async function fetchCnpjData(cnpj){
  // Fonte principal: Edge Function no mesmo Supabase já usado pelo BKO.
  // Isso evita CORS/bloqueios do navegador e não depende da estrutura de /api da Vercel.
  try{
    const r=await fetch(`${SB}/functions/v1/consulta-cnpj-bko?cnpj=${encodeURIComponent(cnpj)}`,{
      method:'GET',
      headers:{
        Accept:'application/json',
        apikey:KEY,
        Authorization:`Bearer ${token()||KEY}`
      }
    });
    let body=null;try{body=await r.json()}catch{}
    if(!r.ok)throw new Error(body?.error||`Consulta Supabase: HTTP ${r.status}`);
    if(body?.data&&typeof body.data==='object')return{data:body.data,source:body.source||'Consulta Supabase'};
    throw new Error('Consulta Supabase sem dados');
  }catch(e){console.warn('Consulta CNPJ pelo Supabase indisponível, tentando alternativas:',e)}

  // Reserva 1: função serverless da Vercel, caso esteja disponível no deploy.
  try{
    const proxy=await fetchJsonWithTimeout(`/api/cnpj?cnpj=${encodeURIComponent(cnpj)}`,12000);
    if(proxy?.data&&typeof proxy.data==='object')return{data:proxy.data,source:proxy.source||'Consulta Vercel'};
  }catch(e){console.warn('Proxy CNPJ da Vercel indisponível:',e)}

  // Reserva 2: consultas diretas para ambientes locais.
  const providers=[
    {name:'BrasilAPI',url:`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`},
    {name:'Minha Receita',url:`https://minhareceita.org/${cnpj}`}
  ];
  let lastError=null;
  for(const p of providers){
    try{
      const data=await fetchJsonWithTimeout(p.url,9000);
      if(data&&typeof data==='object'&&!Array.isArray(data)&&!data.error&&!data.erro)return{data,source:p.name};
    }catch(e){lastError=e;console.warn(`Consulta CNPJ via ${p.name}:`,e)}
  }
  throw lastError||new Error('Nenhuma fonte respondeu');
}
async function lookupCnpj(){
  const c=cleanCnpj(document.getElementById('cnpj')?.value);
  const hint=document.getElementById('cnpjHint');
  const fields={
    razao:document.getElementById('razao'),
    endereco:document.getElementById('enderecoInstalacao'),
    cidade:document.getElementById('cidade'),
    representante:document.getElementById('representante'),
    contato:document.getElementById('contato'),
    email:document.getElementById('emailCliente')
  };
  if(c.length!==14){if(hint)hint.textContent='CNPJ deve ter 14 dígitos.';return}
  if(hint)hint.textContent='Consultando CNPJ...';
  const local=clients.find(x=>cleanCnpj(x.cnpj)===c);
  try{
    let d=null;
    let source='';
    try{
      const result=await fetchCnpjData(c);
      const b=result.data;
      source=result.source;
      const arrayish=v=>{if(Array.isArray(v))return v;if(typeof v==='string'){try{const p=JSON.parse(v);if(Array.isArray(p))return p}catch{}}if(v&&typeof v==='object')return Object.values(v);return[]};
      const qsa=[b.qsa,b.socios,b.quadro_societario,b.quadroSocietario,b.partners,b.administradores,b.administrators,b.empresa?.qsa,b.company?.qsa].flatMap(arrayish).filter(x=>x&&typeof x==='object');
      const repLegal=qsa.find(x=>firstText(x.nome_representante_legal,x.representante_legal));
      const repSocio=qsa.find(x=>/administrador|titular|presidente|diretor|gerente|respons[aá]vel|representante|s[oó]cio.?administrador/i.test(String(firstText(x.qualificacao_socio,x.qual,x.qualificacao,x.cargo,x.descricao_qualificacao,x.role,x.funcao))))||qsa[0]||{};
      let logradouro=firstText(b.logradouro,b.street,b.endereco);
      let bairro=firstText(b.bairro,b.neighborhood);
      let cidadeCnpj=firstText(b.municipio,b.cidade,b.city,b.localidade);
      let uf=firstText(b.uf,b.state);
      const cep=firstText(b.cep);
      if((!logradouro||!cidadeCnpj)&&cep){
        const viaCep=await lookupCepAddress(cep);
        if(viaCep){logradouro=logradouro||viaCep.logradouro;bairro=bairro||viaCep.bairro;cidadeCnpj=cidadeCnpj||viaCep.cidade;uf=uf||viaCep.uf}
      }
      const tipoLogradouro=firstText(b.descricao_tipo_de_logradouro,b.tipo_logradouro);
      const streetComplete=[tipoLogradouro,logradouro].filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
      const endereco=joinAddress([streetComplete,firstText(b.numero),firstText(b.complemento)]);
      const representante=firstText(b.representante_normalizado,b.nome_representante_legal,b.representante_legal,b.representante,b.responsavel,repLegal?.nome_representante_legal,repLegal?.representante_legal,repLegal?.nome_socio,repLegal?.nome,repLegal?.name,repSocio?.nome_representante_legal,repSocio?.representante_legal,repSocio?.nome_socio,repSocio?.nome,repSocio?.name);
      d={
        razao_social:firstText(b.razao_social,b.nome_empresarial,b.nome),
        nome_fantasia:firstText(b.nome_fantasia,b.fantasia),
        situacao:firstText(b.descricao_situacao_cadastral,b.situacao),
        abertura:firstText(b.data_inicio_atividade,b.abertura),
        cep,
        endereco,
        bairro,
        cidade:cidadeCnpj,
        uf,
        telefone:formatPhone(firstText(b.ddd_telefone_1,b.ddd_telefone_2,b.telefone,b.phone)),
        email:firstText(b.email,b.correio_eletronico),
        cnae:[firstText(b.cnae_fiscal),firstText(b.cnae_fiscal_descricao)].filter(Boolean).join(' - '),
        porte:firstText(b.porte,b.descricao_porte),
        natureza_juridica:firstText(b.descricao_natureza_juridica,b.natureza_juridica),
        matriz_filial:firstText(b.descricao_identificador_matriz_filial),
        representante,
        fonte_consulta:source
      };
    }catch(apiError){
      console.warn('Fontes externas de CNPJ indisponíveis:',apiError);
    }
    if(local?.dados_cnpj)d={...(local.dados_cnpj||{}),...(d||{})};
    if(!d&&local?.dados_cnpj)d=local.dados_cnpj;
    if(d){
      currentCnpjData=d;
      if(fields.razao&&d.razao_social)fields.razao.value=d.razao_social;
      if(fields.endereco&&d.endereco)fields.endereco.value=d.endereco;
      if(fields.cidade&&d.cidade)fields.cidade.value=d.cidade;
      if(fields.representante&&d.representante)fields.representante.value=d.representante;
      if(fields.contato&&d.telefone)fields.contato.value=d.telefone;
      if(fields.email&&d.email)fields.email.value=d.email;
      renderCnpjDetails(d);
      const preenchidos=[d.razao_social,d.endereco,d.cidade,d.representante,d.telefone,d.email].filter(Boolean).length;
      if(hint)hint.textContent=preenchidos>2?`Dados do CNPJ preenchidos automaticamente ✓${d.fonte_consulta?' ('+d.fonte_consulta+')':''}`:'CNPJ localizado. Alguns dados não estão disponíveis na base e podem ser preenchidos manualmente.';
      const sCliente=document.getElementById('sCliente');if(sCliente)sCliente.textContent=fields.razao?.value||'-';
      scheduleDraftSave();
      return;
    }
    throw new Error('Sem dados');
  }catch(e){
    console.warn('Consulta CNPJ:',e);
    if(local){
      if(fields.razao)local.razao_social&&(fields.razao.value=local.razao_social);
      if(local.dados_cnpj){
        currentCnpjData=local.dados_cnpj;
        const d=currentCnpjData;
        if(fields.endereco&&!fields.endereco.value)fields.endereco.value=d.endereco||'';
        if(fields.cidade&&!fields.cidade.value)fields.cidade.value=d.cidade||'';
        if(fields.representante&&!fields.representante.value)fields.representante.value=d.representante||'';
        if(fields.contato&&!fields.contato.value)fields.contato.value=d.telefone||'';
        if(fields.email&&!fields.email.value)fields.email.value=d.email||'';
        renderCnpjDetails(d);
      }
      if(hint)hint.textContent='Cliente encontrado na base ✓';
    }else if(hint)hint.textContent='Não foi possível consultar agora. Você pode preencher manualmente.';
  }
}
async function saveClientsFromItems(items){
  const seen=new Set();
  for(const it of items){
    const d=it.dados_cliente||items.find(x=>x.dados_cliente)?.dados_cliente||{};
    const c=cleanCnpj(d.cnpj);
    if(c.length!==14||seen.has(c))continue;
    seen.add(c);
    const payload={cnpj:c,razao_social:d.razao_social||'',dados_cnpj:d.dados_cnpj||null,updated_at:new Date().toISOString(),created_by:uid()};
    // O mesmo CNPJ pode aparecer em quantos pedidos forem necessários. A base de clientes mantém um cadastro por CNPJ,
    // evitando o erro de chave duplicada quando duas pessoas lançam pedidos do mesmo cliente.
    await api('/rest/v1/bko_clients?on_conflict=cnpj',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(payload)});
  }
}
async function saveClientFromForm(){const items=collectCommercialItems(false);return saveClientsFromItems(items)}
async function saveOrder(e,id){e.preventDefault();if(!String(tramitacao.value||'').trim())return toast('Selecione a Tramitação');if(!String(bkoResponsavel.value||'').trim())return toast('Selecione o BKO responsável');let items;try{items=collectCommercialItems(true)}catch(err){return toast(err.message)}const first=items[0]||{},c=first.dados_cliente||{},pd=first.dados_pedido||{},en=first.dados_entrega||{},fn=first.dados_finalizacao||{};const totalValue=items.reduce((a,x)=>a+parseNum(x.valor_contrato),0),totalQty=items.reduce((a,x)=>a+parseNum(x.quantidade),0);const payload={data_venda:dataVenda.value,mes:mes.value||monthName(dataVenda.value)||null,tramitacao:tramitacao.value.trim()||null,cnpj:c.cnpj,razao_social:c.razao_social,endereco_instalacao:c.endereco_instalacao||null,cidade:c.cidade||null,representante:c.representante||null,contato:c.contato||null,email:c.email||null,consultor:consultor.value,equipe:equipe.value,bko_responsavel:bkoResponsavel.value||null,subir_dashboard:items.some(x=>x.subir_dashboard===true),debito_automatico:first.debito_automatico||null,quality:first.quality||null,tipo_cliente:first.tipo_cliente||null,produto_planilha:asArray(first.produto).join(', ')||null,tronco:asArray(first.produto).join(', ')||null,sub_produto:asArray(first.sub_produto).join(', ')||null,sub_item:asArray(first.sub_item).join(', ')||null,delta:first.delta||null,outro:first.outro||null,modalidade:asArray(first.produto).join(', ')||null,produto:null,subproduto:asArray(first.sub_produto).join(', ')||null,dashboard_product:first.dashboard_product||'',vencimento:first.vencimento||null,quantidade:totalQty,valor_unitario:first.valor_unitario,valor_contrato:totalValue,itens_comerciais:items,dados_cnpj:c.dados_cnpj||null,simulacao:pd.simulacao||null,sistema_vivo:pd.sistema_vivo||null,cotacao:pd.cotacao||null,numero_pedido:pd.numero_pedido||null,status_pedido:pd.status_pedido||'ANÁLISE BKO',data_agendamento:en.data_agendamento||null,status_entrega:en.status_entrega||null,data_entrega:en.data_entrega||null,observacoes:en.observacoes||null,previsao_comissao:fn.previsao_comissao||null,data_conclusao:fn.data_conclusao||null,obs_extras:fn.obs_extras||null,updated_at:new Date().toISOString()};const shouldSync=items.some(x=>x.subir_dashboard===true);try{if(shouldSync)await validateDashboardSync(payload,items);await saveClientsFromItems(items);if(id){const old=orders.find(o=>o.id===id);const changedOrder=await api(`/rest/v1/bko_orders?id=eq.${id}&select=id`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)});if(!changedOrder?.length)throw new Error('Pedido nao foi alterado no banco');if(shouldSync&&!old?.dashboard_synced_at)await syncConcludedOrder(id,payload);else if(shouldSync&&old?.dashboard_synced_at)await syncConcludedEdit(id,old,payload);else if(!shouldSync&&old?.dashboard_synced_at)await unsyncDashboardOrder(id,old)}else{payload.created_by=uid();const created=await api('/rest/v1/bko_orders',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)});const row=created?.[0];if(shouldSync&&row)await syncConcludedOrder(row.id,payload)}clearDraft();await loadAll();currentView='pedidos';render();toast('Pedido salvo ✓')}catch(err){console.error(err);toast(err.message)}}

async function editOrder(id){const o=orders.find(x=>x.id===id);if(o)renderForm(o)}
async function deleteOrder(id){
  const o=orders.find(x=>x.id===id);
  if(!o)return toast('Pedido não encontrado');
  const numero=o.numero_pedido?` Nº ${o.numero_pedido}`:'';
  const cliente=o.razao_social?` de ${o.razao_social}`:'';
  if(!confirm(`Excluir definitivamente este pedido${numero}${cliente}?\n\nEssa ação não pode ser desfeita. O cadastro do cliente será mantido.`))return;
  try{
    if(o.dashboard_synced_at||o.dashboard_entry_id){
      await unsyncDashboardOrder(id,o);
    }
    const removedOrder=await api(`/rest/v1/bko_orders?id=eq.${id}&select=id`,{method:'DELETE',headers:{Prefer:'return=representation'}});if(!removedOrder?.length)throw new Error('Pedido nao foi excluido no banco');
    clearDraft();
    await loadAll();
    currentView='pedidos';
    render();
    toast('Pedido excluído ✓');
  }catch(err){
    console.error(err);
    toast('Não foi possível excluir: '+(err?.message||'erro inesperado'));
  }
}
// v1.18: a mesma regra de versao da tela administrativa do Dashboard.
function jsonSame(a,b){return JSON.stringify(stableConfigValue(a))===JSON.stringify(stableConfigValue(b))}
function bkoCopy(value){return JSON.parse(JSON.stringify(value))}
async function mutateDashboardState(mutator, verify){
 for(let attempt=0;attempt<12;attempt++){
  const found=await api('/rest/v1/viva_state?id=eq.1&select=data,updated_at');
  const previous=found?.[0];
  if(!previous?.data||!previous?.updated_at)throw new Error('Estado do Dashboard nao encontrado no Supabase');
  const changed=mutator(bkoCopy(previous.data));
  if(!changed||typeof changed!=='object')throw new Error('Atualizacao invalida do Dashboard');
  if(jsonSame(previous.data,changed)){
   dashboardState=previous.data;
   if(verify&&!verify(dashboardState))throw new Error('Os dados atuais nao correspondem ao cadastro');
   return dashboardState;
  }
  const stamp=new Date(Math.max(Date.now(),Date.parse(previous.updated_at)+1)).toISOString();
  const filter=`${SB}/rest/v1/viva_state?id=eq.1&updated_at=eq.${encodeURIComponent(previous.updated_at)}&select=data,updated_at`;
  const response=await api(filter.slice(SB.length),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({data:changed,updated_at:stamp})});
  if(!Array.isArray(response)||!response.length)continue; // Outra edicao venceu a corrida.
  if(!jsonSame(response[0].data,changed))throw new Error('O Supabase retornou dados diferentes dos enviados');
  const check=await api('/rest/v1/viva_state?id=eq.1&select=data');
  dashboardState=check?.[0]?.data||null;
  if(!dashboardState)throw new Error('Falha ao confirmar o banco apos salvar');
  if(verify&&!verify(dashboardState))continue;
  return dashboardState;
 }
 throw new Error('Alteracao simultanea no Dashboard. Aguarde e tente novamente.');
}
// O BKO tem uma lista de consultores independente do Dashboard. Um nome
// completo no BKO pode corresponder ao nome abreviado exibido na TV Equipe.
// Aceitar apenas identificacoes unicas: nunca atribuir vendas a outra pessoa
// apenas por semelhanca ou parte de um sobrenome.
const DASHBOARD_CONSULTANT_ALIASES={
  'edgard vargas':'edgar', // Nome completo na filial Leste / nome exibido no Dashboard
};
function findPerson(name,state=dashboardState,team=''){
 const people=Array.isArray(state?.people)?state.people:[];
 const search=norm(name),teamKey=norm(team);
 if(!search)return null;
 const exact=people.filter(p=>norm(p.name)===search);
 if(exact.length===1)return exact[0];
 if(exact.length>1){
  const within=exact.filter(p=>norm(p.team)===teamKey);
  return within.length===1?within[0]:null;
 }
 // Apelido conhecido, somente quando nao houver um nome identico no Dashboard.
 const alias=DASHBOARD_CONSULTANT_ALIASES[search];
 if(alias){
  const candidates=people.filter(p=>norm(p.name)===alias);
  if(candidates.length===1&&(!teamKey||norm(candidates[0].team)===teamKey))return candidates[0];
 }
 const first=search.split(' ')[0];
 // Nome no Dashboard e somente o primeiro nome: BKO pode conter sobrenome.
 // Nao aproximar sobrenomes de dois nomes completos: isso poderia creditar
 // vendas a outro consultor da mesma equipe.
 if(search.includes(' ')){
  const singles=people.filter(p=>norm(p.name)===first);
  if(singles.length===1&&(!teamKey||norm(singles[0].team)===teamKey))return singles[0];
 }
 return null;
}
function dashboardConsultantMessage(name,team,state=dashboardState){
 const person=findPerson(name,state,team);
 return person?(norm(person.name)===norm(name)?'':`Identificado no Dashboard como ${person.name}`):'Sem correspondencia no Dashboard';
}
async function validateDashboardSync(payload,items){
 const latest=await api('/rest/v1/viva_state?id=eq.1&select=data');
 const state=latest?.[0]?.data;
 if(!state)throw new Error('Nao foi possivel consultar os consultores do Dashboard. Pedido nao salvo.');
 const person=findPerson(payload.consultor,state,payload.equipe);
 if(!person)throw new Error(`Consultor ${payload.consultor} nao identificado no Dashboard. Confira o cadastro e a equipe. Pedido nao salvo.`);
 const selected=(items||[]).filter(it=>it.subir_dashboard===true);
 for(const it of selected){
  const mapped=it.dashboard_product||payload.dashboard_product;
  if(!mapped)throw new Error('Selecione o indicador do Dashboard antes de enviar o pedido. Pedido nao salvo.');
  if(!findProduct(mapped,state))throw new Error(`Indicador ${mapped} nao encontrado no Dashboard. Pedido nao salvo.`);
  if(it.dashboard_product_2&&!findProduct(it.dashboard_product_2,state))throw new Error(`Indicador ${it.dashboard_product_2} nao encontrado no Dashboard. Pedido nao salvo.`);
 }
 dashboardState=state;
 return person;
}
function findProduct(name,state=dashboardState){return (state.products||[]).find(p=>norm(p.name)===norm(name))}
function isDeviceProductName(name){return /(aparelh|celular|smartphone|iphone)/.test(norm(name));}
function dashboardValueForProduct(it,productName){return norm(productName).includes('delta renov')?parseNum(it.delta):dashboardRevenueForItem(it)}
function applyProduction(state,h,sign=1){const person=findPerson(h.personName,state,h.teamName),product=findProduct(h.productName,state);if(!person)throw new Error(`Consultor ${h.personName} não encontrado no Dashboard`);if(!product)throw new Error(`Produto ${h.productName} não encontrado no Dashboard`);const productOnly=h.productOnly===true;const countForConsultant=!productOnly&&!isDeviceProductName(product.name)&&product.countForConsultant!==false;if(countForConsultant)person.realized=Number(person.realized||0)+sign*Number(h.revenue||0);product.realized=Number(product.realized||0)+sign*(product.money?Number(h.revenue||0):Number(h.qty||0));state.company.realized=Math.round((state.people||[]).reduce((sum,p)=>sum+Number(p.realized||0),0)*100)/100;const team=(state.teams||[]).find(t=>norm(t.name)===norm(h.teamName||person.team));if(team&&countForConsultant)team.realized=Number(team.realized||0)+sign*Number(h.revenue||0)}
function dashboardEntriesForItem(id,p,it,i,state=dashboardState){
 const person=findPerson(p.consultor,state,p.equipe);
 if(!person)throw new Error(`Consultor ${p.consultor} nao identificado no Dashboard. Verifique o nome cadastrado no painel.`);
 const entries=[],personName=person.name,teamName=person.team||p.equipe;
 const primary=it.dashboard_product||p.dashboard_product;
 if(primary)entries.push({id:`bko-${id}-${i+1}-1`,bkoOrderId:id,bkoItemIndex:i,source:'BKO',createdAt:new Date().toISOString(),personName,teamName,productName:primary,revenue:dashboardValueForProduct(it,primary),qty:parseNum(it.quantidade)});
 const secondary=it.dashboard_product_2;
 if(secondary)entries.push({id:`bko-${id}-${i+1}-2`,bkoOrderId:id,bkoItemIndex:i,source:'BKO',createdAt:new Date().toISOString(),personName,teamName,productName:secondary,revenue:dashboardValueForProduct(it,secondary),qty:parseNum(it.quantidade),productOnly:true});
 return entries;
}
async function syncConcludedOrder(id,p){
 const items=(Array.isArray(p.itens_comerciais)&&p.itens_comerciais.length?p.itens_comerciais:commercialItemsFromOrder(p)).filter(it=>it.subir_dashboard===true);
 let ids=[];
 await mutateDashboardState(state=>{
  state.productionHistory=state.productionHistory||[];
  if(state.productionHistory.some(h=>h.bkoOrderId===id)){
   ids=state.productionHistory.filter(h=>h.bkoOrderId===id).map(h=>h.id);return state;
  }
  ids=[];
  items.forEach((it,i)=>dashboardEntriesForItem(id,p,it,i,state).forEach(h=>{applyProduction(state,h,1);state.productionHistory.unshift(h);ids.push(h.id)}));
  return state;
 },s=>ids.every(hid=>(s.productionHistory||[]).some(h=>h.id===hid)));
 const result=await api(`/rest/v1/bko_orders?id=eq.${id}&select=id`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({dashboard_synced_at:new Date().toISOString(),dashboard_entry_id:ids.join(',')})});
 if(!result?.length)throw new Error('Pedido nao encontrado ao marcar a sincronizacao');
 toast('Pedido enviado ao Dashboard ✓');
}
async function syncConcludedEdit(id,old,p){
 const items=(Array.isArray(p.itens_comerciais)&&p.itens_comerciais.length?p.itens_comerciais:commercialItemsFromOrder(p)).filter(it=>it.subir_dashboard===true);
 const oldIds=String(old.dashboard_entry_id||'').split(',').filter(Boolean);
 let ids=[];
 await mutateDashboardState(state=>{
  state.productionHistory=state.productionHistory||[];
  const previous=state.productionHistory.filter(h=>h.bkoOrderId===id||oldIds.includes(h.id));
  for(const h of previous)applyProduction(state,h,-1);
  state.productionHistory=state.productionHistory.filter(h=>!previous.includes(h));
  ids=[];
  items.forEach((it,i)=>dashboardEntriesForItem(id,p,it,i,state).forEach(h=>{applyProduction(state,h,1);state.productionHistory.unshift(h);ids.push(h.id)}));
  return state;
 },s=>ids.every(hid=>(s.productionHistory||[]).some(h=>h.id===hid)));
 const result=await api(`/rest/v1/bko_orders?id=eq.${id}&select=id`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({dashboard_synced_at:new Date().toISOString(),dashboard_entry_id:ids.join(',')})});
 if(!result?.length)throw new Error('Pedido nao encontrado ao finalizar edicao');
 toast('Dashboard atualizado ✓');
}
async function unsyncDashboardOrder(id,old){
 const oldIds=String(old.dashboard_entry_id||'').split(',').filter(Boolean);
 await mutateDashboardState(state=>{
  state.productionHistory=state.productionHistory||[];
  const previous=state.productionHistory.filter(h=>h.bkoOrderId===id||oldIds.includes(h.id));
  for(const h of previous)applyProduction(state,h,-1);
  state.productionHistory=state.productionHistory.filter(h=>!previous.includes(h));
  return state;
 },s=>!(s.productionHistory||[]).some(h=>h.bkoOrderId===id||oldIds.includes(h.id)));
 const result=await api(`/rest/v1/bko_orders?id=eq.${id}&select=id`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({dashboard_synced_at:null,dashboard_entry_id:null})});
 if(!result?.length)throw new Error('Pedido nao encontrado ao remover sincronizacao');
 toast('Pedido retirado do Dashboard ✓');
}
function renderClients(){app.innerHTML=shell(`<div class="card section-card"><div class="section-title"><div><h2>Base de clientes</h2><p>É daqui que o CNPJ reaproveita automaticamente os dados do cliente.</p></div><button class="btn primary" onclick="newClient()">+ Cliente</button></div><div class="table-wrap"><table class="table"><thead><tr><th>CNPJ</th><th>Razão Social</th><th></th></tr></thead><tbody>${clients.length?clients.map(c=>`<tr><td>${esc(c.cnpj)}</td><td>${esc(c.razao_social)}</td><td><button class="btn" onclick="newClient('${c.id}')">Editar</button></td></tr>`).join(''):'<tr><td colspan="3"><div class="empty">A base vai sendo criada conforme os pedidos forem cadastrados.</div></td></tr>'}</tbody></table></div></div>`)}
function newClient(id=''){const c=clients.find(x=>x.id===id)||{};document.body.insertAdjacentHTML('beforeend',`<div class="modal-bg" id="clientModal"><div class="modal"><div class="modal-head"><h2>${id?'Editar':'Novo'} cliente</h2><button class="close" onclick="clientModal.remove()">×</button></div><div class="form-grid"><div class="field"><label>CNPJ</label><input id="mcCnpj" value="${esc(c.cnpj||'')}"></div><div class="field span2"><label>Razão Social</label><input id="mcRazao" value="${esc(c.razao_social||'')}"></div></div><div class="actions"><button class="btn" onclick="clientModal.remove()">Cancelar</button><button class="btn primary" onclick="saveClientModal('${id}')">Salvar</button></div></div></div>`)}
async function saveClientModal(id){const p={cnpj:cleanCnpj(mcCnpj.value),razao_social:mcRazao.value.trim(),updated_at:new Date().toISOString()};if(p.cnpj.length!==14||!p.razao_social)return toast('Informe CNPJ e Razão Social');if(id){const savedClient=await api(`/rest/v1/bko_clients?id=eq.${id}&select=id`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(p)});if(!savedClient?.length)throw new Error('Cliente nao foi atualizado no banco')}else{p.created_by=uid();const addedClient=await api('/rest/v1/bko_clients',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(p)});if(!addedClient?.length)throw new Error('Cliente nao foi criado no banco')}clientModal.remove();await loadClients();renderClients();toast('Cliente salvo ✓')}

function cadastroRowConsultor(p,i){const status=dashboardConsultantMessage(p.name,p.team);return `<div class="list-row"><div><b>${esc(p.name)}</b><br><small>${esc(p.team||'Sem equipe')}</small>${status?`<br><small style="color:${status.startsWith('Sem')?'var(--danger, #9b3a3a)':'var(--muted)'}">${esc(status)}</small>`:''}</div><button class="btn danger" onclick="removeBkoConsultant(${i})">Remover</button></div>`}
function catalogCard(key,title,desc){const cfg=ensureBkoConfig(),vals=cfg.catalogs?.[key]||[];return `<div class="card list-card"><div class="section-title"><div><h2>${esc(title)}</h2><p>${esc(desc)}</p></div><button class="btn primary" onclick="addCatalogItem('${key}','${esc(title)}')">+ Adicionar</button></div>${vals.length?vals.map((v,i)=>`<div class="list-row catalog-row"><div><b>${esc(v)}</b></div><button class="btn danger" onclick="removeCatalogItem('${key}',${i})">Remover</button></div>`).join(''):'<div class="empty">Nenhuma opção cadastrada.</div>'}</div>`}
function renderCadastros(){const cfg=ensureBkoConfig();app.innerHTML=shell(`<div class="notice"><b>Você tem o controle:</b> as listas abaixo alimentam diretamente o formulário de Novo Pedido. Adicione ou remova opções sem precisar atualizar o código. Remover uma opção não altera os pedidos antigos.</div><div class="settings-grid"><div class="card list-card"><div class="section-title"><div><h2>Consultores do BKO</h2><p>Lista usada em Consultor da filial.</p></div><button class="btn primary" onclick="addBkoConsultant()">+ Consultor</button></div>${cfg.consultants.length?cfg.consultants.map(cadastroRowConsultor).join(''):'<div class="empty">Nenhum consultor cadastrado.</div>'}</div><div class="card list-card"><div class="section-title"><div><h2>BKO responsável</h2><p>Adicione ou remova responsáveis sem alterar o código.</p></div><button class="btn primary" onclick="addBkoResponsavel()">+ Responsável</button></div>${cfg.responsaveis.length?cfg.responsaveis.map((n,i)=>`<div class="list-row catalog-row"><div><b>${esc(n)}</b></div><button class="btn danger" onclick="removeBkoResponsavel(${i})">Remover</button></div>`).join(''):'<div class="empty">Nenhum responsável cadastrado.</div>'}</div>${catalogCard('produtos','Produtos','Opções do campo Produto')}${catalogCard('subprodutos','Subprodutos','Opções do campo Sub Produto')}${catalogCard('subitens','Subitens / Gigas','Ex.: 12GB, 15GB, 100GB, MDM')}${catalogCard('sistemasVivo','Sistemas Vivo','Opções do campo Sistema Vivo')}${catalogCard('statusPedido','Status do pedido','Inclui F1 GANHA e outros status operacionais')}${catalogCard('statusEntrega','Status de entrega','Opções de Entrega / andamento')}${catalogCard('tramitacao','Tramitação','Lista suspensa usada em Dados da venda')}${catalogCard('previsao','Previsão','Lista suspensa de previsão de comissão')}${catalogCard('vencimentos','Vencimentos','Dias disponíveis no campo Vencimento')}</div>`)}
// Salva a configuração em separado para que a tela só confirme após a
// leitura de volta do Supabase. Usa a versão mais recente do Dashboard para
// preservar as demais partes do estado (metas, ranking e histórico de vendas).
let bkoConfigSaving=false;
function cloneBkoConfig(){return JSON.parse(JSON.stringify(ensureBkoConfig()))}
function stableConfigValue(value){
  if(Array.isArray(value))return value.map(stableConfigValue);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stableConfigValue(value[k])]));
  return value;
}
async function saveBkoConfig(nextConfig){
 const edited=bkoCopy(nextConfig),original=cloneBkoConfig();
 // Atualiza somente a lista alterada, sem restaurar outras listas ou producao.
 const changes=[];
 for(const group of ['consultants','responsaveis']){
  if(!jsonSame(original[group],edited[group]))changes.push({group,value:bkoCopy(edited[group])});
 }
 for(const key of new Set([...Object.keys(original.catalogs||{}),...Object.keys(edited.catalogs||{})])){
  if(!jsonSame(original.catalogs?.[key],edited.catalogs?.[key]))changes.push({group:'catalogs',key,value:bkoCopy(edited.catalogs[key]||[])});
 }
 if(!changes.length)return;
 await mutateDashboardState(state=>{
  const config=state.bkoConfig&&typeof state.bkoConfig==='object'?state.bkoConfig:{};
  if(!config.catalogs||typeof config.catalogs!=='object')config.catalogs={};
  changes.forEach(change=>{
   if(change.group==='catalogs')config.catalogs[change.key]=change.value;
   else config[change.group]=change.value;
  });
  state.bkoConfig=config;
  return state;
 },state=>changes.every(change=>jsonSame(change.group==='catalogs'?state?.bkoConfig?.catalogs?.[change.key]:state?.bkoConfig?.[change.group],change.value)));
}
async function commitBkoConfig(nextConfig,successMessage){
  if(bkoConfigSaving)return toast('Aguarde: há uma alteração sendo salva');
  bkoConfigSaving=true;
  try{
    await saveBkoConfig(nextConfig);
    renderCadastros();
    toast(successMessage);
  }catch(err){
    console.error('Falha ao salvar cadastros BKO:',err);
    try{await loadDashboard()}catch(e){console.error('Falha ao recarregar BKO:',e)}
    renderCadastros();
    toast('Não foi possível salvar no Supabase. Tente novamente.');
  }finally{bkoConfigSaving=false}
}
async function addBkoConsultant(){
  if(bkoConfigSaving)return toast('Aguarde o salvamento atual');
  const name=prompt('Nome do consultor:','');if(name===null)return;
  const clean=name.trim();if(!clean)return toast('Digite o nome do consultor');
  const cfg=cloneBkoConfig();
  if(cfg.consultants.some(x=>norm(x.name)===norm(clean)))return toast('Esse consultor já existe');
  const dash=dashboardConsultants().find(x=>norm(x.name)===norm(clean));
  const team=dash?.team||prompt('Equipe do consultor:','')||'';
  cfg.consultants.push({name:clean,team,active:true});
  await commitBkoConfig(cfg,'Consultor adicionado ✓');
}
async function removeBkoConsultant(i){
  if(bkoConfigSaving)return toast('Aguarde o salvamento atual');
  const cfg=cloneBkoConfig(),p=cfg.consultants[i];if(!p)return;
  if(!confirm(`Remover ${p.name} da lista do BKO? Os pedidos já lançados não serão alterados.`))return;
  cfg.consultants.splice(i,1);
  await commitBkoConfig(cfg,'Consultor removido da lista ✓');
}
async function addBkoResponsavel(){
  if(bkoConfigSaving)return toast('Aguarde o salvamento atual');
  const name=prompt('Nome do responsável BKO:','');if(name===null)return;
  const clean=name.trim();if(!clean)return toast('Digite o nome');
  const cfg=cloneBkoConfig();
  if(cfg.responsaveis.some(x=>norm(x)===norm(clean)))return toast('Esse responsável já existe');
  cfg.responsaveis.push(clean);
  await commitBkoConfig(cfg,'Responsável adicionado ✓');
}
async function removeBkoResponsavel(i){
  if(bkoConfigSaving)return toast('Aguarde o salvamento atual');
  const cfg=cloneBkoConfig(),n=cfg.responsaveis[i];if(!n)return;
  if(!confirm(`Remover ${n} da lista de responsáveis? Os pedidos já lançados não serão alterados.`))return;
  cfg.responsaveis.splice(i,1);
  await commitBkoConfig(cfg,'Responsável removido ✓');
}
async function addCatalogItem(key,title){
  if(bkoConfigSaving)return toast('Aguarde o salvamento atual');
  const raw=prompt(`Adicionar em ${title}:`,'');if(raw===null)return;
  let clean=String(raw).trim();if(!clean)return toast('Digite uma opção');
  if(key==='vencimentos'){
    const n=Number(clean);if(!Number.isInteger(n)||n<1||n>31)return toast('Informe um dia entre 1 e 31');clean=n;
  }else if(key==='subprodutos'){
    const n=norm(clean);if(n==='alta')clean='ALTA';if(n==='link dedicado')clean='LINK DEDICADO';
    if(n==='migracao lina/vn'||n==='migracaolina/vn'||n==='migracao lina para vvn')clean='MIGRAÇÃO LINA PARA VVN';
  }
  const cfg=cloneBkoConfig(),arr=cfg.catalogs[key]||[];
  if(arr.some(x=>norm(x)===norm(clean)))return toast('Essa opção já existe');
  arr.push(clean);cfg.catalogs[key]=arr;
  await commitBkoConfig(cfg,'Opção adicionada ✓');
}
async function removeCatalogItem(key,i){
  if(bkoConfigSaving)return toast('Aguarde o salvamento atual');
  const cfg=cloneBkoConfig(),arr=cfg.catalogs[key]||[],v=arr[i];if(v===undefined)return;
  if(!confirm(`Remover "${v}" desta lista? Pedidos antigos não serão alterados.`))return;
  arr.splice(i,1);cfg.catalogs[key]=arr;
  await commitBkoConfig(cfg,'Opção removida ✓');
}

function renderRules(){app.innerHTML=shell(`<div class="notice">Cadastre aqui regras fixas. Exemplo: se a modalidade tiver um vencimento padrão, o sistema preencherá automaticamente no pedido. Não cadastramos valores fictícios.</div><div class="settings-grid"><div class="card list-card"><div class="section-title"><div><h2>Regras de vencimento</h2><p>Modalidade → dia padrão.</p></div><button class="btn primary" onclick="addRule()">+ Regra</button></div>${rules.length?rules.map(r=>`<div class="list-row"><div><b>${esc(r.modalidade)}</b><br><small>${r.active===false?'Inativa':'Ativa'}</small></div><div>Dia <b>${esc(r.vencimento||'-')}</b></div><button class="btn danger" onclick="deleteRule('${r.id}')">Excluir</button></div>`).join(''):'<div class="empty">Nenhuma regra cadastrada ainda.</div>'}</div><div class="card list-card"><div class="section-title"><div><h2>Integração com Dashboard</h2><p>Produtos do Dashboard continuam sendo lidos do Dashboard. As listas do formulário BKO podem ser administradas em Cadastros.</p></div></div><p><b>${consultants().length}</b> consultores ativos encontrados.</p><p><b>${products().length}</b> produtos/torres encontrados.</p><p style="color:var(--muted);line-height:1.6">Use Cadastros para controlar a lista exibida no lançamento de pedidos. Isso não altera pedidos já salvos.</p></div></div>`)}
function addRule(){document.body.insertAdjacentHTML('beforeend',`<div class="modal-bg" id="ruleModal"><div class="modal"><div class="modal-head"><h2>Nova regra</h2><button class="close" onclick="ruleModal.remove()">×</button></div><div class="form-grid"><div class="field span2"><label>Modalidade</label><select id="mrModalidade">${formOptions(['MÓVEL','BANDA LARGA','AVANÇADO','APARELHO','OUTRO'])}</select></div><div class="field"><label>Vencimento padrão</label><input id="mrVenc" type="number" min="1" max="31"></div></div><div class="actions"><button class="btn" onclick="ruleModal.remove()">Cancelar</button><button class="btn primary" onclick="saveRule()">Salvar</button></div></div></div>`)}
async function saveRule(){const p={modalidade:mrModalidade.value,vencimento:Number(mrVenc.value),active:true,updated_at:new Date().toISOString()};if(!p.vencimento)return toast('Informe o vencimento');const savedRule=await api('/rest/v1/bko_rules',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(p)});if(!savedRule?.length)throw new Error('Regra nao salva no banco');ruleModal.remove();await loadRules();renderRules();toast('Regra salva ✓')}
async function deleteRule(id){if(!confirm('Excluir esta regra?'))return;const deletedRule=await api(`/rest/v1/bko_rules?id=eq.${id}&select=id`,{method:'DELETE',headers:{Prefer:'return=representation'}});if(!deletedRule?.length)throw new Error('Regra nao excluida no banco');await loadRules();renderRules()}
function isoDate(v){return v?new Date(v+'T12:00:00').toLocaleDateString('pt-BR'):'-'}
function reportFiltered(){const de=document.getElementById('rDe')?.value||'';const ate=document.getElementById('rAte')?.value||'';const cons=document.getElementById('rConsultor')?.value||'';const equipe=document.getElementById('rEquipe')?.value||'';const status=document.getElementById('rStatus')?.value||'';const prod=document.getElementById('rProduto')?.value||'';const entrega=document.getElementById('rEntrega')?.value||'';return orders.filter(o=>(reportTab!=='install'||isAwaitingInstallation(o))&&(!de||o.data_venda>=de)&&(!ate||o.data_venda<=ate)&&(!cons||norm(o.consultor)===norm(cons))&&(!equipe||norm(o.equipe)===norm(equipe))&&(!status||norm(o.status_pedido)===norm(status))&&(!entrega||(norm(entrega)==='aguardando instalacao'?isAwaitingInstallation(o):norm(o.status_entrega)===norm(entrega)))&&(!prod||norm(o.dashboard_product||o.produto)===norm(prod)))}
function setReportTab(tab){reportTab=tab;renderReports()}
function uniqueSorted(vals){return [...new Set(vals.filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'pt-BR'))}
function reportRows(list){if(!list.length)return '<tr><td colspan="11"><div class="empty">Nenhum pedido encontrado com esses filtros.</div></td></tr>';return list.map(o=>`<tr><td>${isoDate(o.data_venda)}</td><td>${esc(o.razao_social)}</td><td>${esc(o.cnpj)}</td><td>${esc(o.consultor)}</td><td>${esc(o.equipe||'-')}</td><td>${esc(o.modalidade||'-')}</td><td>${esc(o.dashboard_product||o.produto||'-')}</td><td>${Number(o.quantidade||0).toLocaleString('pt-BR')}</td><td>${money(o.valor_contrato)}</td><td><span class="badge ${statusClass(o.status_pedido)}">${esc(o.status_pedido)}</span></td><td>${esc(o.numero_pedido||'-')}</td></tr>`).join('')}
function groupSummary(list,key){const m={};for(const o of list){const k=(key(o)||'Não informado');if(!m[k])m[k]={name:k,pedidos:0,valor:0,quantidade:0,aprovados:0};m[k].pedidos++;m[k].valor+=Number(o.valor_contrato||0);m[k].quantidade+=Number(o.quantidade||0);if(norm(o.status_pedido)==='aprovado')m[k].aprovados++;}return Object.values(m).sort((a,b)=>b.valor-a.valor)}
function aparelhoValueForOrder(o){return commercialItemsFromOrder(o).reduce((sum,it)=>{const names=[...asArray(it.produto),it.dashboard_product,o.dashboard_product,o.produto_planilha].filter(Boolean).map(norm);return names.some(n=>n.includes('aparelho'))?sum+parseNum(it.valor_contrato):sum},0)}
function sellerFinancialSummary(list){return groupSummary(list,o=>o.consultor).map(x=>{const aparelhos=list.filter(o=>norm(o.consultor)===norm(x.name)).reduce((sum,o)=>sum+aparelhoValueForOrder(o),0);return {...x,aparelhos,valor:Math.round((x.valor-aparelhos)*100)/100}})}
function renderReports(){const cons=uniqueSorted(orders.map(o=>o.consultor));const equipes=uniqueSorted(orders.map(o=>o.equipe));const prods=uniqueSorted(orders.map(o=>o.dashboard_product||o.produto));const installCount=orders.filter(isAwaitingInstallation).length;app.innerHTML=shell(`<div class="report-tabs"><button class="${reportTab==='all'?'active':''}" onclick="setReportTab('all')">Todos os relatórios</button><button class="${reportTab==='install'?'active':''}" onclick="setReportTab('install')">Aguardando Instalação <b>${installCount}</b></button></div><div class="card section-card report-filter"><div class="section-title"><div><h2>Relatórios BKO</h2><p>Visão geral da operação, por vendedor e detalhada por cliente/pedido.</p></div><div class="report-actions"><button class="btn" onclick="clearReportFilters()">Limpar filtros</button><button class="btn success" onclick="exportReportExcel('geral')">Exportar geral</button><button class="btn primary" onclick="exportReportExcel('detalhado')">Exportar detalhado</button></div></div><div class="report-filters"><div class="field"><label>De</label><input id="rDe" type="date" onchange="updateReports()"></div><div class="field"><label>Até</label><input id="rAte" type="date" onchange="updateReports()"></div><div class="field"><label>Consultor</label><select id="rConsultor" onchange="updateReports()"><option value="">Todos</option>${cons.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div><div class="field"><label>Equipe</label><select id="rEquipe" onchange="updateReports()"><option value="">Todas</option>${equipes.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div><div class="field"><label>Status</label><select id="rStatus" onchange="updateReports()"><option value="">Todos</option>${statusOptions().map(x=>`<option>${esc(x)}</option>`).join('')}</select></div><div class="field"><label>Instalação / Entrega</label><select id="rEntrega" onchange="updateReports()"><option value="">Todos</option><option value="AGUARDANDO INSTALAÇÃO">Aguardando Instalação</option>${deliveryOptions().filter(x=>x&&norm(x)!=='aguardando instalacao'&&norm(x)!=='ag. instalacao').map(x=>`<option>${esc(x)}</option>`).join('')}</select></div><div class="field"><label>Produto</label><select id="rProduto" onchange="updateReports()"><option value="">Todos</option>${prods.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div></div></div><div id="reportContent"></div>`);updateReports()}
function updateReports(){
  const list=reportFiltered();
  const approved=list.filter(o=>norm(o.status_pedido)==='aprovado').length;
  const repro=list.filter(o=>norm(o.status_pedido).includes('reprov')).length;
  const cancel=list.filter(o=>norm(o.status_pedido).includes('cancel')).length;
  const pending=list.length-approved-repro-cancel;
  const total=list.reduce((a,o)=>a+Number(o.valor_contrato||0),0);
  const aparelhosTotal=list.reduce((a,o)=>a+aparelhoValueForOrder(o),0);
  const totalSemAparelhos=Math.max(0,total-aparelhosTotal);
  const qtd=operationalItems(list).reduce((a,x)=>a+x.quantity,0);
  const uniqueClients=new Set(list.map(o=>cleanCnpj(o.cnpj)).filter(Boolean)).size;
  const bySeller=sellerFinancialSummary(list);
  const byProduct=productItemSummary(list);
  const content=document.getElementById('reportContent'); if(!content)return;
  content.innerHTML=`<div class="grid report-kpis"><div class="card kpi"><small>Pedidos</small><strong>${list.length}</strong></div><div class="card kpi"><small>Clientes</small><strong>${uniqueClients}</strong></div><div class="card kpi"><small>Em andamento</small><strong>${pending}</strong></div><div class="card kpi"><small>Aprovados</small><strong>${approved}</strong></div><div class="card kpi"><small>Quantidade</small><strong>${qtd.toLocaleString('pt-BR')}</strong></div><div class="card kpi value-split-kpi"><small>Valor total</small><strong class="money-kpi">${money(totalSemAparelhos)}</strong><div class="kpi-aparelhos"><small>Aparelhos</small><b>${money(aparelhosTotal)}</b></div></div></div><div class="report-grid"><div class="card section-card"><div class="section-title"><div><h2>Por consultor</h2><p>Pedidos, aprovados e valor por vendedor.</p></div><button class="btn" onclick="exportReportExcel('consultores')">Exportar vendedores</button></div><div class="table-wrap"><table class="table report-summary"><thead><tr><th>Consultor</th><th>Pedidos</th><th>Aprovados</th><th>Quantidade</th><th>Total</th><th>Aparelhos</th></tr></thead><tbody>${bySeller.length?bySeller.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${x.pedidos}</td><td>${x.aprovados}</td><td>${x.quantidade.toLocaleString('pt-BR')}</td><td>${money(x.valor)}</td><td>${money(x.aparelhos||0)}</td></tr>`).join(''):'<tr><td colspan="6"><div class="empty">Sem dados.</div></td></tr>'}</tbody></table></div></div><div class="card section-card"><div class="section-title"><div><h2>Por produto</h2><p>Distribuição operacional dos pedidos.</p></div></div><div class="table-wrap"><table class="table report-summary"><thead><tr><th>Produto</th><th>Pedidos</th><th>Aprovados</th><th>Quantidade</th><th>Valor</th></tr></thead><tbody>${byProduct.length?byProduct.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${x.pedidos}</td><td>${x.aprovados}</td><td>${x.quantidade.toLocaleString('pt-BR')}</td><td>${money(x.valor)}</td></tr>`).join(''):'<tr><td colspan="5"><div class="empty">Sem dados.</div></td></tr>'}</tbody></table></div></div></div><div class="card section-card"><div class="section-title"><div><h2>Clientes e pedidos</h2><p>Detalhamento completo do período selecionado.</p></div><span class="pill">${list.length} registro(s)</span></div><div class="table-wrap"><table class="table report-detail"><thead><tr><th>Data</th><th>Cliente</th><th>CNPJ</th><th>Consultor</th><th>Equipe</th><th>Modalidade</th><th>Produto</th><th>Qtd.</th><th>Valor</th><th>Status</th><th>Nº pedido</th></tr></thead><tbody>${reportRows(list)}</tbody></table></div></div>`;
}
function clearReportFilters(){['rDe','rAte','rConsultor','rEquipe','rStatus','rEntrega','rProduto'].forEach(id=>{const e=document.getElementById(id);if(e)e.value=''});updateReports()}
function xmlEsc(v){return String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function colName(n){let s='';while(n>0){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)}return s}
function sheetXml(rows){const body=rows.map((row,ri)=>`<row r="${ri+1}">${row.map((v,ci)=>{const ref=colName(ci+1)+(ri+1);if(typeof v==='number'&&Number.isFinite(v))return `<c r="${ref}"${ri===0?' s="1"':''}><v>${v}</v></c>`;return `<c r="${ref}" t="inlineStr"${ri===0?' s="1"':''}><is><t>${xmlEsc(v)}</t></is></c>`}).join('')}</row>`).join('');return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData>${body}</sheetData><autoFilter ref="A1:${colName(Math.max(1,rows[0]?.length||1))}${Math.max(1,rows.length)}"/></worksheet>`}
const CRC_TABLE=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=CRC_TABLE[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function u16(n){return [n&255,(n>>>8)&255]} function u32(n){return [n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255]}
function zipStore(files){const enc=new TextEncoder(), parts=[], central=[];let offset=0;const now=new Date(),dosTime=((now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1))&0xffff,dosDate=(((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate())&0xffff;for(const f of files){const name=enc.encode(f.name),data=typeof f.data==='string'?enc.encode(f.data):f.data,crc=crc32(data);const local=new Uint8Array([...u32(0x04034b50),...u16(20),...u16(0),...u16(0),...u16(dosTime),...u16(dosDate),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...name]);parts.push(local,data);const cen=new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),...u16(0),...u16(0),...u16(dosTime),...u16(dosDate),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset),...name]);central.push(cen);offset+=local.length+data.length}const centralSize=central.reduce((a,x)=>a+x.length,0),centralOffset=offset,eocd=new Uint8Array([...u32(0x06054b50),...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(centralSize),...u32(centralOffset),...u16(0)]);return new Blob([...parts,...central,eocd],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
function downloadXlsx(filename,sheets){const sheetEntries=sheets.map((s,i)=>({name:`xl/worksheets/sheet${i+1}.xml`,data:sheetXml(s.rows)}));const contentTypes=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;const rels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;const workbook=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${xmlEsc(s.name.slice(0,31))}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`;const workbookRels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF6F2CFF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs></styleSheet>`;const files=[{name:'[Content_Types].xml',data:contentTypes},{name:'_rels/.rels',data:rels},{name:'xl/workbook.xml',data:workbook},{name:'xl/_rels/workbook.xml.rels',data:workbookRels},{name:'xl/styles.xml',data:styles},...sheetEntries];const blob=zipStore(files),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
function exportReportExcel(kind='detalhado'){const list=reportFiltered();const stamp=new Date().toISOString().slice(0,10);const sellerRows=[['Consultor','Pedidos','Aprovados','Quantidade','Valor Total','Aparelhos'],...sellerFinancialSummary(list).map(x=>[x.name,x.pedidos,x.aprovados,x.quantidade,Number(x.valor||0),Number(x.aparelhos||0)])];const statusRows=[['Status','Pedidos'],...statusOptions().map(st=>[st,list.filter(o=>norm(o.status_pedido)===norm(st)).length])];if(kind==='consultores'||kind==='geral'){downloadXlsx(`Relatorio-BKO-Geral-${stamp}.xlsx`,[{name:'Por Consultor',rows:sellerRows},{name:'Por Status',rows:statusRows}]);return toast('Relatório Excel gerado ✓')}const headers=['Data da Venda','Mês','Tramitação','Vendedor','BKO Responsável','Razão Social','CNPJ','Endereço/Instalação','Cidade','Representante','Contato','Email','Débito Automático?','Quality?','Vencimento','Tipo de Cliente','Produto','Sub Produto','Sub Item','Delta','Outro','Quantidade','Valor Unitário','Valor Contrato','Simulação','Sistema Vivo','Status do Pedido','Cotação','Nº Pedido','Dt. Agendamento','Status de Entrega','Dt. Entrega','Observações','Previsão Comissão','Dt. Conclusão','Obs. Extras','Produto Dashboard 1','Produto Dashboard 2','Item do Pedido','Subir para Dashboard?','Enviado ao Dashboard'];const detailRows=list.flatMap(o=>{const items=commercialItemsFromOrder(o);return(items.length?items:[{}]).map((it,itemIndex)=>{const c=it.dados_cliente||rootStageFallback(o,'cliente'),pd=it.dados_pedido||rootStageFallback(o,'pedido'),en=it.dados_entrega||rootStageFallback(o,'entrega'),fn=it.dados_finalizacao||rootStageFallback(o,'finalizacao');return [isoDate(o.data_venda),o.mes||monthName(o.data_venda),o.tramitacao||'',o.consultor||'',o.bko_responsavel||'',c.razao_social||'',c.cnpj||'',c.endereco_instalacao||'',c.cidade||'',c.representante||'',c.contato||'',c.email||'',it.debito_automatico||o.debito_automatico||'',it.quality||o.quality||'',it.vencimento||o.vencimento||'',it.tipo_cliente||o.tipo_cliente||'',asArray(it.produto).join(', ')||o.produto_planilha||o.modalidade||'',asArray(it.sub_produto).join(', ')||o.sub_produto||o.subproduto||'',asArray(it.sub_item).join(', ')||o.sub_item||'',it.delta||o.delta||'',it.outro||o.outro||'',itemQuantity(it),parseNum(it.valor_unitario??o.valor_unitario??0),parseNum(it.valor_contrato??o.valor_contrato??0),pd.simulacao||'',pd.sistema_vivo||'',pd.status_pedido||'',pd.cotacao||'',pd.numero_pedido||'',en.data_agendamento||'',en.status_entrega||'',en.data_entrega||'',en.observacoes||'',fn.previsao_comissao||'',fn.data_conclusao||'',fn.obs_extras||'',it.dashboard_product||o.dashboard_product||'',it.dashboard_product_2||'',itemIndex+1,it.subir_dashboard===true?'SIM':'NÃO',(o.dashboard_synced_at&&it.subir_dashboard===true)?'SIM':'NÃO']})});const rows=[headers,...detailRows];const productRows=[['Produto','Pedidos','Quantidade','Valor'],...productItemSummary(list).map(x=>[x.name,x.pedidos,x.quantidade,x.valor])];const totalDetalhe=detailRows.reduce((n,row)=>n+parseNum(row[21]),0);const totalItens=operationalItems(list).reduce((n,x)=>n+x.quantity,0);const checkRows=[['Conferência da exportação','Quantidade'],['Unidades em itens comerciais',totalItens],['Unidades nas linhas exportadas',totalDetalhe],['Diferença',totalItens-totalDetalhe],['Pedidos exportados',list.length],['Linhas de produtos exportadas',detailRows.length],['ATENÇÃO','Quantidade é total de unidades, não número de linhas']];downloadXlsx(`Relatorio-BKO-Detalhado-${stamp}.xlsx`,[{name:'Pedidos',rows},{name:'Por Consultor',rows:sellerRows},{name:'Por Status',rows:statusRows},{name:'Por Produto',rows:productRows},{name:'Conferencia',rows:checkRows}]);toast(`Relatório Excel detalhado gerado ✓ (${detailRows.length} linha${detailRows.length===1?'':'s'} de produto)`) }

async function abrirVirada(){
 try{
  const p=await api('/rest/v1/rpc/bko_virada',{method:'POST',body:JSON.stringify({p_confirmar:false})});
  const d=document.createElement('dialog'); d.style.cssText='max-width:480px;width:90%;padding:24px;border:0;border-radius:16px';
  d.innerHTML=`<h2>Virar mês</h2><p>${esc(p.atual.slice(0,7))} → ${esc(p.proximo.slice(0,7))}</p><p>Excluir: <b>${p.excluir}</b> | Manter: <b>${p.manter}</b></p><p>Somente pedidos do mês encerrado serão excluídos. Outros meses serão preservados.</p><p>Tramitações inválidas: ${p.incertos}</p><p>Exclusão definitiva. Exporte e confira a planilha antes de confirmar.</p><button class="btn" id="vmExport">Exportar planilha</button><p><label><input type="checkbox" id="vmCheck" disabled> Conferi e salvei a planilha.</label></p><button class="btn primary" id="vmConfirm" disabled>Confirmar virada</button> <button class="btn" id="vmCancel">Cancelar</button>`;
  document.body.append(d);d.showModal();d.addEventListener('close',()=>d.remove());
  const q=id=>d.querySelector('#'+id);q('vmCancel').onclick=()=>d.close();
  q('vmExport').onclick=()=>{const keys=[...new Set(p.pedidos.flatMap(Object.keys))];downloadXlsx('BKO-antes-virada-'+p.atual+'.xlsx',[{name:'Pedidos',rows:[keys,...p.pedidos.map(o=>keys.map(k=>typeof o[k]==='object'&&o[k]!==null?JSON.stringify(o[k]):o[k]??''))]}]);q('vmCheck').disabled=false;};
  q('vmCheck').onchange=()=>q('vmConfirm').disabled=!q('vmCheck').checked||p.incertos>0;
  q('vmConfirm').onclick=async()=>{if(!confirm('Excluir definitivamente '+p.excluir+' pedidos?'))return;q('vmConfirm').disabled=true;q('vmCancel').disabled=true;try{await api('/rest/v1/rpc/bko_virada',{method:'POST',body:JSON.stringify({p_confirmar:true,p_snapshot:p.snapshot})});d.close();await loadAll();render();toast('Virada concluída');}catch(e){alert(e.message);d.close();}};
 }catch(e){alert(e.message);}
}
boot();
