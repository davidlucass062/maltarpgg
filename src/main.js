import { createClient } from '@supabase/supabase-js';
import { inject } from '@vercel/analytics';
import { bindApiDashboard, destroyApiCharts, renderApiDashboard } from './api-dashboard.js';
import './style.css';

inject();

const env = import.meta.env;
const supabaseUrl = env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || '';
const supabaseKey = env.VITE_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || '';
const apiDefault = env.VITE_API_URL || 'http://api.santagroup.com.br:4030';
const emailConfirmationRedirect = env.DEV && env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL
 ? env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL
 : env.VITE_EMAIL_CONFIRMATION_URL || `${window.location.origin}/auth/confirm`;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, {
 auth:{detectSessionInUrl:true, persistSession:true, autoRefreshToken:true}
}) : null;
const resendCooldownMs = 60_000;
let resendCountdown;

const API_DASHBOARD_QUERIES=[
 {key:'accounts_created_per_day',label:'Contas criadas'},
 {key:'bans_per_day_by_tag',label:'Banimentos por tag'},
 {key:'recruitment_per_day',label:'Recrutamento'},
 {key:'whitelists_per_day',label:'Whitelists'},
 {key:'health',label:'Saúde da API'},
 {key:'queries',label:'Catálogo de consultas'},
 {key:'cache/status',label:'Status do cache'},
];
const state = { session:null, authVerified:false, authMessage:'', profile:null, roles:[], userRoles:[], entrants:[], settings:{}, tab:'yesterday', adminTab:'team', search:'', apiStatus:'Aguardando sincronização', emailConfirmation:null, manualMessage:'', manualMessageType:'', page:'entrants', apiDashboard:{range:'last7d',metrics:{},errors:{},loading:false,loadedAt:null,selectedQuery:'accounts_created_per_day'} };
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
  if(!state.emailConfirmation)clearInterval(resendCountdown);
  if (!supabase) { app.innerHTML = `<section class="setup"><div class="brand">MALTA RP <b>INICIANTES RETORNO</b></div><h1>Configure a conexão</h1><p>Adicione <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> nas variáveis de ambiente e publique novamente.</p><p>O arquivo <code>.env.example</code> mostra o formato.</p></section>`; return; }
  if (state.emailConfirmation) { app.innerHTML=emailConfirmationView(); bindEmailConfirmation(); return; }
  if (!state.session) { app.innerHTML=loginView(); bindLogin(); return; }
  if (!state.authVerified || (state.session.user.email && !isEmailConfirmed(state.session.user))) {
   state.emailConfirmation={status:'sent',email:state.session.user.email||''};
   app.innerHTML=emailConfirmationView(); bindEmailConfirmation(); return;
  }
  if (!canView()) { app.innerHTML=`<section class="setup"><div class="brand">MALTA RP <b>INICIANTES RETORNO</b></div><h1>Acesso aguardando liberação</h1><p>Conta autenticada: ${esc(state.session.user.email || 'Discord')}</p><p>Solicite ao Diretor WallStreet que atribua um cargo à sua conta.</p><button id="logout" class="btn ghost">Sair</button></section>`; $('#logout').onclick=logout; return; }
  app.innerHTML=dashboardView();
  bindDashboard();
}
function loginView() {
 return `<main class="auth-screen"><section class="auth-card" aria-labelledby="authTitle"><header class="auth-header"><div class="auth-brand"><span class="auth-brand-mark" aria-hidden="true">M</span><span class="auth-brand-name">MALTA RP<small>INICIANTES RETORNO</small></span></div><span class="auth-secure"><i aria-hidden="true"></i> ÁREA RESTRITA</span></header><div class="auth-intro"><div class="auth-kicker">GESTÃO OPERACIONAL</div><h1 id="authTitle">Bem-vindo de volta</h1><p class="muted">Entre para acompanhar os iniciantes e retornos da cidade.</p></div><form id="emailForm" class="auth-form"><label for="email">E-mail</label><input type="email" id="email" placeholder="voce@exemplo.com" autocomplete="email" required/><label for="password">Senha</label><input type="password" id="password" placeholder="Sua senha" autocomplete="current-password" required minlength="8"/><label for="passwordConfirm" id="passwordConfirmLabel" hidden>Confirme sua senha</label><input type="password" id="passwordConfirm" placeholder="Confirme sua senha" autocomplete="new-password" minlength="8" hidden/><button class="btn primary auth-submit" type="submit" id="emailSubmit">Entrar</button></form><button type="button" class="auth-toggle" id="toggleMode">Não tem conta? <b>Criar conta</b></button><p class="auth-footnote">Autenticação protegida pelo Supabase</p><div id="loginMsg" class="auth-message" role="status" aria-live="polite">${esc(state.authMessage)}</div></section></main>`;
}
function emailConfirmationView() {
 const confirmation=state.emailConfirmation;
 const status=confirmation.status;
 const content={
  sent:{eyebrow:'CONFIRMAÇÃO DE CADASTRO',title:'Confirme seu e-mail',description:'Enviamos um link seguro para confirmar seu endereço e liberar o acesso.'},
  verifying:{eyebrow:'VALIDAÇÃO SEGURA',title:'Confirmando seu e-mail',description:'Estamos validando a resposta do Supabase. Isso leva só um instante.'},
  success:{eyebrow:'CADASTRO VALIDADO',title:'E-mail confirmado!',description:'Seu endereço foi confirmado pelo Supabase. Você já pode continuar para o painel.'},
  expired:{eyebrow:'LINK EXPIRADO',title:'Link expirado',description:'Este link expirou ou já foi utilizado. Solicite um novo para confirmar seu endereço.'},
  error:{eyebrow:'NÃO FOI POSSÍVEL CONFIRMAR',title:'A confirmação não foi concluída',description:'O Supabase não validou este link. Você pode solicitar outro ou voltar ao login.'}
 }[status]||{eyebrow:'CONFIRMAÇÃO DE CADASTRO',title:'Confirme seu e-mail',description:'Verifique sua caixa de entrada para concluir o cadastro.'};
 const canResend=['sent','expired','error'].includes(status);
 const remainingSeconds=Math.max(0,Math.ceil(((confirmation.retryAt||0)-Date.now())/1000));
 const icon=status==='verifying'?'<span class="confirmation-spinner"></span>':status==='success'?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg>':status==='expired'||status==='error'?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5m0 3h.01M10.3 3.9 2.8 17a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3l-7.5-13.1a2 2 0 0 0-3.4 0Z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
 const markClass=status==='success'?'is-success':status==='expired'||status==='error'?'is-error':'';
 return `<main class="auth-screen"><section class="auth-card confirmation-card" aria-labelledby="confirmationTitle"><header class="auth-header"><div class="auth-brand"><span class="auth-brand-mark" aria-hidden="true">M</span><span class="auth-brand-name">MALTA RP<small>INICIANTES RETORNO</small></span></div><span class="auth-secure"><i aria-hidden="true"></i> ACESSO PROTEGIDO</span></header><div class="confirmation-mark auth-state-mark ${markClass}" aria-hidden="true">${icon}</div><div class="auth-kicker">${content.eyebrow}</div><h1 id="confirmationTitle">${content.title}</h1><p class="confirmation-description">${content.description}</p>${confirmation.email?`<div class="confirmation-address"><span>ENDEREÇO DE E-MAIL</span><strong>${esc(confirmation.email)}</strong></div>`:''}${status==='success'?`<div class="confirmation-next"><span>PRÓXIMO PASSO</span><p>Entre no painel. Se sua conta ainda não tiver um cargo, um administrador precisará liberar o acesso.</p></div><button type="button" class="btn primary confirmation-action" id="confirmationContinue">Continuar para o painel</button>`:''}${status==='verifying'?'<p class="confirmation-progress" role="status" aria-live="polite">Validando seu link de confirmação…</p>':''}${canResend?`<form id="confirmationResendForm" class="auth-form confirmation-resend"><label for="confirmationEmail">E-mail para confirmação</label><input id="confirmationEmail" type="email" value="${esc(confirmation.email||'')}" autocomplete="email" required/><button type="submit" class="btn primary confirmation-action" id="resendConfirmation" ${remainingSeconds?'disabled':''}>${remainingSeconds?`Reenviar em ${remainingSeconds}s`:status==='sent'?'Reenviar confirmação':'Solicitar novo link'}</button><button type="button" class="auth-toggle confirmation-back" id="confirmationBack">Voltar ao login</button></form>`:''}<div id="confirmationMsg" class="auth-message" role="status" aria-live="polite">${esc(confirmation.message||'')}</div><p class="auth-footnote confirmation-footnote">Se não encontrar a mensagem, confira também a pasta de spam.</p></section></main>`;
}
function bindEmailConfirmation() {
 clearInterval(resendCountdown);
 $('#confirmationContinue')?.addEventListener('click',()=>{state.emailConfirmation=null;render();});
 $('#confirmationBack')?.addEventListener('click',async()=>{
  if(state.session&&!state.authVerified)await supabase.auth.signOut();
  state.session=null;state.authVerified=false;state.userRoles=[];state.emailConfirmation=null;render();
 });
 const resendButton=$('#resendConfirmation');
 if(resendButton&&state.emailConfirmation.retryAt){
  resendCountdown=setInterval(()=>{
   if(!state.emailConfirmation){clearInterval(resendCountdown);return;}
   const remaining=Math.max(0,Math.ceil((state.emailConfirmation.retryAt-Date.now())/1000));
   resendButton.disabled=remaining>0;
   resendButton.textContent=remaining?`Reenviar em ${remaining}s`:state.emailConfirmation.status==='sent'?'Reenviar confirmação':'Solicitar novo link';
   if(!remaining)clearInterval(resendCountdown);
  },1000);
 }
 $('#confirmationResendForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const email=$('#confirmationEmail').value.trim(), button=$('#resendConfirmation');
  if(!email||button.disabled)return;
  button.disabled=true; button.textContent='Enviando…';
  try{
   const {error}=await supabase.auth.resend({type:'signup',email,options:{emailRedirectTo:emailConfirmationRedirect}});
   state.emailConfirmation=error
    ?{status:'error',email,message:authErrorMessage(error,'resend'),retryAt:Date.now()+resendCooldownMs}
    :{status:'sent',email,message:'Se houver um cadastro pendente para este endereço, um novo link será enviado.',retryAt:Date.now()+resendCooldownMs};
  }catch{
   state.emailConfirmation={status:'error',email,message:'Não foi possível conectar ao serviço de autenticação. Tente novamente em instantes.',retryAt:Date.now()+resendCooldownMs};
  }
  render();
 });
}
function authErrorMessage(error,context) {
 const code=error?.code||error?.name||'';
 if(code==='email_not_confirmed')return 'Confirme seu e-mail pelo link enviado antes de entrar.';
 if(error?.status===429||code==='over_email_send_rate_limit'||code==='too_many_requests')return 'Muitas tentativas em pouco tempo. Aguarde antes de tentar novamente.';
 if(code==='weak_password'||code==='password_too_short')return 'Escolha uma senha mais forte e tente novamente.';
 if(code==='email_address_invalid')return 'Confira se o endereço de e-mail está correto.';
 if(context==='resend')return 'Não foi possível reenviar agora. Aguarde um pouco, confira o endereço e tente novamente.';
 if(code==='invalid_credentials'||code==='invalid_login_credentials')return 'E-mail ou senha inválidos.';
 if(context==='signup')return 'Não foi possível concluir o cadastro. Confira os dados e tente novamente.';
 return 'Não foi possível concluir o acesso agora. Tente novamente.';
}
let sessionActivation;
function isEmailConfirmed(user){return Boolean(user?.email_confirmed_at||user?.confirmed_at);}
async function acceptSession(session){
 if(state.authVerified&&state.session?.access_token===session?.access_token)return true;
 if(sessionActivation)return sessionActivation;
 sessionActivation=(async()=>{
  const {data,error}=await supabase.auth.getUser();
  if(error||!data?.user){state.session=null;state.authVerified=false;state.userRoles=[];state.authMessage='Não foi possível validar sua sessão com o Supabase. Entre novamente.';render();return false;}
  const user=data.user;
  state.session={...session,user};
  if(user.email&&!isEmailConfirmed(user)){
   state.authVerified=false;
   state.emailConfirmation={status:'sent',email:user.email,retryAt:Date.now()+resendCooldownMs,message:'Confirme seu endereço antes de acessar o painel.'};
   render();
   return false;
  }
  state.authVerified=true;state.authMessage='';
  if(state.emailConfirmation?.status==='verifying')state.emailConfirmation={status:'success',email:user.email||''};
  else state.emailConfirmation=null;
  await loadData();
  return true;
 })();
 try{return await sessionActivation;}finally{sessionActivation=null;}
}
function bindLogin() {
 let signupMode=false;
 const msg=$('#loginMsg'), confirmInput=$('#passwordConfirm');
 $('#toggleMode').onclick=()=>{
  signupMode=!signupMode;
  confirmInput.hidden=!signupMode; confirmInput.required=signupMode; confirmInput.value='';
  $('#passwordConfirmLabel').hidden=!signupMode;
  $('#password').autocomplete=signupMode?'new-password':'current-password';
  $('.auth-card h1').textContent=signupMode?'Criar conta':'Bem-vindo de volta';
  $('.auth-intro h1 + .muted').textContent=signupMode?'Cadastre seu e-mail para acessar o sistema. Um administrador libera seu cargo depois.':'Entre para acompanhar os iniciantes e retornos da cidade.';
  $('#emailSubmit').textContent=signupMode?'Criar conta':'Entrar';
  $('#toggleMode').innerHTML=signupMode?'Já tem conta? <b>Entrar</b>':'Não tem conta? <b>Criar conta</b>';
  msg.textContent='';state.authMessage='';
 };
 $('#emailForm').onsubmit=async e=>{
  e.preventDefault();
  const email=$('#email').value.trim(), password=$('#password').value, submit=$('#emailSubmit');
  if(signupMode && password!==confirmInput.value){msg.textContent='As senhas não coincidem.';return;}
  const toggle=$('#toggleMode');
  submit.disabled=true;toggle.disabled=true;submit.textContent=signupMode?'Criando conta…':'Entrando…';msg.textContent='';state.authMessage='';
  try{
   if(signupMode){
    const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:emailConfirmationRedirect}});
    if(error)msg.textContent=authErrorMessage(error,'signup');
    else if(!data.session){state.emailConfirmation={status:'sent',email,retryAt:Date.now()+resendCooldownMs,message:'Se o endereço puder receber confirmações, enviaremos um link para concluir o cadastro.'};render();}
    else await acceptSession(data.session);
   } else {
    const {data,error}=await supabase.auth.signInWithPassword({email,password});
    if(error?.code==='email_not_confirmed'){
     state.emailConfirmation={status:'sent',email,retryAt:Date.now()+resendCooldownMs,message:authErrorMessage(error,'login')};render();
    } else if(error)msg.textContent=authErrorMessage(error,'login');
    else if(data?.session)await acceptSession(data.session);
    else msg.textContent='Não foi possível estabelecer uma sessão. Tente novamente.';
   }
  }catch{
   msg.textContent='Não foi possível conectar ao serviço de autenticação. Tente novamente.';
  }finally{if(submit.isConnected){submit.disabled=false;submit.textContent=signupMode?'Criar conta':'Entrar';}if(toggle.isConnected)toggle.disabled=false;}
 };
}
async function logout(){await supabase.auth.signOut(); state.session=null;state.authVerified=false;state.authMessage='';state.userRoles=[];state.emailConfirmation=null;render();}
function metricsSidebarView(){
 const dashboard=state.apiDashboard, query=API_DASHBOARD_QUERIES.find(item=>item.key===dashboard.selectedQuery)||API_DASHBOARD_QUERIES[0];
 const hasError=Boolean(dashboard.errors[query.key]);
 const rawData=dashboard.metrics[query.key];
 const output=dashboard.loading&&!rawData?'Consultando API…':hasError?dashboard.errors[query.key]:rawData?JSON.stringify(rawData,null,2):'Nenhum dado recebido ainda.';
 return `<aside class="metrics-sidebar" aria-labelledby="metricsSidebarTitle"><div class="eyebrow">FONTES DE DADOS</div><h2 id="metricsSidebarTitle">Consultas da API</h2><p class="metrics-description">Selecione uma fonte para ver os dados retornados pela API da Santa Group.</p><div class="metrics-options" role="group" aria-label="Consultas disponíveis">${API_DASHBOARD_QUERIES.map(item=>`<button type="button" class="metric-option ${query.key===item.key?'active':''}" data-metric-query="${esc(item.key)}" aria-pressed="${query.key===item.key}"><span><strong>${esc(item.label)}</strong><code>${esc(item.key)}</code></span><small>${dashboard.errors[item.key]?'Erro':dashboard.metrics[item.key]?'OK':dashboard.loading?'…':'—'}</small></button>`).join('')}</div><section class="metric-output" aria-live="polite"><div class="metric-output-head"><strong>${esc(query.label)}</strong><span>${dashboard.loading?'Atualizando':hasError?'Falha':'JSON'}</span></div><pre class="${hasError?'metric-error':''}">${esc(output.length>12000?`${output.slice(0,12000)}\n… resposta limitada na visualização`:output)}</pre></section><button type="button" class="btn ghost tiny metrics-refresh" data-metrics-refresh ${dashboard.loading?'disabled':''}>${dashboard.loading?'Consultando…':'Atualizar fontes'}</button><p class="metrics-security-note">Acesso restrito à equipe. Credenciais mantidas no servidor.</p></aside>`;
}
function dashboardView() {
 const admin=hasAdmin(), records=filteredRecords();
 const msg=state.settings.return_message || {text:'',active:false};
 return `<div class="shell ${state.page==='dashboard'?'api-mode':''}"><header class="topbar"><div class="brand compact">MALTA RP <b>INICIANTES RETORNO</b></div><div class="top-actions"><span class="live"><i></i> SISTEMA ONLINE</span><span class="user">${esc(state.session.user.email || state.session.user.user_metadata?.full_name || 'Equipe')}</span>${admin?'<button id="adminOpen" class="btn tiny red">Administração</button>':''}<button id="logout" class="btn tiny ghost">Sair</button></div></header>
 <nav class="app-nav" aria-label="Seção do painel"><button type="button" class="active" aria-current="page">Iniciantes e retornos</button></nav>
 <main class="content content-with-sidebar"><section class="api-dashboard-slot">${renderApiDashboard(state.apiDashboard)}</section><section class="dashboard-main"><div class="page-head"><div><div class="eyebrow">PAINEL DE ACOMPANHAMENTO</div><h1>Iniciantes do Dia</h1><p class="muted">Acompanhe os acessos de ontem e confirme retornos pelo Discord.</p></div><div class="head-right"><span class="sync"><i></i>${esc(state.apiStatus)}</span><button id="sync" class="btn ghost tiny">↻ Atualizar</button></div></div>
 ${msg.active && msg.text?`<div class="return-banner"><strong>MALTA RP <span>INICIANTES RETORNO</span></strong><p>${esc(msg.text)}</p></div>`:''}
 <nav class="tabs"><button data-tab="today" class="${state.tab==='today'?'active':''}">Entraram hoje <b>${state.entrants.filter(isTodayVisible).length}</b></button><button data-tab="yesterday" class="${state.tab==='yesterday'?'active':''}">Entraram ontem <b>${state.entrants.filter(x=>x.entered_on===yesterday()&&!x.returned_next_day).length}</b></button><button data-tab="returned" class="${state.tab==='returned'?'active':''}">Retenção da virada</button><button data-tab="all" class="${state.tab==='all'?'active':''}">Histórico</button></nav>
 <section class="toolbar"><input id="search" placeholder="⌕ Buscar por ID, nome ou Discord" value="${esc(state.search)}"/><span class="result-count">${records.length} registro(s)</span>${admin&&state.tab==='today'?`<button id="clearTodayOpen" class="btn tiny red clear-today" ${records.length?'':'disabled'}>LIMPAR ENTRARAM HOJE</button>`:''}</section>
 <section class="table-card"><div class="table-scroll"><table><thead><tr><th>ID</th><th>Nome</th><th>Cidade</th><th>Primeiro acesso</th><th>Último logout</th><th>Tempo jogado ontem</th><th>Dia seguinte</th><th>Spawn</th><th>Organização</th><th>Ações</th></tr></thead><tbody>${records.map(rowView).join('') || `<tr><td colspan="10" class="empty">Nenhum registro encontrado para este filtro.</td></tr>`}</tbody></table></div></section>
 <div class="footnote">Dados atualizados ${new Date().toLocaleString('pt-BR')} · Acesso restrito à equipe autorizada.</div></section>${state.page==='entrants'?metricsSidebarView():''}</main>
 ${admin?adminView():''}${admin?clearTodayModal():''}</div>`;
}
function filteredRecords(){
 let a=[...state.entrants].sort((x,y)=>(y.first_access||'').localeCompare(x.first_access||''));
 if(state.tab==='today') a=a.filter(isTodayVisible);
 if(state.tab==='yesterday') a=a.filter(x=>x.entered_on===yesterday()&&!x.returned_next_day);
 if(state.tab==='returned') a=a.filter(x=>x.returned_next_day||x.manual_returned_at);
 const q=state.search.toLowerCase().trim(); if(q) a=a.filter(x=>[x.player_name,x.player_id,x.discord_id,x.organization].join(' ').toLowerCase().includes(q));
 return a;
}
function rowView(x){
 const did=discordId(x.discord_id), returned=Boolean(x.returned_next_day||x.manual_returned_at);
 const returnLabel=x.manual_returned_at?'Iniciante retornado':x.returned_next_day?'Retornou':'Não voltou no dia seguinte';
 return `<tr><td class="mono">${esc(x.player_id||'—')}</td><td class="name ${returned?'name-returned':''}">${esc(x.player_name)}</td><td>${esc(x.city||'Malta')}</td><td class="mono">${fmt(x.first_access)}</td><td class="mono">${fmt(x.last_logout)}</td><td>${esc(x.played_yesterday||'—')}</td><td><span class="status ${returned?'good':'bad'}">${returnLabel}</span></td><td>${esc(x.spawn||'—')}</td><td>${esc(x.organization||'Sem organização')}</td><td><div class="actions"><button class="icon-btn" title="Copiar Discord" aria-label="Copiar Discord de ${esc(x.player_name)}" data-copy="${esc(x.discord_id||'')}">▢</button>${did?`<a class="icon-btn${returned?' is-returned':''}" title="${returned?'Abrir perfil Discord':'Abrir perfil Discord e marcar como retornado'}" aria-label="Abrir perfil Discord de ${esc(x.player_name)}${returned?'': ' e marcar iniciante como retornado'}" ${returned?'':`data-mark-return="${esc(x.id)}"`} target="_blank" rel="noopener noreferrer" href="https://discord.com/users/${did}">◉</a>`:'<span class="icon-btn disabled" aria-hidden="true">◉</span>'}</div></td></tr>`;
}
function fmt(v){if(!v)return '—';const d=new Date(v);return isNaN(d)?esc(v):d.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});}
function adminView(){
 const roles=state.roles;
 return `<div class="modal-backdrop hidden" id="adminModal"><section class="admin-panel"><div class="admin-head"><div><div class="eyebrow">CONTROLE TOTAL</div><h2>Painel administrativo</h2></div><button id="adminClose" class="icon-btn">✕</button></div><nav class="admin-tabs"><button data-atab="team" class="${state.adminTab==='team'?'active':''}">Equipe e cargos</button><button data-atab="manual" class="${state.adminTab==='manual'?'active':''}">Lançamento manual</button><button data-atab="message" class="${state.adminTab==='message'?'active':''}">Mensagem principal</button><button data-atab="api" class="${state.adminTab==='api'?'active':''}">Integração API</button></nav><div class="admin-body">${adminContent(roles)}</div></section></div>`;
}
function adminContent(roles){
 if(state.adminTab==='team') return `<div class="admin-grid"><section class="subcard"><h3>Cargos do sistema</h3><div class="role-list">${roles.map(r=>`<div class="role-line"><span class="dot" style="background:${esc(r.color)}"></span><b>${esc(r.name)}</b><small>${r.can_admin?'Administrador':'Visualização'}</small><input type="color" data-role-color="${r.id}" value="${esc(r.color)}"/><button class="btn tiny ghost" data-role-edit="${r.id}">Editar</button></div>`).join('')}</div><form id="roleForm" class="stack"><h4>Criar cargo</h4><input id="roleName" placeholder="Nome do novo cargo" required/><label class="check"><input id="roleAdmin" type="checkbox"/> Permissão de administrador</label><label class="check"><input id="roleView" type="checkbox" checked/> Pode visualizar o sistema</label><button class="btn primary">Criar cargo</button></form></section><section class="subcard"><h3>Atribuir cargo a usuário</h3><form id="assignForm" class="stack"><input id="assignEmail" type="email" placeholder="E-mail da conta cadastrada" required/><select id="assignRole">${roles.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select><button class="btn primary">Atribuir cargo</button></form><p class="muted small">O usuário precisa entrar ao menos uma vez para aparecer no Auth do Supabase. A atribuição é feita pelo e-mail da conta.</p></section></div>`;
 if(state.adminTab==='manual') return `<section class="subcard"><h3>Adicionar iniciante manualmente</h3><form id="manualForm" class="form-grid"><label>Nome<input id="mName" required maxlength="120"/></label><label>ID do jogador<input id="mId" maxlength="100"/></label><label>Discord (ID ou &lt;@ID&gt;)<input id="mDiscord" placeholder="1274828933556338710" maxlength="20"/></label><label>Cidade<input id="mCity" value="Malta" maxlength="100"/></label><button class="btn primary" type="submit">Salvar registro</button></form><p id="manualMsg" class="message ${state.manualMessageType==='success'?'success':''}" role="status" aria-live="polite">${esc(state.manualMessage)}</p></section>`;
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
 document.querySelectorAll('[data-shell-page]').forEach(button=>button.addEventListener('click',()=>{state.page=button.dataset.shellPage;render();}));
 document.querySelectorAll('[data-metric-query]').forEach(button=>button.addEventListener('click',()=>{state.apiDashboard.selectedQuery=button.dataset.metricQuery;render();}));
 $('[data-metrics-refresh]')?.addEventListener('click',()=>loadApiDashboard(true));
 if(state.page==='dashboard'){
  bindApiDashboard(state.apiDashboard,range=>{state.apiDashboard.range=range;render();},()=>loadApiDashboard(true));
 }else destroyApiCharts();
 if(!state.apiDashboard.loadedAt&&!state.apiDashboard.loading)void loadApiDashboard();
 bindAdmin();
}
async function loadApiDashboard(force=false){
 if(!state.session||!state.authVerified||!canView()||state.apiDashboard.loading||(!force&&state.apiDashboard.loadedAt))return;
 state.apiDashboard={...state.apiDashboard,loading:true,errors:{}};
 render();
  const results=await Promise.all(API_DASHBOARD_QUERIES.map(async item=>{
  const query=item.key;
  try{
   const response=await fetch(`/api/metrics?query=${encodeURIComponent(query)}`,{headers:{Authorization:`Bearer ${state.session.access_token}`,Accept:'application/json'},cache:'no-store'});

   const payload=await response.json();
   if(!response.ok)throw new Error(payload?.error||`Falha HTTP ${response.status}`);
   return {query,data:payload.data};
  }catch(error){return {query,error:error?.message||'Não foi possível consultar esta fonte.'};}
 }));
 const metrics={},errors={};
 for(const result of results){if(result.error)errors[result.query]=result.error;else metrics[result.query]=result.data;}
 state.apiDashboard={...state.apiDashboard,metrics,errors,loading:false,loadedAt:new Date().toISOString()};
 render();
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
const markingReturns=new Set();
function bindRowActions(){
 document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{const d=discordId(b.dataset.copy);if(d){await navigator.clipboard.writeText(`<@${d}>`);b.textContent='✓';}});
 document.querySelectorAll('[data-mark-return]').forEach(link=>link.addEventListener('click',()=>{void markReturned(link.dataset.markReturn);}));
}
async function clearReturnMarks(ids){
 const {error}=await supabase.from('entrants').update({manual_returned_at:null,manual_returned_by:null}).in('id',ids);
 if(error){console.error('[v0] Falha ao desfazer marcações em massa:',error);return 0;}
 for(const x of state.entrants){if(ids.includes(x.id)){x.manual_returned_at=null;x.manual_returned_by=null;}}
 return ids.length;
}
async function undoSpreadReturn(clickedId,stamp,savedRows){
 const spreadIds=savedRows.filter(x=>x.id!==clickedId&&x.manual_returned_at===stamp).map(x=>x.id);
 if(!spreadIds.length||!hasAdmin())return 0;
 return clearReturnMarks(spreadIds);
}
async function cleanBulkReturnMarks(){
 if(!hasAdmin())return 0;
 const groups=new Map();
 for(const x of state.entrants){if(!x.manual_returned_at)continue;groups.set(x.manual_returned_at,[...(groups.get(x.manual_returned_at)||[]),x.id]);}
 const ids=[...groups.values()].filter(g=>g.length>1).flat();
 if(!ids.length)return 0;
 const cleared=await clearReturnMarks(ids);
 if(cleared)state.apiStatus=`Marcações em massa desfeitas · ${cleared} registro(s) voltaram para pendente`;
 return cleared;
}
async function markReturned(id){
 const record=state.entrants.find(x=>x.id===id);
 if(!record||record.returned_next_day||record.manual_returned_at||markingReturns.has(id))return;
 markingReturns.add(id);
 try{
  const {error}=await supabase.rpc('mark_entrant_returned',{target_entrant_id:id});
  if(error)throw error;
  const {data:saved,error:readError}=await supabase.from('entrants').select('id,manual_returned_at,manual_returned_by').order('entered_on',{ascending:false}).limit(1000);
  if(readError)throw readError;
  const mine=(saved||[]).find(x=>x.id===id);
  if(!mine?.manual_returned_at)throw new Error('O retorno não foi confirmado no banco.');
  record.manual_returned_at=mine.manual_returned_at;
  record.manual_returned_by=mine.manual_returned_by;
  const reverted=await undoSpreadReturn(id,mine.manual_returned_at,saved||[]);
  state.apiStatus=`${record.player_name} marcado como iniciante retornado${reverted?` · ${reverted} marcação(ões) em massa desfeita(s)`:''}`;
 }catch(error){
  console.error('[v0] Falha ao registrar retorno manual:',error);
  state.apiStatus='Não foi possível salvar o retorno. Tente novamente.';
 }finally{
  markingReturns.delete(id);
  render();
 }
}
function bindAdmin(){
 $('#roleForm')?.addEventListener('submit',async e=>{e.preventDefault();const {error}=await supabase.from('app_roles').insert({name:$('#roleName').value,color:'#ef4444',can_admin:$('#roleAdmin').checked,can_view:$('#roleView').checked});if(error)alert(error.message);else await reloadAndRender(true);});
 document.querySelectorAll('[data-role-color]').forEach(i=>i.onchange=async()=>{const {error}=await supabase.from('app_roles').update({color:i.value}).eq('id',i.dataset.roleColor);if(error)alert(error.message);else await reloadAndRender(true);});
 document.querySelectorAll('[data-role-edit]').forEach(b=>b.onclick=async()=>{const r=state.roles.find(x=>x.id===b.dataset.roleEdit);const name=prompt('Nome do cargo:',r.name);if(name===null)return;const admin=confirm('Este cargo terá permissão administrativa completa?');const {error}=await supabase.from('app_roles').update({name,can_admin:admin,can_view:true}).eq('id',r.id);if(error)alert(error.message);else await reloadAndRender(true);});
 $('#assignForm')?.addEventListener('submit',async e=>{e.preventDefault();const email=$('#assignEmail').value.trim();const {data,error}=await supabase.rpc('admin_assign_role_by_email',{target_email:email,target_role_id:$('#assignRole').value});if(error){const message=error.message||'';alert(message.includes('ainda não existe')?'Esse e-mail ainda não tem conta no site. A pessoa precisa criar a conta com esse e-mail e confirmar o cadastro; depois atribua o cargo novamente.':'Não foi possível atribuir o cargo. '+message);}else alert('Cargo atribuído.');});
 $('#manualForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]'),val=id=>$('#'+id).value.trim();button.disabled=true;button.textContent='Salvando…';state.manualMessage='';state.manualMessageType='';try{const {data,error}=await supabase.rpc('admin_save_manual_entrant',{p_player_name:val('mName'),p_player_id:val('mId')||null,p_discord_id:discordId(val('mDiscord'))||null,p_city:val('mCity')||'Malta'});if(error)throw error;const result=Array.isArray(data)?data[0]:data;state.manualMessage=result?.was_reactivated?'Registro arquivado reativado. Os dados de acesso e retorno foram preservados.':result?.was_existing?'Já havia um registro para esse jogador hoje. Nome, Discord e cidade foram atualizados sem duplicar; os dados de acesso e retorno foram preservados.':'Registro salvo.';state.manualMessageType='success';await reloadAndRender(true);}catch(error){console.error('[v0] Falha ao salvar lançamento manual:',error);state.manualMessage=error?.code==='22023'?error.message:'Não foi possível salvar o lançamento. Confira os dados e tente novamente.';state.manualMessageType='error';button.disabled=false;button.textContent='Salvar registro';const message=$('#manualMsg');if(message){message.textContent=state.manualMessage;message.classList.remove('success');}}});
 $('#messageForm')?.addEventListener('submit',async e=>{e.preventDefault();const value={text:$('#returnText').value,active:$('#messageActive').checked};const {error}=await supabase.from('app_settings').upsert({key:'return_message',value,updated_by:state.session.user.id});if(error)alert(error.message);else{alert('Mensagem salva.');await reloadAndRender(true);}});
 $('#apiForm')?.addEventListener('submit',async e=>{e.preventDefault();const value={url:$('#apiUrl').value.trim()};const {error}=await supabase.from('app_settings').upsert({key:'api_config',value,updated_by:state.session.user.id});if(error)alert(error.message);else{alert('Endpoint salvo.');await reloadAndRender(true);}});
 $('#apiSync')?.addEventListener('click',syncApi);
}
async function reloadAndRender(keepModal=false){const show=keepModal;await loadData(false);render();if(show)$('#adminModal')?.classList.remove('hidden');}
async function loadData(showLoading=true){
 if(!state.session||!state.authVerified||(state.session.user.email&&!isEmailConfirmed(state.session.user))){render();return;}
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
 await cleanBulkReturnMarks();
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
 const path=location.pathname.replace(/\/+$/,'');
 return path==='/auth/confirm'||path==='/auth/callback'||['access_token','refresh_token','code','token_hash','error','error_code','error_description'].some(key=>params.has(key));
}
function clearAuthCallbackUrl(){history.replaceState({},document.title,`${location.origin}/`);}
function isExpiredConfirmation(params){
 return /expired|otp/i.test(`${params.get('error_code')||''} ${params.get('error')||''} ${params.get('error_description')||''}`);
}
async function init(){
 if(!supabase){render();return;}
 const callbackParams=authCallbackParams();
 const isCallback=isEmailConfirmationCallback(callbackParams);
 if(isCallback){state.emailConfirmation={status:'verifying'};render();}
 try{
  const {data,error}=await supabase.auth.getSession();
  const session=data?.session||null;
  let verifiedUser=null,userError=null;
  if(session){const result=await supabase.auth.getUser();verifiedUser=result.data?.user||null;userError=result.error;}
  state.session=verifiedUser?{...session,user:verifiedUser}:null;
  state.authVerified=Boolean(verifiedUser&&(!verifiedUser.email||isEmailConfirmed(verifiedUser)));
  if(session&&userError&&!isCallback)state.authMessage='Não foi possível validar a sessão com o Supabase. Entre novamente.';
  supabase.auth.onAuthStateChange((event,nextSession)=>{
   if(event==='SIGNED_OUT'){
    state.session=null;state.authVerified=false;state.authMessage='';state.userRoles=[];state.emailConfirmation=null;render();return;
   }
   if(nextSession&&(event==='SIGNED_IN'||event==='TOKEN_REFRESHED')){
    setTimeout(()=>acceptSession(nextSession),0);
   }
  });
  if(isCallback){
   const callbackFailed=callbackParams.has('error')||callbackParams.has('error_code')||callbackParams.has('error_description')||Boolean(error)||Boolean(userError);
   if(!callbackFailed&&state.authVerified){
    state.emailConfirmation={status:'success',email:verifiedUser.email||''};
    await loadData();
   }else if(isExpiredConfirmation(callbackParams)){
    state.emailConfirmation={status:'expired',email:verifiedUser?.email||''};
   }else{
    state.emailConfirmation={status:'error',email:verifiedUser?.email||'',message:callbackFailed?'O link não pôde ser validado pelo Supabase.':'Não foi possível validar a confirmação. Solicite um novo link.'};
   }
   clearAuthCallbackUrl();render();return;
  }
  if(state.authVerified)await loadData();
  else if(state.session?.user.email){state.emailConfirmation={status:'sent',email:state.session.user.email};render();}
  else render();
 }catch{
  state.session=null;state.authVerified=false;
  if(isCallback){state.emailConfirmation={status:'error',message:'Não foi possível validar este link. Tente novamente ou solicite um novo.'};clearAuthCallbackUrl();}
  render();
 }
}
init();
