import { createClient } from '@supabase/supabase-js';
import { inject } from '@vercel/analytics';
import './style.css';

inject();

const env = import.meta.env;
const supabaseUrl = env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || '';
const supabaseKey = env.VITE_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || '';
const apiDefault = env.VITE_API_URL || 'http://api.santagroup.com.br:4030';
const configuredEmailConfirmationRedirect = env.VITE_EMAIL_CONFIRMATION_URL || (env.DEV && env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL) || '';
const emailConfirmationRedirect = configuredEmailConfirmationRedirect && !/(?:localhost|127\.0\.0\.1)/i.test(configuredEmailConfirmationRedirect)
 ? configuredEmailConfirmationRedirect
 : 'https://maltarpgg-git-main-maltav2.vercel.app/';
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const state = { session:null, profile:null, roles:[], userRoles:[], entrants:[], settings:{}, tab:'yesterday', adminTab:'team', search:'', apiStatus:'Aguardando sincronização', emailConfirmation:null };
const $ = (s) => document.querySelector(s);
const esc = (v='') => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateISO = (d) => { const x=new Date(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
const today = () => dateISO(new Date());
const todaySP = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const isTodayVisible = (x) => x.entered_on===todaySP() && !x.today_cleared_at;
const yesterday = () => { const d=new Date(); d.setDate(d.getDate()-1); return dateISO(d); };
const discordId = (v='') => String(v).match(/\d{17,20}/)?.[0] || '';
const hasAdmin = () => state.userRoles.some(x => x.app_roles?.can_admin);
const canView = () => hasAdmin() || state.userRoles.some(x => x.app_roles?.can_view);
const roleColor = (r) => r?.app_roles?.color || '#a1a1aa';

function render() {
  const app=$('#app');
  if (!supabase) { app.innerHTML = `<section class="setup"><div class="brand">MALTA RP <b>INICIANTES RETORNO</b></div><h1>Configure a conexão</h1><p>Adicione <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> nas variáveis de ambiente e publique novamente.</p><p>O arquivo <code>.env.example</code> mostra o formato.</p></section>`; return; }
  if (state.emailConfirmation) { app.innerHTML=emailConfirmationView(); bindEmailConfirmation(); return; }
  if (!state.session) { app.innerHTML=loginView(); bindLogin(); return; }
  if (!canView()) { app.innerHTML=`<section class="setup"><div class="brand">MALTA RP <b>INICIANTES RETORNO</b></div><h1>Acesso aguardando liberação</h1><p>Conta autenticada: ${esc(state.session.user.email || 'Discord')}</p><p>Solicite ao Diretor WallStreet que atribua um cargo à sua conta.</p><button id="logout" class="btn ghost">Sair</button></section>`; $('#logout').onclick=logout; return; }
  app.innerHTML=dashboardView();
  bindDashboard();
}
function loginView() {
 return `<main class="login-wrap"><section class="login-card"><div class="brand">MALTA RP <b>INICIANTES RETORNO</b></div><div class="eyebrow">GESTÃO OPERACIONAL</div><h1>Bem-vindo de volta</h1><p class="muted">Entre para acompanhar os iniciantes e retornos da cidade.</p><form id="emailForm"><input type="email" id="email" placeholder="Seu e-mail" autocomplete="email" aria-label="Seu e-mail" required/><input type="password" id="password" placeholder="Sua senha" autocomplete="current-password" aria-label="Sua senha" required minlength="8"/><input type="password" id="passwordConfirm" placeholder="Confirme a senha" autocomplete="new-password" aria-label="Confirme a senha" minlength="8" hidden/><button class="btn primary" type="submit" id="emailSubmit">Entrar</button></form><button type="button" class="link-btn" id="toggleMode">Não tem conta? <b>Criar conta</b></button><div class="small muted">A autenticação é protegida pelo Supabase.</div><div id="loginMsg" class="message" role="status" aria-live="polite"></div></section></main>`;
}
function emailConfirmationView() {
 const confirmation=state.emailConfirmation;
 const status=confirmation.status;
 const content={
  sent:{eyebrow:'CONFIRMAÇÃO DE CADASTRO',title:'Confira seu e-mail',description:'Enviamos um link seguro para confirmar seu endereço e concluir o cadastro.'},
  verifying:{eyebrow:'VALIDAÇÃO SEGURA',title:'Confirmando seu e-mail',description:'Estamos verificando o link. Isso leva só um instante.'},
  success:{eyebrow:'CADASTRO VALIDADO',title:'E-mail confirmado',description:'Seu endereço foi confirmado. Agora você já pode continuar para o sistema Malta RP.'},
  error:{eyebrow:'LINK NÃO VALIDADO',title:'Este link expirou ou já foi usado',description:'Peça um novo link para confirmar seu cadastro e liberar o acesso.'}
 }[status];
 const canResend=status==='sent'||status==='error';
 const icon=status==='verifying'?'<span class="confirmation-spinner"></span>':status==='success'?'✓':status==='error'?'!':'@';
 return `<main class="email-confirmation-wrap"><section class="email-confirmation-card" aria-labelledby="confirmationTitle"><div class="confirmation-topline"><div class="brand">MALTA RP <b>INICIANTES RETORNO</b></div><span class="confirmation-badge">ACESSO SEGURO</span></div><div class="confirmation-mark ${status==='success'?'is-success':status==='error'?'is-error':''}" aria-hidden="true">${icon}</div><div class="eyebrow">${content.eyebrow}</div><h1 id="confirmationTitle">${content.title}</h1><p class="confirmation-description">${content.description}</p>${confirmation.email?`<div class="confirmation-address"><span>ENDEREÇO DE E-MAIL</span><strong>${esc(confirmation.email)}</strong></div>`:''}${status==='success'?`<div class="confirmation-next"><span>PRÓXIMO PASSO</span><p>Entre no sistema. Se sua conta ainda não tiver um cargo, um administrador precisará liberar o acesso.</p></div><button type="button" class="btn primary confirmation-action" id="confirmationContinue">Continuar para Malta RP</button>`:''}${status==='verifying'?'<p class="confirmation-progress" role="status" aria-live="polite">Validando seu link de confirmação…</p>':''}${canResend?`<form id="confirmationResendForm" class="confirmation-resend"><label for="confirmationEmail">E-mail para confirmação</label><input id="confirmationEmail" type="email" value="${esc(confirmation.email||'')}" autocomplete="email" required/><button type="submit" class="btn primary confirmation-action" id="resendConfirmation">${status==='sent'?'Reenviar link':'Enviar novo link'}</button><button type="button" class="link-btn" id="confirmationBack">Voltar ao acesso</button></form>`:''}<div id="confirmationMsg" class="message" role="status" aria-live="polite">${esc(confirmation.message||'')}</div><p class="confirmation-footnote">Se a mensagem não aparecer, confira também a pasta de spam.</p></section></main>`;
}
function bindEmailConfirmation() {
 $('#confirmationContinue')?.addEventListener('click',()=>{state.emailConfirmation=null;render();});
 $('#confirmationBack')?.addEventListener('click',()=>{state.emailConfirmation=null;render();});
 $('#confirmationResendForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const email=$('#confirmationEmail').value.trim(), button=$('#resendConfirmation');
  button.disabled=true; button.textContent='Enviando…';
  const {error}=await supabase.auth.resend({type:'signup',email,options:{emailRedirectTo:emailConfirmationRedirect}});
  state.emailConfirmation=error
   ?{status:'error',email,message:authErrorMessage(error,'resend')}
   :{status:'sent',email,message:'Enviamos um novo link. Confira sua caixa de entrada.'};
  render();
 });
}
function authErrorMessage(error,context) {
 if(context==='login'&&error?.code==='email_not_confirmed')return 'Confirme seu e-mail pelo link enviado antes de entrar.';
 if(error?.status===429||error?.code==='over_email_send_rate_limit')return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.';
 if(context==='resend')return 'Não foi possível reenviar agora. Confira o endereço e tente novamente em alguns minutos.';
 if(context==='signup')return 'Não foi possível concluir o cadastro agora. Confira os dados e tente novamente.';
 if(error?.code==='invalid_credentials'||error?.code==='invalid_login_credentials'||error?.status===400)return 'E-mail ou senha inválidos.';
 return 'Não foi possível concluir o acesso agora. Tente novamente.';
}
function bindLogin() {
 let signupMode=false;
 const msg=$('#loginMsg'), confirmInput=$('#passwordConfirm');
 $('#toggleMode').onclick=()=>{
  signupMode=!signupMode;
  confirmInput.hidden=!signupMode; confirmInput.required=signupMode; confirmInput.value='';
  $('#password').autocomplete=signupMode?'new-password':'current-password';
  $('.login-card h1').textContent=signupMode?'Criar conta':'Bem-vindo de volta';
  $('.login-card h1 + .muted').textContent=signupMode?'Cadastre seu e-mail para acessar o sistema. Um administrador libera seu cargo depois.':'Entre para acompanhar os iniciantes e retornos da cidade.';
  $('#emailSubmit').textContent=signupMode?'Criar conta':'Entrar';
  $('#toggleMode').innerHTML=signupMode?'Já tem conta? <b>Entrar</b>':'Não tem conta? <b>Criar conta</b>';
  msg.textContent='';
 };
 $('#emailForm').onsubmit=async e=>{
  e.preventDefault();
  const email=$('#email').value.trim(), password=$('#password').value, submit=$('#emailSubmit');
  if(signupMode && password!==confirmInput.value){msg.textContent='As senhas não coincidem.';return;}
  submit.disabled=true; msg.textContent='';
  try{
   if(signupMode){
    const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:emailConfirmationRedirect}});
    if(error)msg.textContent=authErrorMessage(error,'signup');
    else if(!data.session){state.emailConfirmation={status:'sent',email};render();}
    else{state.session=data.session;state.emailConfirmation={status:'success',email};render();}
   } else {
    const {error}=await supabase.auth.signInWithPassword({email,password});
    msg.textContent=error?authErrorMessage(error,'login'):'Login realizado.';
   }
  } finally { submit.disabled=false; }
 };
}
async function logout(){await supabase.auth.signOut(); state.session=null;state.userRoles=[];render();}
function dashboardView() {
 const admin=hasAdmin(), records=filteredRecords();
 const msg=state.settings.return_message || {text:'',active:false};
 return `<div class="shell"><header class="topbar"><div class="brand compact">MALTA RP <b>INICIANTES RETORNO</b></div><div class="top-actions"><span class="live"><i></i> SISTEMA ONLINE</span><span class="user">${esc(state.session.user.email || state.session.user.user_metadata?.full_name || 'Equipe')}</span>${admin?'<button id="adminOpen" class="btn tiny red">Administração</button>':''}<button id="logout" class="btn tiny ghost">Sair</button></div></header>
 <main class="content"><div class="page-head"><div><div class="eyebrow">PAINEL DE ACOMPANHAMENTO</div><h1>Iniciantes do Dia</h1><p class="muted">Quem completou o login e não retornou no dia seguinte.</p></div><div class="head-right"><span class="sync"><i></i>${esc(state.apiStatus)}</span><button id="sync" class="btn ghost tiny">↻ Atualizar</button></div></div>
 ${msg.active && msg.text?`<div class="return-banner"><strong>MALTA RP <span>INICIANTES RETORNO</span></strong><p>${esc(msg.text)}</p></div>`:''}
 <nav class="tabs"><button data-tab="today" class="${state.tab==='today'?'active':''}">Entraram hoje <b>${state.entrants.filter(isTodayVisible).length}</b></button><button data-tab="yesterday" class="${state.tab==='yesterday'?'active':''}">Entraram ontem <b>${state.entrants.filter(x=>x.entered_on===yesterday()&&!x.returned_next_day).length}</b></button><button data-tab="returned" class="${state.tab==='returned'?'active':''}">Retenção da virada</button><button data-tab="all" class="${state.tab==='all'?'active':''}">Histórico</button></nav>
 <section class="toolbar"><input id="search" placeholder="⌕ Buscar por ID, nome ou Discord" value="${esc(state.search)}"/><span class="result-count">${records.length} registro(s)</span>${admin&&state.tab==='today'?`<button id="clearTodayOpen" class="btn tiny red clear-today" ${records.length?'':'disabled'}>LIMPAR ENTRARAM HOJE</button>`:''}</section>
 <section class="table-card"><div class="table-scroll"><table><thead><tr><th>ID</th><th>Nome</th><th>Cidade</th><th>Primeiro acesso</th><th>Último logout</th><th>Tempo jogado ontem</th><th>Dia seguinte</th><th>Spawn</th><th>Organização</th><th>Ações</th></tr></thead><tbody>${records.map(rowView).join('') || `<tr><td colspan="10" class="empty">Nenhum registro encontrado para este filtro.</td></tr>`}</tbody></table></div></section>
 <div class="footnote">Dados atualizados ${new Date().toLocaleString('pt-BR')} · Acesso restrito à equipe autorizada.</div></main>
 ${admin?adminView():''}${admin?clearTodayModal():''}</div>`;
}
function filteredRecords(){
 let a=[...state.entrants].sort((x,y)=>(y.first_access||'').localeCompare(x.first_access||''));
 if(state.tab==='today') a=a.filter(isTodayVisible);
 if(state.tab==='yesterday') a=a.filter(x=>x.entered_on===yesterday()&&!x.returned_next_day);
 if(state.tab==='returned') a=a.filter(x=>x.returned_next_day);
 const q=state.search.toLowerCase().trim(); if(q) a=a.filter(x=>[x.player_name,x.player_id,x.discord_id,x.organization].join(' ').toLowerCase().includes(q));
 return a;
}
function rowView(x){
 const did=discordId(x.discord_id);
 return `<tr><td class="mono">${esc(x.player_id||'—')}</td><td class="name">${esc(x.player_name)}</td><td>${esc(x.city||'Malta')}</td><td class="mono">${fmt(x.first_access)}</td><td class="mono">${fmt(x.last_logout)}</td><td>${esc(x.played_yesterday||'—')}</td><td><span class="status ${x.returned_next_day?'good':'bad'}">${x.returned_next_day?'Retornou':'Não voltou no dia seguinte'}</span></td><td>${esc(x.spawn||'—')}</td><td>${esc(x.organization||'Sem organização')}</td><td><div class="actions"><button class="icon-btn" title="Copiar Discord" data-copy="${esc(x.discord_id||'')}">▢</button>${did?`<a class="icon-btn" title="Abrir perfil Discord" target="_blank" rel="noopener" href="https://discord.com/users/${did}">◉</a>`:'<span class="icon-btn disabled">◉</span>'}</div></td></tr>`;
}
function fmt(v){if(!v)return '—';const d=new Date(v);return isNaN(d)?esc(v):d.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});}
function adminView(){
 const roles=state.roles;
 return `<div class="modal-backdrop hidden" id="adminModal"><section class="admin-panel"><div class="admin-head"><div><div class="eyebrow">CONTROLE TOTAL</div><h2>Painel administrativo</h2></div><button id="adminClose" class="icon-btn">✕</button></div><nav class="admin-tabs"><button data-atab="team" class="${state.adminTab==='team'?'active':''}">Equipe e cargos</button><button data-atab="manual" class="${state.adminTab==='manual'?'active':''}">Lançamento manual</button><button data-atab="message" class="${state.adminTab==='message'?'active':''}">Mensagem principal</button><button data-atab="api" class="${state.adminTab==='api'?'active':''}">Integração API</button></nav><div class="admin-body">${adminContent(roles)}</div></section></div>`;
}
function adminContent(roles){
 if(state.adminTab==='team') return `<div class="admin-grid"><section class="subcard"><h3>Cargos do sistema</h3><div class="role-list">${roles.map(r=>`<div class="role-line"><span class="dot" style="background:${esc(r.color)}"></span><b>${esc(r.name)}</b><small>${r.can_admin?'Administrador':'Visualização'}</small><input type="color" data-role-color="${r.id}" value="${esc(r.color)}"/><button class="btn tiny ghost" data-role-edit="${r.id}">Editar</button></div>`).join('')}</div><form id="roleForm" class="stack"><h4>Criar cargo</h4><input id="roleName" placeholder="Nome do novo cargo" required/><label class="check"><input id="roleAdmin" type="checkbox"/> Permissão de administrador</label><label class="check"><input id="roleView" type="checkbox" checked/> Pode visualizar o sistema</label><button class="btn primary">Criar cargo</button></form></section><section class="subcard"><h3>Atribuir cargo a usuário</h3><form id="assignForm" class="stack"><input id="assignEmail" type="email" placeholder="E-mail da conta cadastrada" required/><select id="assignRole">${roles.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select><button class="btn primary">Atribuir cargo</button></form><p class="muted small">O usuário precisa entrar ao menos uma vez para aparecer no Auth do Supabase. A atribuição é feita pelo e-mail da conta.</p></section></div>`;
 if(state.adminTab==='manual') return `<section class="subcard"><h3>Adicionar iniciante manualmente</h3><form id="manualForm" class="form-grid"><label>Nome<input id="mName" required/></label><label>ID do jogador<input id="mId"/></label><label>Discord (ID ou &lt;@ID&gt;)<input id="mDiscord" placeholder="1274828933556338710"/></label><label>Cidade<input id="mCity" value="Malta"/></label><button class="btn primary">Salvar registro</button></form></section>`;
 if(state.adminTab==='message') {const m=state.settings.return_message||{};return `<section class="subcard"><h3>Mensagem exibida na tela principal</h3><form id="messageForm" class="stack"><label>Mensagem<textarea id="returnText" rows="5">${esc(m.text||'')}</textarea></label><label class="check"><input id="messageActive" type="checkbox" ${m.active?'checked':''}/> Exibir mensagem</label><button class="btn primary">Salvar mensagem</button></form></section>`;}
 return `<section class="subcard"><h3>Conexão com Santa Group</h3><p class="muted">Endpoint atual: <code>${esc(state.settings.api_config?.url||apiDefault)}</code></p><form id="apiForm" class="stack"><label>URL da API<input id="apiUrl" value="${esc(state.settings.api_config?.url||apiDefault)}"/></label><button class="btn primary">Salvar endpoint</button></form><div class="api-help"><b>Status:</b> ${esc(state.apiStatus)}<p>Se o navegador bloquear HTTP/CORS ou a API retornar um formato diferente, use Lançamento manual. Para integração completa será necessário conhecer o JSON e a autenticação da API.</p><button id="apiSync" class="btn ghost">Testar e sincronizar agora</button></div></section>`;
}
function bindDashboard(){
 $('#logout').onclick=logout; $('#sync').onclick=loadData;
 $('#adminOpen')?.addEventListener('click',()=>$('#adminModal').classList.remove('hidden'));
 $('#adminClose')?.addEventListener('click',()=>$('#adminModal').classList.add('hidden'));
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.tab;render();});
 $('#search').oninput=e=>{state.search=e.target.value;const body=document.querySelector('tbody');body.innerHTML=filteredRecords().map(rowView).join('')||'<tr><td colspan="10" class="empty">Nenhum registro encontrado.</td></tr>';bindRowActions();};
 bindRowActions();
 bindClearToday();
 document.querySelectorAll('[data-atab]').forEach(b=>b.onclick=()=>{state.adminTab=b.dataset.atab;render();$('#adminModal').classList.remove('hidden');});
 bindAdmin();
}
function clearTodayModal(){
 return `<div class="modal-backdrop hidden" id="clearTodayModal" role="dialog" aria-modal="true" aria-labelledby="clearTodayTitle"><section class="confirm-panel"><div class="eyebrow">AÇÃO ADMINISTRATIVA</div><h2 id="clearTodayTitle">Limpar Entraram hoje</h2><p>Deseja realmente limpar os registros exibidos em Entraram hoje?</p><p class="muted small">Nenhum registro será excluído. Eles continuarão disponíveis na aba Histórico e a operação ficará registrada com seu usuário, data e hora (America/Sao_Paulo).</p><div id="clearTodayMsg" class="message" role="status"></div><div class="confirm-actions"><button id="clearTodayCancel" class="btn tiny ghost">Cancelar</button><button id="clearTodayConfirm" class="btn tiny red">Confirmar limpeza</button></div></section></div>`;
}
function bindClearToday(){
 const modal=$('#clearTodayModal'); if(!modal) return;
 const close=()=>modal.classList.add('hidden');
 $('#clearTodayOpen')?.addEventListener('click',()=>{$('#clearTodayMsg').textContent='';modal.classList.remove('hidden');$('#clearTodayCancel').focus();});
 $('#clearTodayCancel').onclick=close;
 modal.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 $('#clearTodayConfirm').onclick=async()=>{
  const btn=$('#clearTodayConfirm'); btn.disabled=true; btn.textContent='Limpando…';
  const {data,error}=await supabase.rpc('admin_clear_today');
  if(error){btn.disabled=false;btn.textContent='Confirmar limpeza';$('#clearTodayMsg').textContent='Não foi possível limpar: '+error.message;return;}
  const r=Array.isArray(data)?data[0]:data;
  state.apiStatus=`Entraram hoje limpo · ${r?.records_count??0} registro(s) arquivado(s)`;
  await loadData(false);
 };
}
function bindRowActions(){document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{const d=discordId(b.dataset.copy);if(d){await navigator.clipboard.writeText(`<@${d}>`);b.textContent='✓';}});}
function bindAdmin(){
 $('#roleForm')?.addEventListener('submit',async e=>{e.preventDefault();const {error}=await supabase.from('app_roles').insert({name:$('#roleName').value,color:'#ef4444',can_admin:$('#roleAdmin').checked,can_view:$('#roleView').checked});if(error)alert(error.message);else await reloadAndRender(true);});
 document.querySelectorAll('[data-role-color]').forEach(i=>i.onchange=async()=>{const {error}=await supabase.from('app_roles').update({color:i.value}).eq('id',i.dataset.roleColor);if(error)alert(error.message);else await reloadAndRender(true);});
 document.querySelectorAll('[data-role-edit]').forEach(b=>b.onclick=async()=>{const r=state.roles.find(x=>x.id===b.dataset.roleEdit);const name=prompt('Nome do cargo:',r.name);if(name===null)return;const admin=confirm('Este cargo terá permissão administrativa completa?');const {error}=await supabase.from('app_roles').update({name,can_admin:admin,can_view:true}).eq('id',r.id);if(error)alert(error.message);else await reloadAndRender(true);});
 $('#assignForm')?.addEventListener('submit',async e=>{e.preventDefault();const email=$('#assignEmail').value.trim();const {data,error}=await supabase.rpc('admin_assign_role_by_email',{target_email:email,target_role_id:$('#assignRole').value});if(error)alert('Não foi possível atribuir. Execute o SQL adicional do README para habilitar atribuição por e-mail. '+error.message);else alert('Cargo atribuído.');});
 $('#manualForm')?.addEventListener('submit',async e=>{e.preventDefault();const val=id=>$('#'+id).value;const payload={player_name:val('mName'),player_id:val('mId'),discord_id:discordId(val('mDiscord')),city:val('mCity')||'Malta',entered_on:today(),returned_next_day:false,source:'manual',created_by:state.session.user.id};const {error}=await supabase.from('entrants').insert(payload);if(error)alert(error.message);else{alert('Registro salvo.');await reloadAndRender(true);}});
 $('#messageForm')?.addEventListener('submit',async e=>{e.preventDefault();const value={text:$('#returnText').value,active:$('#messageActive').checked};const {error}=await supabase.from('app_settings').upsert({key:'return_message',value,updated_by:state.session.user.id});if(error)alert(error.message);else{alert('Mensagem salva.');await reloadAndRender(true);}});
 $('#apiForm')?.addEventListener('submit',async e=>{e.preventDefault();const value={url:$('#apiUrl').value.trim()};const {error}=await supabase.from('app_settings').upsert({key:'api_config',value,updated_by:state.session.user.id});if(error)alert(error.message);else{alert('Endpoint salvo.');await reloadAndRender(true);}});
 $('#apiSync')?.addEventListener('click',syncApi);
}
async function reloadAndRender(keepModal=false){const show=keepModal;await loadData(false);render();if(show)$('#adminModal')?.classList.remove('hidden');}
async function loadData(showLoading=true){
 if(showLoading)state.apiStatus='Atualizando…';
 const [roles,ur,entrants,settings]=await Promise.all([
  supabase.from('app_roles').select('*').order('name'),
  supabase.from('user_roles').select('user_id,role_id,app_roles(*)').eq('user_id',state.session.user.id),
  supabase.from('entrants').select('*').order('entered_on',{ascending:false}).limit(1000),
  supabase.from('app_settings').select('*')
 ]);
 if(roles.error||ur.error||entrants.error||settings.error){console.error(roles.error,ur.error,entrants.error,settings.error);state.apiStatus='Erro ao carregar dados';}
 state.roles=roles.data||[];state.userRoles=ur.data||[];state.entrants=entrants.data||[];
 state.settings=Object.fromEntries((settings.data||[]).map(x=>[x.key,x.value]));
 render();
}
async function syncApi(){
 state.apiStatus='Consultando API…';render();const url=state.settings.api_config?.url||apiDefault;
 try{
  const res=await fetch(url,{headers:{'Accept':'application/json'}});
  if(!res.ok)throw new Error(`HTTP ${res.status}`);
  const raw=await res.json();let arr=Array.isArray(raw)?raw:(raw.data||raw.players||raw.users||raw.result||raw.results);
  if(!Array.isArray(arr))throw new Error('Formato JSON não reconhecido.'); 
  const mapped=arr.map(x=>({
   player_name:String(x.player_name??x.name??x.nome??x.username??'').trim(),
   player_id:String(x.player_id??x.id??x.user_id??x.passport??''),
   discord_id:discordId(x.discord_id??x.discord??x.discordId??''),
   city:x.city??x.cidade??'Malta',
   first_access:x.first_access??x.firstAccess??x.primeiro_acesso??x.joined_at??null,
   last_logout:x.last_logout??x.lastLogout??x.ultimo_logout??null,
   played_yesterday:x.played_yesterday??x.tempo_jogado??x.playtime??'',
   spawn:x.spawn??x.last_spawn??'',
   organization:x.organization??x.organizacao??x.org??'',
   entered_on:String(x.entered_on??x.date??yesterday()).slice(0,10),
   returned_next_day:Boolean(x.returned_next_day??x.returned??x.voltou??false),
   source:'api'
  })).filter(x=>x.player_name);
  if(!mapped.length)throw new Error('A resposta não contém registros com nome reconhecido.');
  const {error}=await supabase.from('entrants').upsert(mapped,{onConflict:'player_id,entered_on'});
  if(error)throw error;
  state.apiStatus=`API consultada · ${mapped.length} registro(s) processado(s)`;
  await loadData();
 }catch(e){state.apiStatus=`API indisponível: ${e.message}. Use lançamento manual.`;render();alert(state.apiStatus);}
}
function authCallbackParams(){
 const params=new URLSearchParams(location.search);
 const hashParams=new URLSearchParams(location.hash.slice(1));
 for(const [key,value] of hashParams.entries())params.set(key,value);
 return params;
}
function isEmailConfirmationCallback(params){
 return location.pathname.replace(/\/+$/,'')==='/auth/confirm'||['access_token','code','token_hash','error','error_code','error_description'].some(key=>params.has(key));
}
function clearAuthCallbackUrl(){history.replaceState({},document.title,'/');}
async function init(){
 if(!supabase){render();return;}
 const callbackParams=authCallbackParams();
 const isCallback=isEmailConfirmationCallback(callbackParams);
 if(isCallback){state.emailConfirmation={status:'verifying'};render();}
 const {data,error}=await supabase.auth.getSession();
 const session=data?.session||null;
 let verifiedUser=null, userError=null;
 if(isCallback&&session){const result=await supabase.auth.getUser();verifiedUser=result.data?.user||null;userError=result.error;}
 state.session=verifiedUser?{...session,user:verifiedUser}:session;
 supabase.auth.onAuthStateChange((event,nextSession)=>{
  state.session=nextSession;
  if(event==='SIGNED_IN'&&state.emailConfirmation?.status==='verifying'&&nextSession){
   state.emailConfirmation={status:'success',email:nextSession.user?.email||''};
   clearAuthCallbackUrl();
  }
  setTimeout(async()=>{
   if(state.emailConfirmation)render();
   else if(nextSession)await loadData();
   else render();
  },0);
 });
 if(isCallback){
  const isConfirmed=Boolean(verifiedUser?.email_confirmed_at||verifiedUser?.confirmed_at);
  state.emailConfirmation=callbackParams.has('error')||callbackParams.has('error_code')||callbackParams.has('error_description')||Boolean(error)||Boolean(userError)||!isConfirmed
   ?{status:'error'}
   :{status:'success',email:verifiedUser.email||session.user?.email||''};
  clearAuthCallbackUrl();
  render();
  return;
 }
 if(session)await loadData();else render();
}
init();
