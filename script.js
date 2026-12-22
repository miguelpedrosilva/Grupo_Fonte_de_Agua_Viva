'use strict';

/* =====================================================================
   CONFIGURAÇÃO — edite só esta parte (uma vez, ao montar o site)
   Depois disso, a Coordenação muda tudo pelo próprio site.

   REGRAS DO FIRESTORE (Firebase > Firestore Database > Regras). Cole isto:

   rules_version = '2';
   service cloud.firestore { match /databases/{database}/documents {
     function admin() {
       return request.auth != null
         && request.auth.token.email in ['luciana-da-silva@grupodeoracao.app'];
     }
     match /pessoas/{id} {
       allow read: if true;
       allow create: if admin() || request.resource.data.papel != 'pregador';
       allow update: if admin()
         || request.resource.data.diff(resource.data).affectedKeys().hasOnly(['naRoda']);
       allow delete: if admin();
     }
     match /tarefas/{id} { allow read, write: if true; }
     match /cifras/{id} { allow read, create: if true; allow update, delete: if admin(); }
     match /config/roda { allow read, write: if true; }
     match /{outro=**} { allow read: if true; allow write: if admin(); }
   } }
   ===================================================================== */

// 1) Firebase (banco de dados e login da Coordenação). Enquanto estiver "COLE_AQUI",
//    o site funciona em MODO DE TESTE: os dados ficam só neste aparelho.
const FIREBASE_CONFIG = {
  apiKey: "COLE_AQUI",
  authDomain: "COLE_AQUI",
  projectId: "COLE_AQUI",
  storageBucket: "COLE_AQUI",
  messagingSenderId: "COLE_AQUI",
  appId: "COLE_AQUI"
};

// 2) Login da Coordenação.
//    A SENHA REAL NÃO FICA NESTE ARQUIVO (o site é público). Ela fica guardada no
//    Firebase > Authentication. O e-mail do usuário é o nome, sem acento e com
//    hífens, mais @DOMINIO_LOGIN. Ex.: luciana-da-silva@grupodeoracao.app
const DOMINIO_LOGIN = "grupodeoracao.app";
//    Os dois itens abaixo valem SÓ no modo de teste (sem Firebase):
const NOME_COORDENADORA = "Luciana da Silva";
const PIN_MODO_TESTE = "1234";

// 3) Músicas fixas do site (opcional): coloque os .mp3 na pasta "musicas".
//    A Coordenação também pode adicionar músicas pelo site.
const MUSICAS = [
  // { titulo: "Fonte de Água Viva", arquivo: "musicas/fonte-de-agua-viva.mp3" },
];

const VERSAO_FIREBASE = "10.12.2";

/* =====================================================================
   FERRAMENTAS
   ===================================================================== */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } }
};
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const ordem = (a, b) => (a.criadoEm || 0) - (b.criadoEm || 0) || String(a.id).localeCompare(String(b.id));
const primeiroNome = n => String(n || '').split(' ')[0];
const nomeCurto = n => { const p = String(n || '').split(' ').filter(Boolean); return p.length > 2 ? p[0] + ' ' + p[p.length - 1] : p.join(' '); };
const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const normNome = s => semAcento(s).replace(/[^a-z0-9]+/g, ' ').trim();
const emailDoNome = n => semAcento(n).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '@' + DOMINIO_LOGIN;
const pad2 = n => String(n).padStart(2, '0');
const hojeISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const dataDe = iso => { const [a, m, d] = String(iso).split('-').map(Number); return new Date(a, (m || 1) - 1, d || 1); };
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dataLonga = iso => dataDe(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const dataCurta = iso => { const [, m, d] = String(iso).split('-'); return d + '/' + m; };
const imgSegura = s => (typeof s === 'string' && s.startsWith('data:image/jpeg;base64,')) ? s : '';
const fotoSegura = p => (p && p.autorizaFoto) ? imgSegura(p.foto) : '';
const urlSegura = s => { s = String(s || '').trim(); return !!s && (/^https:\/\//i.test(s) || (!/^[a-z][a-z0-9+.-]*:/i.test(s) && !s.startsWith('//'))); };

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('mostra');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('mostra'), 3800);
}

/* cores */
const hexOk = s => /^#[0-9a-f]{6}$/i.test(s || '');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const misturar = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const luz = h => { const [r, g, b] = rgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };

function msgErro(e) {
  const c = String((e && e.code) || ''), m = String((e && e.message) || '');
  if (/permission/i.test(c + m)) return 'Sem permissão. Entre como ' + rotuloCoord() + ' na aba Coordenação.';
  if (/espaco|quota|resource-exhausted|maximum allowed size|exceeds/i.test(c + m)) return 'Sem espaço para guardar. Use imagens menores.';
  if (/network|unavailable/i.test(c + m)) return 'Sem conexão com a internet.';
  return 'Não deu certo. Tente de novo.';
}
async function salvar(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (e) { console.error(e); toast(msgErro(e)); return false; }
}
window.addEventListener('unhandledrejection', e => { console.error(e.reason); toast(msgErro(e.reason)); });

/* =====================================================================
   VALORES PADRÃO (a Coordenação pode mudar todos pelo site)
   ===================================================================== */
const PADRAO = {
  tema: { azul: '#1e5fb4', escuro: '#0f3a75', claro: '#dcebfb', fundo: '#f3f8ff' },
  textos: { grupo: 'Grupo de Oração', titulo: 'Fonte de Água Viva', frase: 'Jamais Desistir Diante das Dificuldades',
    rodape: '@grupodeoracao', premio: 'Nossa Senhora das Graças', rotuloCoord: 'Coordenadora(o)' },
  abas: { principal: 'Principal', agenda: 'Agenda', servos: 'Servos', musicos: 'Músicos', pregadores: 'Pregadores', sorteio: 'Sorteio' },
  instrumentos: ['Violão', 'Piano', 'Bateria', 'Cantor(a)']
};
const ABAS_BASE = ['principal', 'agenda', 'servos', 'musicos', 'pregadores', 'sorteio'];
const ROTULO_PAPEL = { participante: 'Participante', servo: 'Servo', musico: 'Músico', pregador: 'Pregador' };
const ROTULO_INSTR_ANTIGO = { violao: 'Violão', piano: 'Piano', bateria: 'Bateria', cantor: 'Cantor(a)' };

/* =====================================================================
   BANCO DE DADOS
   - modo "local": guarda no navegador (para testar)
   - modo "firebase": Firestore, ao vivo para todos
   Mesmas funções nos dois: ouvir, adicionar, definir, atualizar, remover, admin
   ===================================================================== */
function criarLocal() {
  const chave = c => 'gdo_db_' + c;
  const ler = c => { try { return JSON.parse(localStorage.getItem(chave(c))) || {}; } catch (e) { return {}; } };
  const gravar = (c, o) => { try { localStorage.setItem(chave(c), JSON.stringify(o)); } catch (e) { throw new Error('espaco'); } };
  const lista = c => Object.entries(ler(c)).map(([id, d]) => ({ id, ...d }));
  const ouvintes = {};
  const avisar = c => (ouvintes[c] || []).forEach(f => f(lista(c)));
  window.addEventListener('storage', e => { if (e.key && e.key.startsWith('gdo_db_')) avisar(e.key.slice(7)); });

  let logada = false; try { logada = sessionStorage.getItem('gdo_adm') === '1'; } catch (e) { /* ok */ }
  const quemOuve = [];
  const notificar = () => quemOuve.forEach(f => f(logada));
  return {
    modo: 'local',
    ouvir(c, f) { (ouvintes[c] = ouvintes[c] || []).push(f); f(lista(c)); },
    async adicionar(c, d) { const o = ler(c), id = novoId(); o[id] = d; gravar(c, o); avisar(c); return id; },
    async definir(c, id, d) { const o = ler(c); o[id] = d; gravar(c, o); avisar(c); },
    async atualizar(c, id, d) { const o = ler(c); o[id] = Object.assign({}, o[id] || {}, d); gravar(c, o); avisar(c); },
    async remover(c, id) { const o = ler(c); delete o[id]; gravar(c, o); avisar(c); },
    admin: {
      ouvir(f) { quemOuve.push(f); f(logada); },
      async entrar(nome, chave) {
        if (normNome(nome) === normNome(NOME_COORDENADORA) && chave === PIN_MODO_TESTE) {
          logada = true; try { sessionStorage.setItem('gdo_adm', '1'); } catch (e) { /* ok */ }
          notificar(); return;
        }
        const er = new Error('credenciais'); er.code = 'auth/invalid-credential'; throw er;
      },
      async sair() { logada = false; try { sessionStorage.removeItem('gdo_adm'); } catch (e) { /* ok */ } notificar(); }
    }
  };
}

function carregarScript(src) {
  return new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => falha(new Error('Não carregou ' + src));
    document.head.appendChild(s);
  });
}

async function criarFirebase() {
  const base = 'https://www.gstatic.com/firebasejs/' + VERSAO_FIREBASE + '/';
  await carregarScript(base + 'firebase-app-compat.js');
  await carregarScript(base + 'firebase-firestore-compat.js');
  await carregarScript(base + 'firebase-auth-compat.js');
  firebase.initializeApp(FIREBASE_CONFIG);
  const fs = firebase.firestore();
  const auth = firebase.auth();
  return {
    modo: 'firebase',
    ouvir(c, f) {
      fs.collection(c).onSnapshot(
        snap => f(snap.docs.map(d => Object.assign({ id: d.id }, d.data()))),
        e => { console.error(e); toast('Erro ao ler o banco de dados. Veja as regras do Firestore.'); });
    },
    async adicionar(c, d) { const r = await fs.collection(c).add(d); return r.id; },
    async definir(c, id, d) { await fs.collection(c).doc(id).set(d); },
    async atualizar(c, id, d) { await fs.collection(c).doc(id).set(d, { merge: true }); },
    async remover(c, id) { await fs.collection(c).doc(id).delete(); },
    admin: {
      ouvir(f) { auth.onAuthStateChanged(u => f(!!u)); },
      async entrar(nome, chave) { await auth.signInWithEmailAndPassword(emailDoNome(nome), chave); },
      async sair() { await auth.signOut(); }
    }
  };
}

/* =====================================================================
   ESTADO
   ===================================================================== */
const E = { pessoas: [], tarefas: [], cifras: [], agenda: [], publicacoes: [], abasextras: [], musicas: [], config: {}, ok: {} };
let DB = null;
let meuId = ls.get('gdo_meuId', null);
let pendenteId = null;
let modoOutra = false;
let abaAtual = 'principal';
let abaPendente = null;
let adm = false, authOk = false, pedirLogin = false;

const encontro = () => (E.config.sorteio && E.config.sorteio.encontro) || 1;
const eu = () => E.pessoas.find(p => p.id === meuId);
const elegiveis = () => E.pessoas.filter(p => p.naRoda !== false && p.foraEncontro !== encontro()).sort(ordem);
const pronto = () => E.ok.pessoas && E.ok.config && authOk;

function tema() {
  const t = Object.assign({}, PADRAO.tema), c = E.config.tema || {};
  Object.keys(t).forEach(k => { if (hexOk(c[k])) t[k] = c[k]; });
  return t;
}
function textos() {
  const t = Object.assign({}, PADRAO.textos), c = E.config.textos || {};
  Object.keys(t).forEach(k => { if (typeof c[k] === 'string' && c[k].trim()) t[k] = c[k].trim(); });
  return t;
}
const rotuloCoord = () => textos().rotuloCoord;
const abaNome = id => ((E.config.abas || {})[id] || {}).nome || PADRAO.abas[id];
const abaVisivel = id => id === 'principal' || (((E.config.abas || {})[id] || {}).visivel !== false);
const funcoes = () => ((E.config.funcoes && E.config.funcoes.lista) || []).filter(f => f && f.id && f.nome);
const instrumentos = () => {
  const l = E.config.instrumentos && E.config.instrumentos.lista;
  return Array.isArray(l) ? l.filter(Boolean) : PADRAO.instrumentos;
};
const instrDe = p => ROTULO_INSTR_ANTIGO[p.instrumento] || p.instrumento || '';
const papelRotulo = p => {
  if (ROTULO_PAPEL[p.papel]) return ROTULO_PAPEL[p.papel];
  const f = funcoes().find(x => x.id === p.papel);
  return f ? f.nome : 'Participante';
};
const listaMusicas = () => [...MUSICAS, ...E.musicas.slice().sort(ordem).filter(m => m.titulo && urlSegura(m.arquivo))];

/* =====================================================================
   INÍCIO
   ===================================================================== */
async function iniciar() {
  const usaFirebase = FIREBASE_CONFIG.apiKey && !/^COLE/.test(FIREBASE_CONFIG.apiKey);
  try {
    DB = usaFirebase ? await criarFirebase() : criarLocal();
  } catch (e) {
    console.error(e);
    DB = criarLocal();
    toast('Não consegui conectar ao Firebase. Usando o modo de teste neste aparelho.');
  }
  if (DB.modo === 'local') {
    $('#avisoTeste').hidden = false;
    $('#avisoTeste').textContent = 'Modo de teste: os dados ficam só neste aparelho. Para entrar na Coordenação, use o nome “' +
      NOME_COORDENADORA + '” e a chave “' + PIN_MODO_TESTE + '”. Para todos verem a mesma coisa, ligue o Firebase (veja o topo do arquivo app.js).';
  }

  ['pessoas', 'tarefas', 'cifras', 'agenda', 'publicacoes', 'abasextras', 'musicas'].forEach(c => DB.ouvir(c, l => {
    E[c] = l; E.ok[c] = true;
    if (c === 'pessoas' && pendenteId && l.some(p => p.id === pendenteId)) pendenteId = null;
    if (c === 'musicas') sincronizarPlayer();
    atualizarTelas(); renderTudo();
  }));
  DB.ouvir('config', l => {
    const nova = {}; l.forEach(d => { nova[d.id] = d; });
    tratarConfig(nova);
  });
  DB.admin.ouvir(mudouAdm);

  iniciarPlayer();
  abrir((location.hash || '#principal').slice(1), false);
}

function mudouAdm(v) {
  const veioDoLogin = pedirLogin;
  adm = !!v; authOk = true;
  document.body.classList.toggle('adm', adm);
  if (adm) pedirLogin = false;
  atualizarTelas(); renderTudo();
  if (adm && veioDoLogin) abrir('coord', true);
  else if (adm && abaPendente === 'coord') abrir('coord', false);
  else if (!adm && abaAtual === 'coord') abrir('principal', false);
}

function aplicarAdm() { $$('[data-adm]').forEach(e => { e.hidden = !adm; }); $('#linkCoord').hidden = adm; }

function atualizarTelas() {
  if (!pronto()) return;
  $('#carregando').hidden = true;
  if (meuId && !eu() && meuId !== pendenteId) { meuId = null; ls.set('gdo_meuId', null); }
  let tela;
  if (pedirLogin && !adm) tela = 'login';
  else if (modoOutra) tela = 'cadastro';
  else if (adm || eu()) tela = 'app';
  else tela = 'cadastro';
  $('#login').hidden = tela !== 'login';
  $('#cadastro').hidden = tela !== 'cadastro';
  $('#app').hidden = tela !== 'app';
  $('#btnVoltarCad').hidden = !(eu() || adm);
  aplicarAdm();
}

/* =====================================================================
   APARÊNCIA (textos, cores, imagem do topo) — vem do banco
   ===================================================================== */
function aplicarTema(t) {
  const r = document.documentElement.style;
  const padrao = !E.config.tema || !Object.keys(PADRAO.tema).some(k => hexOk(E.config.tema[k]));
  if (padrao && !t) {
    ['--azul', '--azul-escuro', '--azul-claro', '--fundo', '--ceu', '--borda'].forEach(k => r.removeProperty(k));
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = PADRAO.tema.escuro;
    return;
  }
  t = t || tema();
  r.setProperty('--azul', t.azul); r.setProperty('--azul-escuro', t.escuro);
  r.setProperty('--azul-claro', t.claro); r.setProperty('--fundo', t.fundo);
  r.setProperty('--ceu', misturar(t.azul, '#ffffff', .55)); r.setProperty('--borda', misturar(t.azul, '#ffffff', .72));
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t.escuro;
}

function aplicarTextos() {
  const t = textos();
  $$('[data-t]').forEach(e => { e.textContent = t[e.dataset.t] || ''; });
  $$('[data-rotulo-coord]').forEach(e => { e.textContent = t.rotuloCoord; });
}

function aplicarCabecalho() {
  const img = imgSegura(E.config.cabecalho && E.config.cabecalho.imagem), topo = $('#topo');
  topo.classList.toggle('com-imagem', !!img);
  topo.style.backgroundImage = img ? 'linear-gradient(rgba(15,40,80,.55),rgba(15,40,80,.72)),url("' + img + '")' : '';
}

/* =====================================================================
   ABAS
   ===================================================================== */
function listaAbas() {
  const base = ABAS_BASE.filter(id => adm || abaVisivel(id)).map(id => ({ id, nome: abaNome(id), escondida: !abaVisivel(id) }));
  const extras = E.abasextras.slice().sort(ordem).filter(a => adm || a.visivel !== false)
    .map(a => ({ id: 'x_' + a.id, nome: a.nome || 'Nova aba', extra: a, escondida: a.visivel === false }));
  return [...base, ...extras, ...(adm ? [{ id: 'coord', nome: 'Coordenação' }] : [])];
}

function renderAbas() {
  const abas = listaAbas();
  $('#abas').innerHTML = abas.map(a =>
    '<button role="tab" data-aba="' + esc(a.id) + '" class="' + (a.escondida ? 'escondida' : '') + '">' + esc(a.nome) + (a.escondida ? ' (escondida)' : '') + '</button>').join('');
  $$('[data-nome-aba]').forEach(h => { h.textContent = abaNome(h.dataset.nomeAba); });
  $('#abasExtras').innerHTML = E.abasextras.map(a => {
    const blocos = Array.isArray(a.blocos) ? a.blocos : [];
    return '<section id="x_' + esc(a.id) + '" class="aba"><div class="nome-aba"><h2>' + esc(a.nome) + '</h2></div>' +
      (blocos.length ? blocos.map(b => b.tipo === 'imagem'
        ? (imgSegura(b.valor) ? '<img class="bloco-img" alt="" src="' + imgSegura(b.valor) + '">' : '')
        : '<div class="card"><div class="bloco-texto">' + esc(b.valor) + '</div></div>').join('')
        : '<div class="card"><p class="vazio">Esta aba ainda está vazia.</p></div>') + '</section>';
  }).join('');
  marcarAba();
}

function marcarAba() {
  const abas = listaAbas();
  if (!abas.some(a => a.id === abaAtual)) { abaAtual = 'principal'; }
  $$('#abas button').forEach(b => {
    const on = b.dataset.aba === abaAtual;
    b.classList.toggle('ativa', on); b.setAttribute('aria-selected', on);
    if (on) { const n = $('#abas'); n.scrollLeft = b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2; }
  });
  $$('.aba').forEach(s => s.classList.toggle('ativa', s.id === abaAtual));
  const a = abas.find(x => x.id === abaAtual);
  document.title = (a ? a.nome : 'Principal') + ' · ' + textos().titulo;
}

function abrir(id, rolar) {
  const abas = listaAbas();
  if (!abas.some(a => a.id === id)) {
    abaPendente = (/^x_/.test(id) || id === 'coord') ? id : null;
    id = 'principal';
  } else abaPendente = null;
  abaAtual = id;
  marcarAba();
  if (!abaPendente) { try { history.replaceState(null, '', '#' + id); } catch (e) { /* ok */ } }
  if (rolar) window.scrollTo({ top: 0, behavior: 'smooth' });
  if (id === 'sorteio') desenharRoda();
}
$('#abas').addEventListener('click', e => { const b = e.target.closest('button[data-aba]'); if (b) abrir(b.dataset.aba, true); });
window.addEventListener('hashchange', () => abrir(location.hash.slice(1), false));

/* =====================================================================
   LOGIN DA COORDENAÇÃO
   ===================================================================== */
function exigirAdm() {
  if (adm) return true;
  toast('Só a ' + rotuloCoord() + ' pode fazer isso.');
  return false;
}

$('#formLogin').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nome = $('#loginNome').value.trim().replace(/\s+/g, ' '), chave = $('#loginChave').value;
  const erro = $('#loginErro'), btn = $('#btnLogin');
  erro.hidden = true; btn.disabled = true;
  try {
    await DB.admin.entrar(nome, chave);
    $('#loginChave').value = '';
  } catch (e) {
    const c = String(e && e.code || '');
    if (!/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) console.error(e);
    erro.textContent = /too-many/.test(c) ? 'Muitas tentativas. Espere um pouco e tente de novo.'
      : /network/.test(c) ? 'Sem conexão com a internet.'
      : /operation-not-allowed|configuration/.test(c) ? 'O login ainda não foi ativado no Firebase (Authentication > Email/senha).'
      : 'Nome ou chave incorretos.';
    erro.hidden = false;
  } finally { btn.disabled = false; }
});

/* =====================================================================
   CADASTRO
   ===================================================================== */
function renderPapelCad(forcar) {
  const box = $('#opcoesPapel');
  const marcado = box.querySelector('input:checked');
  let atual = (!forcar && marcado) ? marcado.value : 'participante';
  const opcoes = [['participante', 'Participante'], ['servo', 'Servo'], ['musico', 'Músico'], ...funcoes().map(f => [f.id, f.nome])];
  if (!opcoes.some(o => o[0] === atual)) atual = 'participante';
  box.innerHTML = opcoes.map(o => '<label><input type="radio" name="papel" value="' + esc(o[0]) + '"' + (o[0] === atual ? ' checked' : '') + '> ' + esc(o[1]) + '</label>').join('');
  const sel = $('#instrumento'), v = forcar ? '' : sel.value;
  sel.innerHTML = instrumentos().map(i => '<option>' + esc(i) + '</option>').join('') || '<option value="">—</option>';
  if (instrumentos().includes(v)) sel.value = v;
  ajustarCampos();
}
function ajustarCampos() {
  const m = document.querySelector('input[name=papel]:checked');
  $('#campoMusico').hidden = !(m && m.value === 'musico');
}
$('#opcoesPapel').addEventListener('change', ajustarCampos);

function reduzirImagem(arquivo, o) {
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(arquivo), im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'), g = c.getContext('2d');
      if (o.quadrado) {
        const t = Math.min(im.width, im.height);
        c.width = c.height = o.quadrado;
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(im, (im.width - t) / 2, (im.height - t) / 2, t, t, 0, 0, o.quadrado, o.quadrado);
      } else {
        const k = Math.min(1, o.max / Math.max(im.width, im.height));
        c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(im, 0, 0, c.width, c.height);
      }
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', o.q));
    };
    im.onerror = () => { URL.revokeObjectURL(url); falha(new Error('imagem')); };
    im.src = url;
  });
}

$('#formCad').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nome = $('#nome').value.trim().replace(/\s+/g, ' ');
  if (nome.split(' ').length < 2 && !confirm('Escreva o nome completo (nome e sobrenome). Cadastrar assim mesmo?')) return;
  const papel = document.querySelector('input[name=papel]:checked').value;
  const p = { nome, papel, naRoda: true, foraEncontro: null, criadoEm: Date.now() };
  if (papel === 'musico') p.instrumento = $('#instrumento').value;
  const btn = $('#btnCadastrar'); btn.disabled = true;
  try {
    const id = await DB.adicionar('pessoas', p);
    const outra = modoOutra || adm;
    if (!outra) { meuId = id; pendenteId = id; ls.set('gdo_meuId', id); }
    modoOutra = false;
    ev.target.reset(); renderPapelCad(true);
    toast(outra ? nome + ' entrou na roda do sorteio.' : 'Cadastro feito! Você já está na roda do sorteio.');
    atualizarTelas(); renderTudo(); abrir('principal', true);
  } catch (e) {
    console.error(e); toast(msgErro(e));
  } finally { btn.disabled = false; }
});
$('#btnVoltarCad').addEventListener('click', () => { modoOutra = false; atualizarTelas(); });

/* =====================================================================
   RENDERIZAÇÃO
   ===================================================================== */
const li = (html, cls) => '<li class="' + (cls || 'item') + '">' + html + '</li>';
const vazio = txt => '<li class="vazio">' + txt + '</li>';
const pregadores = () => E.pessoas.filter(p => p.papel === 'pregador').sort(ordem);

function destaquePregador() {
  const id = E.config.destaque && E.config.destaque.pregadorId;
  return E.pessoas.find(p => p.id === id && p.papel === 'pregador') || pregadores()[0];
}

const porData = (a, b) => String(a.data).localeCompare(String(b.data)) || String(a.hora || '').localeCompare(String(b.hora || ''));
const proximoEncontro = () => E.agenda.filter(a => a.data >= hojeISO()).sort(porData)[0];
function pregadorDoEvento(a) {
  const p = a.pregadorId && E.pessoas.find(x => x.id === a.pregadorId);
  return p ? { p, nome: p.nome } : { nome: a.pregadorTexto || '' };
}

function blocoEvento(a, comBotoes) {
  const hoje = a.data === hojeISO(), d = dataDe(a.data), pr = pregadorDoEvento(a);
  return '<article class="evento' + (hoje ? ' hoje' : '') + '"><div class="data-bloco"><b>' + d.getDate() + '</b><span>' + MESES[d.getMonth()] + '</span></div>' +
    '<div class="ev-corpo"><h3>' + esc(a.titulo || 'Grupo de Oração') + (hoje ? ' <span class="etiqueta">Hoje</span>' : '') + '</h3>' +
    '<p class="suave">' + esc(dataLonga(a.data)) + (a.hora ? ' · ' + esc(a.hora) : '') + (a.local ? ' · ' + esc(a.local) : '') + '</p>' +
    '<p>Pregador: <b>' + esc(pr.nome || 'A definir') + '</b></p>' +
    '<p>Palavra: <b>' + esc(a.palavra || 'A definir') + '</b></p>' +
    (a.obs ? '<p class="suave">' + esc(a.obs) + '</p>' : '') +
    (comBotoes && adm ? '<div class="acoes"><button class="btn sec mini" data-acao="agEditar" data-id="' + esc(a.id) + '">Editar</button>' +
      '<button class="btn perigo mini" data-acao="agApagar" data-id="' + esc(a.id) + '">Remover</button></div>' : '') +
    '</div></article>';
}

function renderPrincipal() {
  // pregador do dia: o da agenda (se houver), senão o destaque
  const ev = proximoEncontro();
  let nome = '', frase = '', foto = '', rotulo = 'Pregador do dia';
  if (ev && (ev.pregadorId || ev.pregadorTexto)) {
    const pr = pregadorDoEvento(ev);
    nome = pr.nome; if (pr.p) { frase = pr.p.frase || ''; foto = fotoSegura(pr.p); }
    rotulo = ev.data === hojeISO() ? 'Pregador do dia' : 'Próximo pregador · ' + dataCurta(ev.data);
  } else {
    const d = destaquePregador();
    if (d) { nome = d.nome; frase = d.frase || ''; foto = fotoSegura(d); }
  }
  $('#destaque').innerHTML = nome
    ? (foto ? '<img class="foto" src="' + foto + '" alt="Foto de ' + esc(nome) + '">' : '') +
      '<p class="rotulo">' + esc(rotulo) + '</p><h3 class="nomeP">' + esc(nome) + '</h3>' +
      (frase ? '<p class="fraseP">“' + esc(frase) + '”</p>' : '')
    : '<p class="rotulo">Pregador do dia</p><p class="vazio">A ' + esc(rotuloCoord()) + ' vai colocar o pregador aqui, com a frase dele.</p>';

  $('#proximo').innerHTML = ev
    ? '<h3>Próximo encontro</h3>' + blocoEvento(ev, false).replace('class="evento', 'class="evento sem-borda') +
      '<button class="link" type="button" data-acao="irAgenda">Ver a agenda completa</button>'
    : '<h3>Próximo encontro</h3><p class="vazio">Nenhum encontro marcado ainda.</p>';

  const pubs = E.publicacoes.slice().sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  const itemPub = p => '<div class="pub"><h3>' + esc(p.titulo) + '</h3><p class="data">' + new Date(p.criadoEm || Date.now()).toLocaleDateString('pt-BR') + '</p>' +
    (p.texto ? '<div class="texto">' + esc(p.texto) + '</div>' : '') +
    (imgSegura(p.imagem) ? '<img alt="" src="' + imgSegura(p.imagem) + '">' : '') +
    (adm ? '<div class="linha-botoes"><button class="btn sec mini" data-acao="pubEditar" data-id="' + esc(p.id) + '">Editar</button>' +
      '<button class="btn perigo mini" data-acao="pubApagar" data-id="' + esc(p.id) + '">Apagar</button></div>' : '') + '</div>';
  $('#feedPub').innerHTML = pubs.length
    ? '<div class="card"><h3>Publicações</h3>' + pubs.slice(0, 5).map(itemPub).join('') +
      (pubs.length > 5 ? '<details><summary>Publicações antigas (' + (pubs.length - 5) + ')</summary>' + pubs.slice(5).map(itemPub).join('') + '</details>' : '') + '</div>'
    : '';

  const banda = E.pessoas.filter(p => p.papel === 'musico').sort(ordem);
  $('#listaBanda').innerHTML = banda.length
    ? banda.map(p => li(esc(nomeCurto(p.nome)) + ' <span class="etiqueta">' + esc(instrDe(p)) + '</span>')).join('')
    : vazio('Ninguém ainda');
  const servos = E.pessoas.filter(p => p.papel === 'servo').sort(ordem);
  $('#listaServosHoje').innerHTML = servos.length ? servos.map(p => li(esc(nomeCurto(p.nome)))).join('') : vazio('Ninguém ainda');

  $('#funcoesExtras').innerHTML = funcoes().map(f => {
    const gente = E.pessoas.filter(p => p.papel === f.id).sort(ordem);
    return '<div class="card"><h3>' + esc(f.nome) + '</h3><ul>' + (gente.length ? gente.map(p => li(esc(nomeCurto(p.nome)))).join('') : vazio('Ninguém ainda')) + '</ul></div>';
  }).join('');

  const m = eu();
  if (m) {
    let estado;
    if (m.foraEncontro === encontro()) estado = 'Você ganhou o último sorteio, então fica fora deste encontro e volta no próximo.';
    else if (m.naRoda === false) estado = 'Você está fora da roda do sorteio.';
    else estado = 'Você está na roda do sorteio.';
    $('#voce').hidden = false;
    $('#voce').innerHTML = '<h3>Olá, ' + esc(primeiroNome(m.nome)) + '!</h3><p class="suave">' + estado + '</p>' +
      '<div class="linha-botoes">' +
      (m.foraEncontro !== encontro() ? '<button class="btn sec mini" data-acao="euRoda">' + (m.naRoda === false ? 'Entrar na roda' : 'Sair da roda') + '</button>' : '') +
      '<button class="btn mini" data-acao="outra">Cadastrar outra pessoa</button></div>';
  } else if (adm) {
    $('#voce').hidden = false;
    $('#voce').innerHTML = '<h3>Olá, ' + esc(rotuloCoord()) + '!</h3><p class="suave">Use a aba Coordenação para editar o site.</p>' +
      '<button class="btn mini" data-acao="outra">Cadastrar uma pessoa</button>';
  } else { $('#voce').hidden = true; $('#voce').innerHTML = ''; }

  $('#contTodos').textContent = E.pessoas.length;
  $('#listaTodos').innerHTML = E.pessoas.length
    ? [...E.pessoas].sort(ordem).map(p => li('<span>' + esc(p.nome) + ' <span class="etiqueta">' + esc(papelRotulo(p)) +
        (p.papel === 'musico' && instrDe(p) ? ' · ' + esc(instrDe(p)) : '') + '</span></span>' +
        (adm ? '<button class="btn sec mini" data-acao="excluir" data-id="' + esc(p.id) + '" aria-label="Excluir ' + esc(p.nome) + '">✕</button>' : ''))).join('')
    : vazio('Ninguém cadastrado ainda');
}

function renderAgenda() {
  const h = hojeISO(), todas = E.agenda.slice().sort(porData);
  const prox = todas.filter(a => a.data >= h), pass = todas.filter(a => a.data < h).reverse();
  $('#listaAgenda').innerHTML = prox.length ? prox.map(a => blocoEvento(a, true)).join('')
    : '<div class="card"><p class="vazio">Nenhum encontro marcado ainda.</p></div>';
  $('#agendaPassadaBox').hidden = !pass.length;
  $('#agendaPassada').innerHTML = pass.map(a => blocoEvento(a, true)).join('');
}

function renderServos() {
  const servos = E.pessoas.filter(p => p.papel === 'servo').sort(ordem);
  const n = servos.length;
  if (n < 2) {
    $('#rodaOracao').innerHTML = vazio('Cadastre pelo menos 2 servos para formar a roda de oração.');
  } else {
    const off = (E.config.roda && E.config.roda.offset) || 0;
    const passo = (off % (n - 1)) + 1;
    $('#rodaOracao').innerHTML = servos.map((s, i) =>
      li('<span>' + esc(nomeCurto(s.nome)) + ' ora por <b>' + esc(nomeCurto(servos[(i + passo) % n].nome)) + '</b></span>')).join('');
  }
  $('#passarOracao').disabled = n < 2;

  const sel = $('#tarefaResp'), atual = sel.value;
  sel.innerHTML = servos.length ? servos.map(s => '<option value="' + esc(s.id) + '">' + esc(nomeCurto(s.nome)) + '</option>').join('')
    : '<option value="">Cadastre um servo primeiro</option>';
  if (servos.some(s => s.id === atual)) sel.value = atual;

  const ts = [...E.tarefas].sort(ordem);
  $('#listaTarefas').innerHTML = ts.length ? ts.map(t => li(
    '<label class="marcar" style="background:none;padding:0"><input type="checkbox" data-acao="feita" data-id="' + esc(t.id) + '"' + (t.feita ? ' checked' : '') + '> ' +
    '<span class="' + (t.feita ? 'tarefa-feita' : '') + '">' + esc(t.texto) + ' <span class="etiqueta">' + esc(t.respNome || '') + '</span></span></label>' +
    '<button class="btn sec mini" data-acao="delTarefa" data-id="' + esc(t.id) + '" aria-label="Apagar tarefa">✕</button>')).join('')
    : vazio('Nenhuma tarefa ainda');
}

function renderMusicos() {
  const insts = instrumentos();
  const marcado = document.querySelector('input[name=fm]:checked');
  let f = marcado ? marcado.value : 'todos';
  if (f !== 'todos' && !insts.includes(f)) f = 'todos';
  $('#filtroMus').innerHTML = ['todos', ...insts].map(v =>
    '<label><input type="radio" name="fm" value="' + esc(v) + '"' + (v === f ? ' checked' : '') + '> ' + (v === 'todos' ? 'Todos' : esc(v)) + '</label>').join('');
  const ms = E.pessoas.filter(p => p.papel === 'musico' && (f === 'todos' || instrDe(p) === f)).sort(ordem);
  $('#listaMusicos').innerHTML = ms.length
    ? ms.map(p => li(esc(p.nome) + ' <span class="etiqueta">' + esc(instrDe(p)) + '</span>')).join('')
    : vazio('Nenhum músico nesse filtro');
  const cs = [...E.cifras].sort(ordem);
  $('#repertorio').innerHTML = cs.length ? cs.map(c =>
    '<details><summary>' + esc(c.titulo) + ' <span class="etiqueta">Tom ' + esc(c.tom || '—') + '</span></summary>' +
    '<pre class="cifra">' + esc(c.cifra || '') + '</pre>' +
    (adm ? '<button class="btn sec mini" style="margin-top:8px" data-acao="delCifra" data-id="' + esc(c.id) + '">Apagar</button>' : '') + '</details>').join('')
    : '<p class="vazio">Nenhuma música ainda</p>';
}
$('#filtroMus').addEventListener('change', renderMusicos);

function renderPregadores() {
  const ps = pregadores(), d = destaquePregador();
  $('#listaPregadores').innerHTML = ps.length ? ps.map(p => {
    const foto = fotoSegura(p), emD = d && d.id === p.id;
    return '<div class="card pregador-linha">' + (foto ? '<img class="foto" alt="Foto de ' + esc(p.nome) + '" src="' + foto + '">' : '') +
      '<div class="txt"><b>' + esc(p.nome) + '</b>' + (emD ? ' <span class="etiqueta">★ Em destaque</span>' : '') +
      (p.frase ? '<br><small>“' + esc(p.frase) + '”</small>' : '') +
      (adm ? '<div class="acoes"><button class="btn mini ' + (emD ? 'sec' : '') + '" data-acao="destacar" data-id="' + esc(p.id) + '">' + (emD ? 'Em destaque' : 'Destacar') + '</button>' +
        '<button class="btn sec mini" data-acao="pregEditar" data-id="' + esc(p.id) + '">Editar</button>' +
        '<button class="btn perigo mini" data-acao="pregApagar" data-id="' + esc(p.id) + '">Excluir</button></div>' : '') +
      '</div></div>';
  }).join('') : '<div class="card"><p class="vazio">Nenhum pregador ainda. A ' + esc(rotuloCoord()) + ' adiciona os pregadores.</p></div>';
}

/* ----- Sorteio ----- */
function renderSorteio() {
  const lista = elegiveis(), enc = encontro();
  $('#infoEncontro').textContent = 'Encontro nº ' + enc + ' · ' + lista.length + (lista.length === 1 ? ' nome na roda' : ' nomes na roda');
  $('#avisoSorteio').hidden = adm;
  $('#contRoda').textContent = lista.length;
  const chip = (p, botao) => '<li>' + esc(nomeCurto(p.nome)) + (botao || '') + '</li>';
  $('#listaNaRoda').innerHTML = lista.length
    ? lista.map(p => chip(p, adm ? '<button data-acao="tirarRoda" data-id="' + esc(p.id) + '" aria-label="Tirar ' + esc(p.nome) + ' da roda">tirar</button>' : '')).join('')
    : vazio('Ninguém na roda ainda. Cadastre ou coloque um nome acima.');
  const forEnc = E.pessoas.filter(p => p.foraEncontro === enc).sort(ordem);
  $('#listaForaEnc').innerHTML = forEnc.length ? forEnc.map(p => chip(p)).join('') : vazio('Ninguém');
  const forRoda = E.pessoas.filter(p => p.naRoda === false && p.foraEncontro !== enc).sort(ordem);
  $('#listaForaRoda').innerHTML = forRoda.length
    ? forRoda.map(p => chip(p, adm ? '<button data-acao="voltarRoda" data-id="' + esc(p.id) + '">voltar</button>' : '')).join('') : vazio('Ninguém');

  const s = E.config.sorteio || {};
  const v = $('#vencedor');
  if (s.vencedorId && revelado && !girando) {
    v.hidden = false;
    v.innerHTML = '<p>Sorteado(a) deste encontro</p><p class="nomeV">' + esc(s.vencedorNome || '') + '</p>' +
      '<p>Leva ' + esc(textos().premio) + ' para casa. Fica fora do próximo encontro e volta no outro.</p>';
  } else v.hidden = true;
  $('#btnSortear').disabled = girando || lista.length < 1;
  desenharRoda();
}

/* ----- Roda ----- */
let revelado = false, girando = false, rotFinal = 0, primeiraConfig = true, ultimoEm;
function indiceVencedor() {
  const id = E.config.sorteio && E.config.sorteio.vencedorId;
  return id ? elegiveis().findIndex(p => p.id === id) : -1;
}

function desenharRoda() {
  const cv = $('#roda'); if (!cv) return;
  const g = cv.getContext('2d'), W = cv.width, C = W / 2, R = C - 8, T = tema();
  g.clearRect(0, 0, W, W);
  const lista = elegiveis(), n = lista.length;
  const win = revelado ? indiceVencedor() : -1;
  if (n === 0) {
    g.fillStyle = T.claro; g.beginPath(); g.arc(C, C, R, 0, 7); g.fill();
    g.fillStyle = T.escuro; g.font = '700 34px sans-serif'; g.textAlign = 'center';
    g.fillText('Sem nomes ainda', C, C - 110);
  } else {
    const passo = 2 * Math.PI / n, cores = [T.azul, misturar(T.azul, '#ffffff', .28), misturar(T.azul, '#ffffff', .52)];
    for (let i = 0; i < n; i++) {
      const centro = i * passo - Math.PI / 2, a0 = centro - passo / 2, a1 = centro + passo / 2;
      g.beginPath(); g.moveTo(C, C); g.arc(C, C, R, a0, a1); g.closePath();
      let cor = cores[i % 2]; if (n % 2 === 1 && i === n - 1 && n > 1) cor = cores[2];
      const fundo = i === win ? '#f2b632' : cor;
      g.fillStyle = fundo; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.stroke();
      if (n <= 28) {
        g.save(); g.translate(C, C); g.rotate(centro);
        const tam = Math.max(16, Math.min(34, Math.floor(2 * Math.PI * 200 / n * 0.5)));
        g.font = '700 ' + tam + 'px "Nunito Sans",sans-serif';
        g.textAlign = 'right'; g.textBaseline = 'middle';
        g.fillStyle = (i === win || luz(fundo) > 0.62) ? '#16304f' : '#fff';
        g.fillText(nomeCurto(lista[i].nome), R - 26, 0, R - 120);
        g.restore();
      }
    }
  }
  g.lineWidth = 8; g.strokeStyle = T.escuro; g.beginPath(); g.arc(C, C, R, 0, 7); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(C, C, 96, 0, 7); g.fill(); g.stroke();
  if (!girando) {
    cv.style.transition = 'none';
    cv.style.transform = 'rotate(' + (win >= 0 ? rotFinal : 0) + 'deg)';
  }
}

function girarPara(idx) {
  const el = $('#roda'), n = elegiveis().length, passo = 360 / n;
  rotFinal = -idx * passo + (Math.random() - 0.5) * passo * 0.6;
  const reduzido = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = reduzido ? 0.05 : 5.5;
  girando = true; revelado = false; renderSorteio();
  el.style.transition = 'none'; el.style.transform = 'rotate(0deg)'; void el.offsetWidth;
  el.style.transition = 'transform ' + dur + 's cubic-bezier(.12,.6,.1,1)';
  el.style.transform = 'rotate(' + (360 * 6 + rotFinal) + 'deg)';
  setTimeout(() => {
    girando = false; revelado = true; renderSorteio();
    const s = E.config.sorteio || {};
    toast('Sorteado(a): ' + (s.vencedorNome || ''));
  }, dur * 1000 + 150);
}

function tratarConfig(nova) {
  E.config = nova; E.ok.config = true;
  const s = nova.sorteio || {};
  if (primeiraConfig) { primeiraConfig = false; ultimoEm = s.em; revelado = !!s.vencedorId; if (revelado) rotFinal = -indiceVencedor() * (360 / Math.max(1, elegiveis().length)); }
  else if (s.em !== ultimoEm) {
    ultimoEm = s.em;
    const idx = indiceVencedor();
    if (s.vencedorId && idx >= 0) { atualizarTelas(); renderTudo(); girarPara(idx); return; }
    revelado = !!s.vencedorId && idx >= 0;
  }
  atualizarTelas(); renderTudo();
  if (abaPendente) abrir(abaPendente, false);
}

async function sortear() {
  if (girando || !exigirAdm()) return;
  const lista = elegiveis();
  if (!lista.length) { toast('Ninguém na roda ainda.'); return; }
  const s = E.config.sorteio || {};
  await salvar(async () => {
    if (s.encontro === encontro() && s.vencedorId) {
      if (!confirm('Já foi sorteado(a) ' + s.vencedorNome + ' neste encontro. Sortear de novo?')) return;
      await DB.atualizar('pessoas', s.vencedorId, { foraEncontro: null });
    }
    const sorteaveis = elegiveis();
    const buf = new Uint32Array(1); crypto.getRandomValues(buf);
    const w = sorteaveis[buf[0] % sorteaveis.length];
    await DB.atualizar('pessoas', w.id, { foraEncontro: encontro() + 1 });
    await DB.definir('config', 'sorteio', { encontro: encontro(), vencedorId: w.id, vencedorNome: w.nome, em: Date.now() });
  });
}
$('#btnSortear').addEventListener('click', sortear);

$('#btnNovoEncontro').addEventListener('click', async () => {
  if (!exigirAdm()) return;
  const prox = encontro() + 1;
  if (!confirm('Começar o encontro nº ' + prox + '? Quem ganhou o último sorteio fica fora deste novo encontro.')) return;
  await salvar(() => DB.definir('config', 'sorteio', { encontro: prox, vencedorId: null, vencedorNome: null, em: Date.now() }), 'Encontro nº ' + prox + ' começou.');
});

$('#formRapido').addEventListener('submit', async ev => {
  ev.preventDefault();
  if (!exigirAdm()) return;
  const nome = $('#nomeRapido').value.trim().replace(/\s+/g, ' ');
  if (!nome) return;
  if (await salvar(() => DB.adicionar('pessoas', { nome, papel: 'participante', naRoda: true, foraEncontro: null, criadoEm: Date.now() }), nome + ' entrou na roda.')) ev.target.reset();
});

/* =====================================================================
   PAINEL DA COORDENAÇÃO
   ===================================================================== */
function irCoord(idCard) {
  abrir('coord', false);
  const d = document.getElementById(idCard);
  if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }
}
const focoEm = sel => { const a = document.activeElement, el = $(sel); return !!(a && el && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };

/* ----- Publicações ----- */
function limparPub() {
  $('#formPub').reset(); $('#pubId').value = ''; $('#btnPubSalvar').textContent = 'Publicar';
  $('#btnPubCancelar').hidden = true; $('#pubSemImgBox').hidden = true;
}
$('#btnPubCancelar').addEventListener('click', limparPub);
$('#formPub').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  const id = $('#pubId').value, f = $('#pubImg').files[0];
  const d = { titulo: $('#pubTitulo').value.trim(), texto: $('#pubTexto').value.trim() };
  if (f) { try { d.imagem = await reduzirImagem(f, { max: 900, q: 0.75 }); } catch (e) { toast('Não consegui ler a imagem.'); return; } }
  else if (id && $('#pubSemImg').checked) d.imagem = '';
  const ok = id ? await salvar(() => DB.atualizar('publicacoes', id, d), 'Publicação atualizada.')
    : await salvar(() => DB.adicionar('publicacoes', Object.assign(d, { criadoEm: Date.now() })), 'Publicado! Já aparece na aba Principal.');
  if (ok) limparPub();
});
function renderPubAdm() {
  const pubs = E.publicacoes.slice().sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  $('#listaPubAdm').innerHTML = pubs.length ? pubs.map(p => li('<span><b>' + esc(p.titulo) + '</b>' + (imgSegura(p.imagem) ? ' <span class="etiqueta">com imagem</span>' : '') + '</span>' +
    '<span class="acoes"><button class="btn sec mini" data-acao="pubEditar" data-id="' + esc(p.id) + '">Editar</button>' +
    '<button class="btn perigo mini" data-acao="pubApagar" data-id="' + esc(p.id) + '">Apagar</button></span>')).join('') : vazio('Nenhuma publicação ainda');
}

/* ----- Agenda ----- */
function ajustarAg() { $('#agPregOutroBox').hidden = $('#agPreg').value !== '__outro'; }
$('#agPreg').addEventListener('change', ajustarAg);
function limparAg() {
  $('#formAg').reset(); $('#agId').value = ''; $('#btnAgSalvar').textContent = 'Salvar na agenda';
  $('#btnAgCancelar').hidden = true; renderAgSelect(); ajustarAg();
}
$('#btnAgCancelar').addEventListener('click', limparAg);
function renderAgSelect() {
  const sel = $('#agPreg'), atual = sel.value;
  sel.innerHTML = '<option value="">A definir</option>' + pregadores().map(p => '<option value="' + esc(p.id) + '">' + esc(p.nome) + '</option>').join('') +
    '<option value="__outro">Outra pessoa (escrever o nome)</option>';
  if ([...sel.options].some(o => o.value === atual)) sel.value = atual;
}
$('#formAg').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  const id = $('#agId').value, sel = $('#agPreg').value;
  const d = {
    data: $('#agData').value, hora: $('#agHora').value, titulo: $('#agTitulo').value.trim() || 'Grupo de Oração',
    local: $('#agLocal').value.trim(), palavra: $('#agPalavra').value.trim(), obs: $('#agObs').value.trim(),
    pregadorId: (sel && sel !== '__outro') ? sel : '', pregadorTexto: sel === '__outro' ? $('#agPregOutro').value.trim() : ''
  };
  if (!d.data) { toast('Escolha o dia.'); return; }
  const ok = id ? await salvar(() => DB.atualizar('agenda', id, d), 'Agenda atualizada.')
    : await salvar(() => DB.adicionar('agenda', Object.assign(d, { criadoEm: Date.now() })), 'Encontro colocado na agenda.');
  if (ok) limparAg();
});
function renderAgAdm() {
  const todas = E.agenda.slice().sort(porData);
  $('#listaAgAdm').innerHTML = todas.length ? todas.map(a => li('<span><b>' + esc(dataCurta(a.data)) + '</b> ' + esc(a.titulo || 'Grupo de Oração') + '</span>' +
    '<span class="acoes"><button class="btn sec mini" data-acao="agEditar" data-id="' + esc(a.id) + '">Editar</button>' +
    '<button class="btn perigo mini" data-acao="agApagar" data-id="' + esc(a.id) + '">Remover</button></span>')).join('') : vazio('Nenhum encontro na agenda');
}

/* ----- Pregadores ----- */
$('#pregAutoriza').addEventListener('change', () => { $('#pregFotoBox').hidden = !$('#pregAutoriza').checked; });
function limparPreg() {
  $('#formPreg').reset(); $('#pregId').value = ''; $('#btnPregSalvar').textContent = 'Salvar pregador';
  $('#btnPregCancelar').hidden = true; $('#pregFotoBox').hidden = true;
}
$('#btnPregCancelar').addEventListener('click', limparPreg);
$('#formPreg').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  const id = $('#pregId').value, autoriza = $('#pregAutoriza').checked, f = $('#pregFoto').files[0];
  const d = { nome: $('#pregNome').value.trim().replace(/\s+/g, ' '), frase: $('#pregFrase').value.trim(), autorizaFoto: autoriza };
  if (!autoriza) d.foto = '';
  else if (f) { try { d.foto = await reduzirImagem(f, { quadrado: 256, q: 0.82 }); } catch (e) { toast('Não consegui ler a foto.'); return; } }
  const ok = id ? await salvar(() => DB.atualizar('pessoas', id, d), 'Pregador atualizado.')
    : await salvar(() => DB.adicionar('pessoas', Object.assign(d, { papel: 'pregador', naRoda: true, foraEncontro: null, criadoEm: Date.now() })), 'Pregador adicionado.');
  if (ok) limparPreg();
});
function renderPregAdm() {
  const ps = pregadores();
  $('#listaPregAdm').innerHTML = ps.length ? ps.map(p => li('<span><b>' + esc(p.nome) + '</b>' + (fotoSegura(p) ? ' <span class="etiqueta">com foto</span>' : '') + '</span>' +
    '<span class="acoes"><button class="btn sec mini" data-acao="pregEditar" data-id="' + esc(p.id) + '">Editar</button>' +
    '<button class="btn perigo mini" data-acao="pregApagar" data-id="' + esc(p.id) + '">Excluir</button></span>')).join('') : vazio('Nenhum pregador ainda');
}

/* ----- Textos ----- */
const CAMPOS_TEXTO = { grupo: '#tGrupo', titulo: '#tTitulo', frase: '#tFrase', rodape: '#tRodape', premio: '#tPremio', rotuloCoord: '#tCoord' };
function preencherTextos() {
  if (focoEm('#formTextos')) return;
  const t = textos(); Object.keys(CAMPOS_TEXTO).forEach(k => { $(CAMPOS_TEXTO[k]).value = t[k]; });
}
$('#formTextos').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  const d = {}; Object.keys(CAMPOS_TEXTO).forEach(k => { d[k] = $(CAMPOS_TEXTO[k]).value.trim(); });
  await salvar(() => DB.definir('config', 'textos', d), 'Textos salvos.');
});

/* ----- Cores e imagem do topo ----- */
const CAMPOS_COR = { azul: '#cAzul', escuro: '#cEscuro', claro: '#cClaro', fundo: '#cFundo' };
function preencherCores() {
  if (focoEm('#formCores')) return;
  const t = tema(); Object.keys(CAMPOS_COR).forEach(k => { $(CAMPOS_COR[k]).value = t[k]; });
}
function coresDoForm() { const t = {}; Object.keys(CAMPOS_COR).forEach(k => { t[k] = $(CAMPOS_COR[k]).value; }); return t; }
$('#formCores').addEventListener('input', () => { aplicarTema(coresDoForm()); desenharRoda(); });
$('#formCores').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  await salvar(() => DB.definir('config', 'tema', coresDoForm()), 'Cores salvas.');
});

/* ----- Abas ----- */
function renderAbasBase() {
  if (focoEm('#listaAbasBase')) return;
  $('#listaAbasBase').innerHTML = ABAS_BASE.map(id => '<div class="linha-aba" data-id="' + id + '">' +
    '<input type="text" class="nome-in" value="' + esc(abaNome(id)) + '" aria-label="Nome da aba ' + esc(PADRAO.abas[id]) + '">' +
    '<label class="marcar"><input type="checkbox" class="vis"' + (abaVisivel(id) ? ' checked' : '') + (id === 'principal' ? ' disabled' : '') + '> Visível</label>' +
    '<button class="btn mini" data-acao="abaBaseSalvar">Salvar</button></div>').join('');
}
function renderAbasExtra() {
  if (focoEm('#listaAbasExtra')) return;
  const abertos = new Set($$('#listaAbasExtra details[open]').map(d => d.dataset.id));
  const lista = E.abasextras.slice().sort(ordem);
  $('#listaAbasExtra').innerHTML = lista.length ? lista.map(a => {
    const blocos = Array.isArray(a.blocos) ? a.blocos : [];
    return '<details class="aba-extra" data-id="' + esc(a.id) + '"' + (abertos.has(a.id) ? ' open' : '') + '><summary>' + esc(a.nome) + (a.visivel === false ? ' (escondida)' : '') + '</summary>' +
      '<div class="linha-aba"><input type="text" class="nome-in" value="' + esc(a.nome) + '" aria-label="Nome da aba">' +
      '<label class="marcar"><input type="checkbox" class="vis"' + (a.visivel === false ? '' : ' checked') + '> Visível</label>' +
      '<button class="btn mini" data-acao="abaExtraSalvar" data-id="' + esc(a.id) + '">Salvar</button>' +
      '<button class="btn perigo mini" data-acao="abaExtraApagar" data-id="' + esc(a.id) + '">Apagar aba</button></div>' +
      '<h3 style="margin-top:12px">Conteúdo da aba</h3>' +
      (blocos.length ? blocos.map((b, i) => '<div class="bloco-adm"><span class="previa">' +
        (b.tipo === 'imagem' ? (imgSegura(b.valor) ? '<img alt="" src="' + imgSegura(b.valor) + '"> imagem' : 'imagem') : esc(String(b.valor || '').slice(0, 80))) + '</span>' +
        '<span class="acoes"><button class="btn sec mini" data-acao="blocoSubir" data-id="' + esc(a.id) + '" data-i="' + i + '" aria-label="Subir">↑</button>' +
        '<button class="btn sec mini" data-acao="blocoDescer" data-id="' + esc(a.id) + '" data-i="' + i + '" aria-label="Descer">↓</button>' +
        '<button class="btn perigo mini" data-acao="blocoApagar" data-id="' + esc(a.id) + '" data-i="' + i + '" aria-label="Apagar">✕</button></span></div>').join('')
        : '<p class="vazio">Sem conteúdo ainda.</p>') +
      '<label>Adicionar texto</label><textarea class="novo-texto" rows="3" placeholder="Escreva o texto"></textarea>' +
      '<button class="btn sec mini" style="margin-top:8px" data-acao="blocoAddTexto" data-id="' + esc(a.id) + '">Adicionar texto</button>' +
      '<label>Adicionar imagem</label><input type="file" class="nova-img" accept="image/*">' +
      '<button class="btn sec mini" style="margin:8px 0 12px" data-acao="blocoAddImg" data-id="' + esc(a.id) + '">Adicionar imagem</button></details>';
  }).join('') : '<p class="vazio">Você ainda não criou nenhuma aba nova.</p>';
}
$('#formNovaAba').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  const nome = $('#novaAbaNome').value.trim();
  if (await salvar(() => DB.adicionar('abasextras', { nome, visivel: true, blocos: [], criadoEm: Date.now() }), 'Aba criada. Agora coloque o conteúdo dela.')) ev.target.reset();
});
async function salvarBlocos(id, blocos, msg) {
  if (JSON.stringify(blocos).length > 900000) { toast('Essa aba ficou pesada demais. Use menos imagens ou imagens menores.'); return false; }
  const ok = await salvar(() => DB.atualizar('abasextras', id, { blocos }), msg);
  renderAbasExtra(); return ok;
}

/* ----- Funções e instrumentos ----- */
function renderFuncoes() {
  $('#listaFuncoes').innerHTML = funcoes().length ? funcoes().map(f => li('<span>' + esc(f.nome) + '</span><button class="btn perigo mini" data-acao="funcApagar" data-id="' + esc(f.id) + '">Tirar</button>')).join('')
    : vazio('Nenhuma função extra');
  $('#listaInstr').innerHTML = instrumentos().length ? instrumentos().map((n, i) => li('<span>' + esc(n) + '</span><button class="btn perigo mini" data-acao="instApagar" data-i="' + i + '">Tirar</button>')).join('')
    : vazio('Nenhum instrumento');
}
$('#formFuncao').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  const nome = $('#funcaoNome').value.trim(); if (!nome) return;
  const lista = [...funcoes(), { id: 'f_' + novoId(), nome }];
  if (await salvar(() => DB.definir('config', 'funcoes', { lista }), 'Função adicionada ao cadastro.')) ev.target.reset();
});
$('#formInstr').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  const nome = $('#instrNome').value.trim(); if (!nome) return;
  if (instrumentos().includes(nome)) { toast('Esse instrumento já está na lista.'); return; }
  if (await salvar(() => DB.definir('config', 'instrumentos', { lista: [...instrumentos(), nome] }), 'Instrumento adicionado.')) ev.target.reset();
});

/* ----- Músicas do site ----- */
function renderMusAdm() {
  const l = E.musicas.slice().sort(ordem);
  $('#listaMusAdm').innerHTML = l.length ? l.map(m => li('<span>' + esc(m.titulo) + ' <span class="etiqueta">' + esc(String(m.arquivo || '').slice(0, 30)) + '</span></span>' +
    '<button class="btn perigo mini" data-acao="musApagar" data-id="' + esc(m.id) + '">Tirar</button>')).join('') : vazio('Nenhuma música adicionada por aqui');
}
$('#formMus').addEventListener('submit', async ev => {
  ev.preventDefault(); if (!exigirAdm()) return;
  const titulo = $('#musTitulo').value.trim(), arquivo = $('#musArquivo').value.trim();
  if (!urlSegura(arquivo)) { toast('Escreva o nome do arquivo (ex.: musicas/louvor.mp3) ou um endereço https.'); return; }
  if (await salvar(() => DB.adicionar('musicas', { titulo, arquivo, criadoEm: Date.now() }), 'Música adicionada ao player.')) ev.target.reset();
});

function renderCoord() {
  if (!adm) return;
  renderPubAdm(); renderAgAdm(); renderPregAdm(); renderFuncoes(); renderMusAdm();
  renderAbasBase(); renderAbasExtra();
  if (!focoEm('#formAg')) renderAgSelect();
  preencherTextos(); preencherCores();
}

function renderTudo() {
  if (!pronto()) return;
  aplicarTema(); aplicarTextos(); aplicarCabecalho();
  renderAbas(); renderPapelCad();
  renderPrincipal(); renderAgenda(); renderServos(); renderMusicos(); renderPregadores(); renderSorteio();
  renderCoord(); aplicarAdm();
}

/* =====================================================================
   CLIQUES
   ===================================================================== */
async function apagarCom(colecao, id, pergunta, msg) {
  if (!exigirAdm()) return;
  if (confirm(pergunta)) await salvar(() => DB.remover(colecao, id), msg);
}

document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-acao]'); if (!b || b.type === 'checkbox') return;
  const a = b.dataset.acao, id = b.dataset.id;
  if (a === 'outra') { modoOutra = true; atualizarTelas(); window.scrollTo(0, 0); }
  else if (a === 'entrarCoord') { pedirLogin = true; atualizarTelas(); window.scrollTo(0, 0); }
  else if (a === 'voltarLogin') { pedirLogin = false; atualizarTelas(); }
  else if (a === 'sair') {
    await salvar(() => DB.admin.sair(), 'Você saiu da Coordenação.');
  }
  else if (a === 'irAgenda') abrir('agenda', true);
  else if (a === 'irCoord') irCoord(b.dataset.alvo);
  else if (a === 'euRoda') { const m = eu(); if (m) await salvar(() => DB.atualizar('pessoas', m.id, { naRoda: m.naRoda === false })); }
  else if (a === 'excluir') { const p = E.pessoas.find(x => x.id === id); if (p) await apagarCom('pessoas', id, 'Excluir o cadastro de ' + p.nome + '?', 'Cadastro excluído.'); }
  else if (a === 'tirarRoda') { if (exigirAdm()) await salvar(() => DB.atualizar('pessoas', id, { naRoda: false })); }
  else if (a === 'voltarRoda') { if (exigirAdm()) await salvar(() => DB.atualizar('pessoas', id, { naRoda: true })); }
  else if (a === 'destacar') { if (exigirAdm()) await salvar(() => DB.definir('config', 'destaque', { pregadorId: id }), 'Pregador em destaque.'); }
  else if (a === 'delCifra') await apagarCom('cifras', id, 'Apagar esta música do repertório?');
  else if (a === 'delTarefa') await salvar(() => DB.remover('tarefas', id));
  /* publicações */
  else if (a === 'pubEditar') {
    const p = E.publicacoes.find(x => x.id === id); if (!p || !exigirAdm()) return;
    $('#pubId').value = p.id; $('#pubTitulo').value = p.titulo || ''; $('#pubTexto').value = p.texto || '';
    $('#btnPubSalvar').textContent = 'Salvar alterações'; $('#btnPubCancelar').hidden = false;
    $('#pubSemImgBox').hidden = !imgSegura(p.imagem); $('#pubSemImg').checked = false;
    irCoord('cardPub');
  }
  else if (a === 'pubApagar') await apagarCom('publicacoes', id, 'Apagar esta publicação?', 'Publicação apagada.');
  /* agenda */
  else if (a === 'agEditar') {
    const x = E.agenda.find(y => y.id === id); if (!x || !exigirAdm()) return;
    renderAgSelect();
    $('#agId').value = x.id; $('#agData').value = x.data || ''; $('#agHora').value = x.hora || ''; $('#agTitulo').value = x.titulo || '';
    $('#agLocal').value = x.local || ''; $('#agPalavra').value = x.palavra || ''; $('#agObs').value = x.obs || '';
    $('#agPreg').value = x.pregadorId && pregadores().some(p => p.id === x.pregadorId) ? x.pregadorId : (x.pregadorTexto ? '__outro' : '');
    $('#agPregOutro').value = x.pregadorTexto || ''; ajustarAg();
    $('#btnAgSalvar').textContent = 'Salvar alterações'; $('#btnAgCancelar').hidden = false;
    irCoord('cardAgenda');
  }
  else if (a === 'agApagar') await apagarCom('agenda', id, 'Remover este encontro da agenda?', 'Encontro removido.');
  /* pregadores */
  else if (a === 'pregEditar') {
    const p = E.pessoas.find(x => x.id === id); if (!p || !exigirAdm()) return;
    $('#pregId').value = p.id; $('#pregNome').value = p.nome || ''; $('#pregFrase').value = p.frase || '';
    $('#pregAutoriza').checked = !!p.autorizaFoto; $('#pregFotoBox').hidden = !p.autorizaFoto;
    $('#btnPregSalvar').textContent = 'Salvar alterações'; $('#btnPregCancelar').hidden = false;
    irCoord('cardPreg');
  }
  else if (a === 'pregApagar') { const p = E.pessoas.find(x => x.id === id); if (p) await apagarCom('pessoas', id, 'Excluir o pregador ' + p.nome + '?', 'Pregador excluído.'); }
  /* textos / cores / imagem do topo */
  else if (a === 'textosPadrao') { if (exigirAdm() && confirm('Voltar todos os textos ao original?')) await salvar(() => DB.definir('config', 'textos', {}), 'Textos originais de volta.'); }
  else if (a === 'coresPadrao') { if (exigirAdm()) await salvar(() => DB.definir('config', 'tema', {}), 'Azul e branco de volta.'); }
  else if (a === 'usarImgTopo') {
    if (!exigirAdm()) return;
    const f = $('#imgTopo').files[0]; if (!f) { toast('Escolha uma imagem primeiro.'); return; }
    let img; try { img = await reduzirImagem(f, { max: 1200, q: 0.7 }); } catch (e) { toast('Não consegui ler a imagem.'); return; }
    if (await salvar(() => DB.definir('config', 'cabecalho', { imagem: img }), 'Imagem do topo trocada.')) $('#imgTopo').value = '';
  }
  else if (a === 'tirarImgTopo') { if (exigirAdm()) await salvar(() => DB.definir('config', 'cabecalho', {}), 'A igreja voltou ao topo.'); }
  /* abas */
  else if (a === 'abaBaseSalvar') {
    if (!exigirAdm()) return;
    const linha = b.closest('.linha-aba'), aid = linha.dataset.id;
    const nome = linha.querySelector('.nome-in').value.trim() || PADRAO.abas[aid];
    const visivel = aid === 'principal' ? true : linha.querySelector('.vis').checked;
    await salvar(() => DB.atualizar('config', 'abas', { [aid]: { nome, visivel } }), 'Aba salva.');
  }
  else if (a === 'abaExtraSalvar') {
    if (!exigirAdm()) return;
    const box = b.closest('details'), nome = box.querySelector('.nome-in').value.trim();
    if (!nome) { toast('A aba precisa de um nome.'); return; }
    await salvar(() => DB.atualizar('abasextras', id, { nome, visivel: box.querySelector('.vis').checked }), 'Aba salva.');
  }
  else if (a === 'abaExtraApagar') { const x = E.abasextras.find(y => y.id === id); if (x) await apagarCom('abasextras', id, 'Apagar a aba “' + x.nome + '” e tudo que tem nela?', 'Aba apagada.'); }
  else if (a === 'blocoAddTexto') {
    if (!exigirAdm()) return;
    const x = E.abasextras.find(y => y.id === id), t = b.closest('details').querySelector('.novo-texto'), v = t.value.trim();
    if (!x || !v) { toast('Escreva o texto primeiro.'); return; }
    if (await salvarBlocos(id, [...(x.blocos || []), { tipo: 'texto', valor: v }], 'Texto adicionado.')) t.value = '';
  }
  else if (a === 'blocoAddImg') {
    if (!exigirAdm()) return;
    const x = E.abasextras.find(y => y.id === id), inp = b.closest('details').querySelector('.nova-img'), f = inp.files[0];
    if (!x || !f) { toast('Escolha uma imagem primeiro.'); return; }
    let img; try { img = await reduzirImagem(f, { max: 900, q: 0.75 }); } catch (e) { toast('Não consegui ler a imagem.'); return; }
    if (await salvarBlocos(id, [...(x.blocos || []), { tipo: 'imagem', valor: img }], 'Imagem adicionada.')) inp.value = '';
  }
  else if (a === 'blocoApagar' || a === 'blocoSubir' || a === 'blocoDescer') {
    if (!exigirAdm()) return;
    const x = E.abasextras.find(y => y.id === id); if (!x) return;
    const l = [...(x.blocos || [])], i = +b.dataset.i;
    if (a === 'blocoApagar') l.splice(i, 1);
    else { const j = a === 'blocoSubir' ? i - 1 : i + 1; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; }
    await salvarBlocos(id, l);
  }
  /* funções / instrumentos / músicas */
  else if (a === 'funcApagar') { if (exigirAdm() && confirm('Tirar esta função do cadastro? Quem já escolheu aparece como Participante.')) await salvar(() => DB.definir('config', 'funcoes', { lista: funcoes().filter(f => f.id !== id) }), 'Função tirada.'); }
  else if (a === 'instApagar') { if (exigirAdm()) await salvar(() => DB.definir('config', 'instrumentos', { lista: instrumentos().filter((_, k) => k !== +b.dataset.i) }), 'Instrumento tirado.'); }
  else if (a === 'musApagar') await apagarCom('musicas', id, 'Tirar esta música do player?');
});

document.addEventListener('change', async ev => {
  const c = ev.target.closest('[data-acao=feita]'); if (!c) return;
  await salvar(() => DB.atualizar('tarefas', c.dataset.id, { feita: c.checked }));
});

$('#passarOracao').addEventListener('click', async () => {
  const off = (E.config.roda && E.config.roda.offset) || 0;
  await salvar(() => DB.definir('config', 'roda', { offset: off + 1 }));
});
$('#formTarefa').addEventListener('submit', async ev => {
  ev.preventDefault();
  const resp = E.pessoas.find(p => p.id === $('#tarefaResp').value);
  if (await salvar(() => DB.adicionar('tarefas', { texto: $('#tarefaTexto').value.trim(), respId: resp ? resp.id : '', respNome: resp ? nomeCurto(resp.nome) : '', feita: false, criadoEm: Date.now() }))) ev.target.reset();
});
$('#btnPesquisar').addEventListener('click', () => {
  const t = $('#cTitulo').value.trim(); if (!t) { toast('Escreva o nome da música primeiro.'); return; }
  window.open('https://www.google.com/search?q=' + encodeURIComponent(t + ' cifra'), '_blank', 'noopener');
});
$('#formCifra').addEventListener('submit', async ev => {
  ev.preventDefault();
  const m = eu();
  if (await salvar(() => DB.adicionar('cifras', { titulo: $('#cTitulo').value.trim(), tom: $('#cTom').value.trim(), cifra: $('#cTexto').value, autor: m ? m.nome : '', criadoEm: Date.now() }), 'Música salva no repertório.')) ev.target.reset();
});

/* =====================================================================
   PLAYER DE MÚSICA
   ===================================================================== */
let faixa = -1, arquivoAtual = '', pausadoPeloUsuario = false;
let favoritos = new Set(ls.get('gdo_fav', []));
const audio = $('#audio');

function sincronizarPlayer() {
  const L = listaMusicas();
  $('#btnPlay').disabled = !L.length; $('#btnMute').disabled = !L.length;
  if (!L.length) { faixa = -1; arquivoAtual = ''; }
  else {
    const i = L.findIndex(m => m.arquivo === arquivoAtual);
    faixa = i >= 0 ? i : (faixa >= 0 && faixa < L.length && !arquivoAtual ? faixa : 0);
    if (i < 0 && audio.paused) arquivoAtual = L[faixa].arquivo;
    if (i < 0 && !audio.paused) faixa = Math.min(faixa, L.length - 1);
    $('#tituloFaixa').textContent = L[Math.max(0, faixa)].titulo;
  }
  atualizarPlayer();
  if (!$('#playlist').hidden) renderPlaylist();
}

function iniciarPlayer() {
  $('#capa').addEventListener('click', abrirPlaylist);
  $('#tituloFaixa').addEventListener('click', abrirPlaylist);
  $('#fechaPlaylist').addEventListener('click', () => { $('#playlist').hidden = true; });
  $('#playlist').addEventListener('click', e => { if (e.target.id === 'playlist') $('#playlist').hidden = true; });
  $('#btnPlay').addEventListener('click', () => {
    if (!listaMusicas().length) return;
    if (audio.paused) { pausadoPeloUsuario = false; tocar(faixa < 0 ? 0 : faixa, true); } else { pausadoPeloUsuario = true; audio.pause(); }
  });
  $('#btnMute').addEventListener('click', () => { audio.muted = !audio.muted; atualizarPlayer(); });
  audio.addEventListener('play', atualizarPlayer);
  audio.addEventListener('pause', atualizarPlayer);
  audio.addEventListener('ended', () => { const L = listaMusicas(); if (L.length) tocar((faixa + 1) % L.length); });
  audio.addEventListener('error', () => { if (audio.src) toast('Não achei o arquivo ' + arquivoAtual + '.'); });
  $$('input[name=fp]').forEach(r => r.addEventListener('change', renderPlaylist));
  // a música começa no primeiro toque na tela (regra dos navegadores)
  const auto = e => {
    if (!listaMusicas().length) return;
    document.removeEventListener('pointerdown', auto);
    if (!pausadoPeloUsuario && audio.paused && !e.target.closest('#player,#playlist')) tocar(faixa < 0 ? 0 : faixa);
  };
  document.addEventListener('pointerdown', auto);
  sincronizarPlayer();
}

function tocar(i, mostrarErro) {
  const L = listaMusicas(); if (!L.length) return;
  if (i < 0 || i >= L.length) i = 0;
  const mudou = L[i].arquivo !== arquivoAtual || !audio.src;
  faixa = i; arquivoAtual = L[i].arquivo;
  if (mudou) audio.src = arquivoAtual;
  $('#tituloFaixa').textContent = L[i].titulo;
  const p = audio.play();
  if (p && p.catch) p.catch(() => { if (mostrarErro) toast('Não consegui tocar. Confira o arquivo da música.'); });
  atualizarPlayer(); renderPlaylist();
}

function atualizarPlayer() {
  $('#btnPlay').textContent = audio.paused ? 'Tocar' : 'Pausar';
  $('#btnMute').textContent = audio.muted ? 'Ativar som' : 'Silenciar';
  if (!listaMusicas().length) $('#tituloFaixa').textContent = 'Nenhuma música ainda';
}

function abrirPlaylist() { renderPlaylist(); $('#playlist').hidden = false; }

function renderPlaylist() {
  const L = listaMusicas();
  const so = document.querySelector('input[name=fp]:checked').value === 'fav';
  const itens = L.map((m, i) => ({ m, i })).filter(x => !so || favoritos.has(x.m.arquivo));
  $('#listaFaixas').innerHTML = !L.length
    ? '<li class="vazio" style="padding:12px 0">Ainda não há músicas. A ' + esc(rotuloCoord()) + ' adiciona as músicas na aba Coordenação.</li>'
    : itens.length ? itens.map(({ m, i }) => {
        const fav = favoritos.has(m.arquivo);
        return '<li class="' + (i === faixa ? 'tocando' : '') + '"><button class="faixa" data-faixa="' + i + '">' + (i + 1) + ' · ' + esc(m.titulo) + '</button>' +
          '<button class="estrela ' + (fav ? 'on' : '') + '" data-fav="' + i + '" aria-pressed="' + fav + '" aria-label="' + (fav ? 'Tirar dos favoritos: ' : 'Favoritar: ') + esc(m.titulo) + '">' + (fav ? '★' : '☆') + '</button></li>';
      }).join('')
    : '<li class="vazio" style="padding:12px 0">Você ainda não favoritou nenhuma música.</li>';
}
$('#listaFaixas').addEventListener('click', e => {
  const f = e.target.closest('[data-faixa]'), s = e.target.closest('[data-fav]');
  if (f) { pausadoPeloUsuario = false; tocar(+f.dataset.faixa, true); }
  if (s) {
    const m = listaMusicas()[+s.dataset.fav]; if (!m) return;
    favoritos.has(m.arquivo) ? favoritos.delete(m.arquivo) : favoritos.add(m.arquivo);
    ls.set('gdo_fav', [...favoritos]); renderPlaylist();
  }
});

iniciar();
