// Registro Gamer - servidor social (Cloudflare Workers + D1)
// Login com Google, Facebook, GitHub e Discord, curtidas, comentarios e moderacao.
//
// Precisa (em Settings do Worker):
//   Binding D1 ........ variavel DB
//   Segredos .......... SEGREDO (texto longo qualquer, assina as sessoes)
//                       GOOGLE_ID / GOOGLE_SEGREDO, FACEBOOK_ID / FACEBOOK_SEGREDO,
//                       GITHUB_ID / GITHUB_SEGREDO, DISCORD_ID / DISCORD_SEGREDO, TWITCH_ID / TWITCH_SEGREDO,
//                       STEAM_CHAVE (chave da Web API da Steam) ou, sem chave, a variavel STEAM_LOGIN = sim
//                       (rede sem ID e segredo simplesmente nao aparece no login)
//   Variavel .......... ADMINS = codigos de quem modera, separados por virgula (ex.: google:1234)
//                       o codigo aparece na pagina /admin depois de entrar
//
// Rotas usadas pelo blog:
//   GET  /provedores                      redes disponiveis para login
//   GET  /auth/REDE/inicio?o=ORIGEM&k=K   abre o login da rede (numa janela popup)
//   GET  /auth/REDE/volta                 a rede devolve aqui; a sessao fica guardada para K
//   GET  /auth/resultado?k=K              o blog busca a sessao (uma vez so)
//   GET  /eu                              quem esta logado
//   GET  /resumo?p=ID1,ID2                curtidas e comentarios de cada post (+ o que eu curti)
//   POST /curtir {p, on}                  curtir / descurtir
//   GET  /comentarios?p=ID                comentarios do post
//   POST /comentar {p, u, texto, resp}    novo comentario (resp = responde a outro)
//   POST /apagar {id}                     apaga comentario (o autor ou quem modera)
//   POST /banir {uid, on}                 bloqueia / desbloqueia alguem (quem modera)
//   POST /minha-conta/apagar              apaga a conta e tudo que a pessoa fez
//   GET  /admin, /privacidade, /exclusao-de-dados   paginas

const ORIGEM_BLOG = /^https:\/\/lucniemanngames\.blogspot\.[a-z.]+$/;
const NOME_BLOG = 'Registro Gamer';
const URL_BLOG = 'https://lucniemanngames.blogspot.com';
const SESSAO_DIAS = 60;
const MAX_TEXTO = 2000;
const LIMITE = { curtir: 120, comentar: 20, apagar: 60 };   // por pessoa, por hora

// ---------------------------------------------------------------- redes
const REDES = {
  google: {
    nome: 'Google',
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    escopo: 'openid profile',
    extra: { prompt: 'select_account' },
    async perfil(at) {
      const p = await getJson('https://openidconnect.googleapis.com/v1/userinfo', at);
      return { id: p.sub, nome: p.name || p.given_name, foto: p.picture };
    },
  },
  facebook: {
    nome: 'Facebook',
    auth: 'https://www.facebook.com/v21.0/dialog/oauth',
    token: 'https://graph.facebook.com/v21.0/oauth/access_token',
    escopo: 'public_profile',
    tokenGet: true,
    async perfil(at) {
      const p = await getJson('https://graph.facebook.com/v21.0/me?fields=id,name,picture.width(96).height(96)', at);
      return { id: p.id, nome: p.name, foto: p.picture && p.picture.data && p.picture.data.url };
    },
  },
  github: {
    nome: 'GitHub',
    auth: 'https://github.com/login/oauth/authorize',
    token: 'https://github.com/login/oauth/access_token',
    escopo: 'read:user',
    async perfil(at) {
      const p = await getJson('https://api.github.com/user', at);
      return { id: String(p.id), nome: p.name || p.login, foto: p.avatar_url };
    },
  },
  discord: {
    nome: 'Discord',
    auth: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    escopo: 'identify',
    async perfil(at) {
      const p = await getJson('https://discord.com/api/users/@me', at);
      return {
        id: p.id, nome: p.global_name || p.username,
        foto: p.avatar ? `https://cdn.discordapp.com/avatars/${p.id}/${p.avatar}.png?size=96` : null,
      };
    },
  },
  twitch: {
    nome: 'Twitch',
    auth: 'https://id.twitch.tv/oauth2/authorize',
    token: 'https://id.twitch.tv/oauth2/token',
    escopo: '',                                         // sem permissao extra: so nome e foto publicos
    async perfil(at, env) {
      const r = await fetch('https://api.twitch.tv/helix/users', { headers: { Authorization: 'Bearer ' + at, 'Client-Id': chave(env, 'twitch', 'ID') } });
      if (!r.ok) throw new Error('perfil ' + r.status);
      const p = ((await r.json()).data || [])[0] || {};
      return { id: p.id, nome: p.display_name || p.login, foto: p.profile_image_url };
    },
  },
};
const chave = (env, rede, tipo) => env[rede.toUpperCase() + '_' + tipo];
const redesAtivas = env => Object.keys(REDES).filter(r => chave(env, r, 'ID') && chave(env, r, 'SEGREDO'))
  .concat(env.STEAM_CHAVE || env.STEAM_LOGIN ? ['steam'] : []);
const NOMES_REDE = { steam: 'Steam' };
const nomeRede = r => (REDES[r] && REDES[r].nome) || NOMES_REDE[r] || r;

async function getJson(url, at) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + at, Accept: 'application/json', 'User-Agent': 'registro-gamer' } });
  if (!r.ok) throw new Error('perfil ' + r.status);
  return r.json();
}

// ---------------------------------------------------------------- banco
// cria as tabelas na primeira vez (uma vez so, mesmo com varios pedidos chegando juntos)
let preparando = null;
function preparar(db) {
  if (!preparando) preparando = db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS usuarios (id TEXT PRIMARY KEY, nome TEXT NOT NULL, foto TEXT, criado INTEGER NOT NULL, banido INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS curtidas (post TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS votos (post TEXT NOT NULL, uid TEXT NOT NULL, quando INTEGER NOT NULL, PRIMARY KEY (post, uid))'),
    db.prepare('CREATE INDEX IF NOT EXISTS votos_uid ON votos (uid)'),
    db.prepare('CREATE TABLE IF NOT EXISTS comentarios (id INTEGER PRIMARY KEY AUTOINCREMENT, post TEXT NOT NULL, url TEXT, uid TEXT NOT NULL, texto TEXT NOT NULL, resp INTEGER, quando INTEGER NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS comentarios_post ON comentarios (post)'),
    db.prepare('CREATE INDEX IF NOT EXISTS comentarios_uid ON comentarios (uid)'),
    db.prepare('CREATE TABLE IF NOT EXISTS freio (chave TEXT NOT NULL, hora INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (chave, hora))'),
    db.prepare('CREATE TABLE IF NOT EXISTS logins (k TEXT PRIMARY KEY, sessao TEXT NOT NULL, quando INTEGER NOT NULL)'),
  ]).catch(e => { preparando = null; throw e; });
  return preparando;
}

// ---------------------------------------------------------------- sessao assinada
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function hmac(env, txt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SEGREDO), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(txt)));
}
async function assinar(env, dados) {
  const corpo = b64u(new TextEncoder().encode(JSON.stringify(dados)));
  return corpo + '.' + await hmac(env, corpo);
}
async function conferir(env, token) {
  if (!token || token.indexOf('.') < 0) return null;
  const [corpo, ass] = token.split('.');
  if (await hmac(env, corpo) !== ass) return null;
  try {
    const d = JSON.parse(new TextDecoder().decode(deB64u(corpo)));
    return d.e && d.e > Date.now() ? d : null;
  } catch (e) { return null; }
}
async function usuarioDa(req, env) {
  const h = req.headers.get('Authorization') || '';
  const s = await conferir(env, h.replace(/^Bearer\s+/i, ''));
  if (!s || s.t !== 'sessao') return null;
  const u = await env.DB.prepare('SELECT id, nome, foto, banido FROM usuarios WHERE id = ?').bind(s.u).first();
  if (!u) return null;
  u.admin = ehAdmin(env, u.id);
  return u;
}
const ehAdmin = (env, uid) => (env.ADMINS || '').split(',').map(s => s.trim()).filter(Boolean).indexOf(uid) >= 0;

// ---------------------------------------------------------------- respostas
function json(dados, status, origem) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (origem) {
    h['Access-Control-Allow-Origin'] = origem;
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    h['Access-Control-Max-Age'] = '86400';
    h['Vary'] = 'Origin';
  }
  return new Response(dados === null ? null : JSON.stringify(dados), { status: status || 200, headers: h });
}
function html(corpo, status) {
  return new Response(corpo, { status: status || 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function freio(env, chaveF, max) {
  const hora = Math.floor(Date.now() / 3600000);
  const r = await env.DB.prepare('INSERT INTO freio (chave, hora, n) VALUES (?, ?, 1) ON CONFLICT (chave, hora) DO UPDATE SET n = n + 1 RETURNING n').bind(chaveF, hora).first();
  return r && r.n > max;
}
function faxina(env, ctx) {
  if (Math.random() > 0.02) return;
  const hora = Math.floor(Date.now() / 3600000);
  ctx.waitUntil(env.DB.batch([
    env.DB.prepare('DELETE FROM freio WHERE hora < ?').bind(hora - 2),
    env.DB.prepare('DELETE FROM logins WHERE quando < ?').bind(Date.now() - 15 * 60000),
  ]));
}

const ehPost = s => typeof s === 'string' && /^\d{1,25}$/.test(s);
const ehK = s => typeof s === 'string' && /^[a-f0-9]{32}$/.test(s);

// ---------------------------------------------------------------- login
async function inicioLogin(env, url, rede) {
  const o = url.searchParams.get('o') || '', k = url.searchParams.get('k') || '';
  if (!(ORIGEM_BLOG.test(o) || o === url.origin) || !ehK(k)) return html(pagina('Login', '<p>Endere\u00e7o inv\u00e1lido.</p>'), 400);
  const R = REDES[rede];
  const state = await assinar(env, { t: 'estado', r: rede, o, k, e: Date.now() + 15 * 60000 });
  const q = new URLSearchParams(Object.assign({
    client_id: chave(env, rede, 'ID'),
    redirect_uri: url.origin + '/auth/' + rede + '/volta',
    response_type: 'code',
    scope: R.escopo,
    state,
  }, R.extra || {}));
  return Response.redirect(R.auth + '?' + q, 302);
}

async function voltaLogin(env, url, rede) {
  const st = await conferir(env, url.searchParams.get('state'));
  const code = url.searchParams.get('code');
  if (!st || st.t !== 'estado' || st.r !== rede) return html(pagina('Login', '<p>O login expirou. Feche esta janela e tente de novo.</p>'), 400);
  if (!code) return html(fimLogin(null, st.o, 'O login foi cancelado.'));
  const R = REDES[rede];
  const corpo = new URLSearchParams({
    client_id: chave(env, rede, 'ID'), client_secret: chave(env, rede, 'SEGREDO'),
    code, grant_type: 'authorization_code', redirect_uri: url.origin + '/auth/' + rede + '/volta',
  });
  const t = R.tokenGet
    ? await fetch(R.token + '?' + corpo, { headers: { Accept: 'application/json' } })
    : await fetch(R.token, { method: 'POST', body: corpo, headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' } });
  const tj = await t.json().catch(() => ({}));
  if (!tj.access_token) return html(fimLogin(null, st.o, 'A rede recusou o login. Tente de novo.'));
  const p = await R.perfil(tj.access_token, env);
  return concluir(env, st, rede, p);
}

// grava (ou atualiza) a pessoa e entrega a sessao para o blog buscar
async function concluir(env, st, rede, p) {
  if (!p || !p.id) return html(fimLogin(null, st.o, 'N\u00e3o foi poss\u00edvel ler o perfil.'));
  const uid = rede + ':' + p.id;
  const nome = String(p.nome || 'Jogador').slice(0, 60);
  const foto = p.foto && /^https:\/\//.test(p.foto) ? String(p.foto).slice(0, 500) : null;
  await env.DB.prepare('INSERT INTO usuarios (id, nome, foto, criado) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET nome = excluded.nome, foto = excluded.foto')
    .bind(uid, nome, foto, Date.now()).run();
  const sessao = await assinar(env, { t: 'sessao', u: uid, e: Date.now() + SESSAO_DIAS * 86400000 });
  await env.DB.prepare('INSERT OR REPLACE INTO logins (k, sessao, quando) VALUES (?, ?, ?)').bind(st.k, sessao, Date.now()).run();
  return html(fimLogin(sessao, st.o, 'Pronto! Voc\u00ea entrou como ' + esc(nome) + '.'));
}

// ---- Steam: login por OpenID 2.0 (a Steam nao tem OAuth); nome e avatar vem da Web API
const STEAM_OPENID = 'https://steamcommunity.com/openid/login';
async function inicioSteam(env, url) {
  const o = url.searchParams.get('o') || '', k = url.searchParams.get('k') || '';
  if (!(ORIGEM_BLOG.test(o) || o === url.origin) || !ehK(k)) return html(pagina('Login', '<p>Endere\u00e7o inv\u00e1lido.</p>'), 400);
  const state = await assinar(env, { t: 'estado', r: 'steam', o, k, e: Date.now() + 15 * 60000 });
  const q = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': url.origin + '/auth/steam/volta?state=' + encodeURIComponent(state),
    'openid.realm': url.origin,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  return Response.redirect(STEAM_OPENID + '?' + q, 302);
}
async function voltaSteam(env, url) {
  const st = await conferir(env, url.searchParams.get('state'));
  if (!st || st.t !== 'estado' || st.r !== 'steam') return html(pagina('Login', '<p>O login expirou. Feche esta janela e tente de novo.</p>'), 400);
  const P = url.searchParams;
  if (P.get('openid.mode') !== 'id_res') return html(fimLogin(null, st.o, 'O login foi cancelado.'));
  // a resposta tem que voltar para este mesmo endereco e vir da Steam
  const volta = P.get('openid.return_to') || '';
  if (volta.split('?')[0] !== url.origin + '/auth/steam/volta' || P.get('openid.op_endpoint') !== STEAM_OPENID)
    return html(fimLogin(null, st.o, 'Resposta inv\u00e1lida da Steam.'));
  // confirma com a propria Steam que a assinatura e verdadeira
  const conf = new URLSearchParams();
  for (const [kk, v] of P) if (kk.indexOf('openid.') === 0) conf.set(kk, v);
  conf.set('openid.mode', 'check_authentication');
  const r = await fetch(STEAM_OPENID, { method: 'POST', body: conf, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  const txt = await r.text();
  const m = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{5,25})$/.exec(P.get('openid.claimed_id') || '');
  if (!/is_valid\s*:\s*true/.test(txt) || !m) return html(fimLogin(null, st.o, 'A Steam recusou o login. Tente de novo.'));
  let nome = null, foto = null;
  try {
    if (env.STEAM_CHAVE) {                              // com chave: Web API oficial
      const j = await (await fetch('https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=' + encodeURIComponent(env.STEAM_CHAVE) + '&steamids=' + m[1])).json();
      const pl = j && j.response && j.response.players && j.response.players[0];
      if (pl) { nome = pl.personaname; foto = pl.avatarmedium || pl.avatar; }
    }
    if (!nome) {                                        // sem chave: perfil publico em XML
      const x = await (await fetch('https://steamcommunity.com/profiles/' + m[1] + '/?xml=1', { headers: { 'User-Agent': 'registro-gamer' } })).text();
      const tag = t => { const r = new RegExp('<' + t + '>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))\\s*</' + t + '>').exec(x); return r ? (r[1] || r[2] || '').trim() : null; };
      nome = tag('steamID'); foto = tag('avatarMedium') || tag('avatarIcon');
    }
  } catch (e) {}
  return concluir(env, st, 'steam', { id: m[1], nome: nome || 'Jogador Steam', foto });
}

// pagina final do popup: avisa o blog (se der) e fecha; o blog tambem busca a sessao sozinho
function fimLogin(sessao, origem, msg) {
  return pagina('Login', `<p>${msg}</p><p class="m">Pode fechar esta janela.</p>
<script>
try { if (window.opener) window.opener.postMessage(${JSON.stringify({ rgLogin: sessao ? 1 : 0 })}, ${JSON.stringify(origem)}); } catch (e) {}
setTimeout(function(){ try { window.close(); } catch (e) {} }, ${sessao ? 600 : 2500});
</script>`);
}

function pagina(titulo, corpo) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)} - ${NOME_BLOG}</title>
<style>body{margin:0;background:#0d0d0d;color:#ccc;font:15px/1.6 Arial,sans-serif}main{max-width:760px;margin:0 auto;padding:32px 20px}
h1{color:#fff;font-size:22px}h2{color:#ddd;font-size:16px;margin-top:28px}a{color:#a87bff}.m{color:#666;font-size:13px}
button{font:inherit;cursor:pointer;border-radius:99px;border:1.5px solid rgba(255,255,255,.15);background:rgba(255,255,255,.05);color:#ddd;padding:8px 16px;margin:3px}
button:hover{border-color:rgba(155,89,255,.5)}table{width:100%;border-collapse:collapse;font-size:13px}td{border-top:1px solid #222;padding:8px 6px;vertical-align:top}
.b{color:#ff6b6b}code{background:#1a1a1a;padding:2px 6px;border-radius:4px;color:#fff}</style></head><body><main>${corpo}</main></body></html>`;
}

// ---------------------------------------------------------------- paginas fixas
function paginaPrivacidade() {
  return pagina('Privacidade', `<h1>Pol\u00edtica de privacidade</h1>
<p>O <a href="${URL_BLOG}">${NOME_BLOG}</a> permite entrar com uma conta do Google, Discord, GitHub, Steam, Twitch ou outra rede dispon\u00edvel no login, apenas para curtir e comentar postagens.</p>
<h2>O que guardamos</h2><p>O identificador da sua conta na rede escolhida, seu nome p\u00fablico e a foto de perfil, al\u00e9m dos coment\u00e1rios que voc\u00ea escreve e das postagens que curte. N\u00e3o guardamos e-mail, senha, lista de amigos nem qualquer outro dado.</p>
<h2>Para que usamos</h2><p>Somente para mostrar seu nome e foto ao lado dos seus coment\u00e1rios e contar as curtidas. Nada \u00e9 vendido ou compartilhado.</p>
<h2>Onde fica</h2><p>Os dados ficam no Cloudflare, servi\u00e7o que hospeda o sistema de curtidas e coment\u00e1rios do blog. O acesso da rede social \u00e9 usado uma \u00fanica vez, no momento do login, para ler nome e foto.</p>
<h2>Como apagar</h2><p>Nos coment\u00e1rios de qualquer postagem, com a conta conectada, use <b>Apagar meus dados</b>: sua conta, seus coment\u00e1rios e suas curtidas s\u00e3o apagados na hora. Veja tamb\u00e9m <a href="/exclusao-de-dados">exclus\u00e3o de dados</a>.</p>`);
}
function paginaExclusao() {
  return pagina('Exclus\u00e3o de dados', `<h1>Exclus\u00e3o de dados</h1>
<p>Para apagar tudo o que o ${NOME_BLOG} guarda sobre voc\u00ea (conta, nome, foto, coment\u00e1rios e curtidas):</p>
<ol><li>Abra qualquer postagem do <a href="${URL_BLOG}">blog</a> e v\u00e1 at\u00e9 os coment\u00e1rios.</li>
<li>Entre com a mesma rede que voc\u00ea usou antes.</li><li>Clique em <b>Apagar meus dados</b> e confirme.</li></ol>
<p>A exclus\u00e3o \u00e9 imediata e definitiva. Voc\u00ea tamb\u00e9m pode remover o acesso do ${NOME_BLOG} nas configura\u00e7\u00f5es de apps da sua rede social.</p>`);
}
function paginaAdmin() {
  return pagina('Modera\u00e7\u00e3o', `<style>
main{max-width:980px}
.eu{display:flex;align-items:center;gap:12px}.eu button{margin-left:auto}
#abas{display:flex;gap:6px;flex-wrap:wrap;margin:22px 0 6px;border-bottom:1px solid #222;padding-bottom:10px}
#abas button.on{border-color:#9B59FF;color:#fff;background:rgba(155,89,255,.15)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:14px 0}
.card{background:#141414;border:1px solid #222;border-radius:12px;padding:16px}.card b{display:block;font-size:28px;color:#fff}.card span{color:#777;font-size:13px}
table{margin-top:6px}th{text-align:left;color:#777;font-weight:400;padding:6px}
.selo{display:inline-block;font-size:11px;padding:1px 8px;border-radius:99px;border:1px solid var(--c);color:var(--c);vertical-align:1px}
.av{width:34px;height:34px;border-radius:50%;flex:none;object-fit:cover;background:#2a2a2a;display:inline-flex;align-items:center;justify-content:center;color:#999;font-weight:700}
.lin{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid #1e1e1e}
.cx{flex:1;min-width:0}.tx{color:#bbb;margin-top:4px;white-space:pre-wrap;overflow-wrap:anywhere}.dt{margin-left:auto;color:#555;font-size:12px;white-space:nowrap}
.ac{display:flex;flex-direction:column;gap:4px}.ac button{margin:0;font-size:12px;padding:5px 12px}
.filtros{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
.filtros input,.filtros select{font:inherit;background:#141414;border:1px solid #2a2a2a;color:#ddd;border-radius:8px;padding:8px 10px}.filtros input{flex:1;min-width:200px}
.rank{display:flex;gap:14px;align-items:center;padding:12px 14px;margin-top:6px;background:#141414;border:1px solid #222;border-radius:10px;cursor:pointer}
.rank:hover,.rank.on{border-color:rgba(155,89,255,.5)}.rank .n{color:#ff5c7a;font-weight:700;min-width:56px}.rank .pt{flex:1}.rank .seta{color:#555}
.quem{padding:0 14px 6px 40px}
</style>
<h1>Modera\u00e7\u00e3o</h1><div id="topo" class="m">Carregando...</div>
<nav id="abas" hidden><button data-aba="resumo">Resumo</button><button data-aba="comentarios">Coment\u00e1rios</button><button data-aba="curtidas">Curtidas</button><button data-aba="pessoas">Pessoas</button></nav>
<div id="corpo"></div><script src="/admin.js"></script>`);
}
const ADMIN_JS = String.raw`(function(){
  var API=location.origin,BLOG='__BLOG__',tok=null,eu=null,titulos={},aba='resumo',cache={};
  try{tok=localStorage.getItem('rgAdmin');}catch(e){}
  var REDES={google:'Google',facebook:'Facebook',github:'GitHub',discord:'Discord',steam:'Steam',twitch:'Twitch'};
  var COR={google:'#4DA6FF',facebook:'#4267B2',github:'#bbbbbb',discord:'#7289da',steam:'#66c0f4',twitch:'#9146ff'};
  function $(id){return document.getElementById(id);}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function rede(uid){return String(uid||'').split(':')[0];}
  function selo(uid){var r=rede(uid);return '<span class="selo" style="--c:'+(COR[r]||'#888')+'">'+esc(REDES[r]||r)+'</span>';}
  function data(ms){return ms?new Date(ms).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'}):'';}
  function ini(nome){return esc((nome||'?').charAt(0).toUpperCase());}
  function av(nome,foto){return foto?'<img class="av" src="'+esc(foto)+'" referrerpolicy="no-referrer" data-ini="'+ini(nome)+'">':'<span class="av">'+ini(nome)+'</span>';}
  // foto que nao carrega vira a inicial
  document.addEventListener('error',function(ev){var i=ev.target;if(i&&i.tagName==='IMG'&&i.classList.contains('av')){var s=document.createElement('span');s.className='av';s.textContent=i.getAttribute('data-ini')||'?';i.replaceWith(s);}},true);
  function chamar(m,cam,dados){
    var h={};if(dados) h['Content-Type']='application/json';if(tok) h.Authorization='Bearer '+tok;
    return fetch(API+cam,{method:m,headers:h,body:dados?JSON.stringify(dados):undefined}).then(function(r){
      return r.json().catch(function(){return {};}).then(function(j){if(!r.ok){j.status=r.status;throw j;}return j;});
    });
  }
  function k32(){var b=new Uint8Array(16);crypto.getRandomValues(b);return Array.prototype.map.call(b,function(x){return('0'+x.toString(16)).slice(-2);}).join('');}

  // titulos dos posts (feed do proprio blog)
  function carregarTitulos(){
    return new Promise(function(ok){
      var cb='rgT'+Date.now(),s=document.createElement('script');
      window[cb]=function(d){
        ((d.feed&&d.feed.entry)||[]).forEach(function(e){
          var m=/post-(\d+)/.exec(e.id.$t),link='';
          (e.link||[]).forEach(function(l){if(l.rel==='alternate') link=l.href;});
          if(m) titulos[m[1]]={t:e.title.$t,u:link};
        });
        ok();
      };
      s.onerror=function(){ok();};
      s.src=BLOG+'/feeds/posts/summary?alt=json-in-script&max-results=500&callback='+cb;
      document.head.appendChild(s);setTimeout(ok,6000);
    });
  }
  function post(id,url){
    var t=titulos[id],u=(t&&t.u)||(url?BLOG+url:'');
    var nome=t?t.t:'Post '+id;
    return u?'<a target="_blank" href="'+esc(u)+'">'+esc(nome)+'</a>':esc(nome);
  }

  // ---- login
  function entrar(r){
    var k=k32();window.open(API+'/auth/'+r+'/inicio?o='+encodeURIComponent(API)+'&k='+k,'rglogin','width=520,height=680');
    var n=0,t=setInterval(function(){
      if(++n>180){clearInterval(t);return;}
      fetch(API+'/auth/resultado?k='+k).then(function(x){return x.json();}).then(function(j){
        if(j.sessao){clearInterval(t);tok=j.sessao;try{localStorage.setItem('rgAdmin',tok);}catch(e){}inicio();}
      }).catch(function(){});
    },1200);
  }
  function sair(){tok=null;try{localStorage.removeItem('rgAdmin');}catch(e){}inicio();}
  window.rgEntrar=entrar;window.rgSair=sair;

  function inicio(){
    var topo=$('topo'),corpo=$('corpo');corpo.innerHTML='';$('abas').hidden=true;
    if(!tok){
      fetch(API+'/provedores').then(function(r){return r.json();}).then(function(p){
        topo.innerHTML='<p>Entre com a sua conta para moderar:</p>'+p.redes.map(function(r){return '<button onclick="rgEntrar(\''+r.id+'\')">'+esc(r.nome)+'</button>';}).join('');
      });
      return;
    }
    chamar('GET','/eu').then(function(u){
      eu=u;
      topo.innerHTML='<div class="eu">'+av(u.nome,u.foto)+'<div><b>'+esc(u.nome)+'</b> '+selo(u.id)+'<br><span class="m">seu c\u00f3digo: <code>'+esc(u.id)+'</code></span></div><button onclick="rgSair()">Sair</button></div>'
        +(u.admin?'':'<p class="b">Esta conta ainda n\u00e3o modera. No Cloudflare, coloque o c\u00f3digo acima na vari\u00e1vel ADMINS do Worker e recarregue esta p\u00e1gina.</p>');
      if(!u.admin) return;
      $('abas').hidden=false;
      carregarTitulos().then(function(){mostrar(aba);});
    }).catch(sair);
  }

  // ---- abas
  function mostrar(qual){
    aba=qual;
    Array.prototype.forEach.call(document.querySelectorAll('#abas button'),function(b){b.classList.toggle('on',b.getAttribute('data-aba')===qual);});
    $('corpo').innerHTML='<p class="m">Carregando...</p>';
    ({resumo:vResumo,comentarios:vComentarios,curtidas:vCurtidas,pessoas:vPessoas})[qual]();
  }
  document.addEventListener('click',function(ev){var b=ev.target.closest&&ev.target.closest('#abas button');if(b) mostrar(b.getAttribute('data-aba'));});

  function erro(){$('corpo').innerHTML='<p class="b">N\u00e3o foi poss\u00edvel carregar. Tente de novo.</p>';}

  function vResumo(){
    chamar('GET','/admin/resumo').then(function(j){
      var t=j.totais;
      var h='<div class="cards">'
        +card(t.comentarios,'coment\u00e1rios')+card(t.curtidas,'curtidas')+card(t.pessoas,'pessoas')+card(t.bloqueados,'bloqueadas')+'</div>'
        +'<h2>Por rede</h2><table><tr><th>Rede</th><th>Pessoas</th><th>Coment\u00e1rios</th><th>Curtidas</th></tr>'
        +j.porRede.map(function(r){return '<tr><td>'+selo(r.rede+':')+'</td><td>'+r.pessoas+'</td><td>'+r.comentarios+'</td><td>'+r.curtidas+'</td></tr>';}).join('')
        +'</table><h2>Atividade recente</h2><div id="ativ" class="m">Carregando...</div>';
      $('corpo').innerHTML=h;
      return Promise.all([chamar('GET','/admin/comentarios'),chamar('GET','/admin/curtidas-recentes')]);
    }).then(function(r){
      var ev=[];
      r[0].itens.slice(0,30).forEach(function(c){ev.push({q:c.quando,h:av(c.nome,c.foto)+'<div><b>'+esc(c.nome)+'</b> '+selo(c.uid)+' comentou em '+post(c.post,c.url)+'<div class="tx">'+esc(c.texto)+'</div></div>'});});
      r[1].itens.forEach(function(v){ev.push({q:v.quando,h:av(v.nome,v.foto)+'<div><b>'+esc(v.nome)+'</b> '+selo(v.uid)+' curtiu '+post(v.post)+'</div>'});});
      ev.sort(function(a,b){return b.q-a.q;});
      $('ativ').innerHTML=ev.length?ev.slice(0,40).map(function(e){return '<div class="lin">'+e.h+'<span class="dt">'+data(e.q)+'</span></div>';}).join(''):'Nada ainda.';
      $('ativ').className='';
    }).catch(erro);
  }
  function card(n,r){return '<div class="card"><b>'+n+'</b><span>'+r+'</span></div>';}

  var filtro={rede:'',texto:'',uid:''};
  function vComentarios(){
    chamar('GET','/admin/comentarios').then(function(j){
      cache.coms=j.itens;
      var redes={};j.itens.forEach(function(c){redes[rede(c.uid)]=1;});
      $('corpo').innerHTML='<div class="filtros"><input id="fTx" placeholder="Buscar no texto ou nome..." value="'+esc(filtro.texto)+'">'
        +'<select id="fRede"><option value="">Todas as redes</option>'+Object.keys(redes).map(function(r){return '<option value="'+r+'"'+(filtro.rede===r?' selected':'')+'>'+esc(REDES[r]||r)+'</option>';}).join('')+'</select>'
        +(filtro.uid?'<button id="fLimpa">Mostrando s\u00f3 uma pessoa \u2715</button>':'')+'</div><div id="lc"></div>';
      $('fTx').oninput=function(){filtro.texto=this.value;listaComs();};
      $('fRede').onchange=function(){filtro.rede=this.value;listaComs();};
      if($('fLimpa')) $('fLimpa').onclick=function(){filtro.uid='';vComentarios();};
      listaComs();
    }).catch(erro);
  }
  function listaComs(){
    var tx=filtro.texto.toLowerCase();
    var it=cache.coms.filter(function(c){
      return (!filtro.rede||rede(c.uid)===filtro.rede)&&(!filtro.uid||c.uid===filtro.uid)
        &&(!tx||(c.texto+' '+c.nome).toLowerCase().indexOf(tx)>=0);
    });
    $('lc').innerHTML='<p class="m">'+it.length+' coment\u00e1rio(s)</p>'+it.map(function(c){
      return '<div class="lin">'+av(c.nome,c.foto)+'<div class="cx"><b>'+esc(c.nome)+'</b> '+selo(c.uid)+(c.banido?' <span class="b">bloqueado</span>':'')
        +'<div class="m">em '+post(c.post,c.url)+' \u00b7 '+data(c.quando)+'</div><div class="tx">'+esc(c.texto)+'</div></div>'
        +'<div class="ac"><button data-apagar="'+c.id+'">Apagar</button>'+(eu&&c.uid===eu.id?'':'<button data-banir="'+esc(c.uid)+'" data-on="'+(c.banido?0:1)+'">'+(c.banido?'Desbloquear':'Bloquear')+'</button>')+'</div></div>';
    }).join('');
  }

  function vCurtidas(){
    Promise.all([chamar('GET','/admin/curtidas'),chamar('GET','/admin/curtidas-recentes')]).then(function(r){
      $('corpo').innerHTML='<h2>Posts mais curtidos</h2><p class="m">Clique num post para ver quem curtiu.</p>'
        +(r[0].itens.length?r[0].itens.map(function(p){return '<div class="rank" data-post="'+esc(p.post)+'"><span class="n">\u2665 '+p.n+'</span><span class="pt">'+post(p.post)+'</span><span class="seta">\u25be</span></div><div class="quem" id="q'+esc(p.post)+'" hidden></div>';}).join(''):'<p class="m">Nenhuma curtida ainda.</p>')
        +'<h2>\u00daltimas curtidas</h2>'+(r[1].itens.map(function(v){return '<div class="lin">'+av(v.nome,v.foto)+'<div class="cx"><b>'+esc(v.nome)+'</b> '+selo(v.uid)+' curtiu '+post(v.post)+'</div><span class="dt">'+data(v.quando)+'</span></div>';}).join('')||'<p class="m">Nada ainda.</p>');
    }).catch(erro);
  }
  document.addEventListener('click',function(ev){
    var rk=ev.target.closest&&ev.target.closest('.rank');
    if(!rk||ev.target.closest('a')) return;
    var id=rk.getAttribute('data-post'),q=$('q'+id);
    if(!q.hidden){q.hidden=true;rk.classList.remove('on');return;}
    q.hidden=false;rk.classList.add('on');q.innerHTML='<p class="m">Carregando...</p>';
    chamar('GET','/admin/curtidas?p='+encodeURIComponent(id)).then(function(j){
      q.innerHTML=j.itens.map(function(v){return '<div class="lin">'+av(v.nome,v.foto)+'<div class="cx"><b>'+esc(v.nome)+'</b> '+selo(v.uid)+'</div><span class="dt">'+data(v.quando)+'</span></div>';}).join('')||'<p class="m">Ningu\u00e9m.</p>';
    }).catch(function(){q.innerHTML='<p class="b">Erro ao carregar.</p>';});
  });

  function vPessoas(){
    chamar('GET','/admin/pessoas').then(function(j){
      $('corpo').innerHTML='<p class="m">'+j.itens.length+' pessoa(s) j\u00e1 entraram no blog.</p>'+j.itens.map(function(p){
        return '<div class="lin">'+av(p.nome,p.foto)+'<div class="cx"><b>'+esc(p.nome)+'</b> '+selo(p.id)+(p.banido?' <span class="b">bloqueado</span>':'')
          +'<div class="m">desde '+data(p.criado)+' \u00b7 '+p.ncom+' coment\u00e1rio(s) \u00b7 '+p.ncurt+' curtida(s) \u00b7 <code>'+esc(p.id)+'</code></div></div>'
          +'<div class="ac">'+(p.ncom?'<button data-vercom="'+esc(p.id)+'">Ver coment\u00e1rios</button>':'')
          +(eu&&p.id===eu.id?'':'<button data-banir="'+esc(p.id)+'" data-on="'+(p.banido?0:1)+'">'+(p.banido?'Desbloquear':'Bloquear')+'</button>')+'</div></div>';
      }).join('');
    }).catch(erro);
  }

  // ---- acoes
  document.addEventListener('click',function(ev){
    var a=ev.target.closest&&ev.target.closest('[data-apagar],[data-banir],[data-vercom]');if(!a) return;
    if(a.hasAttribute('data-vercom')){filtro={rede:'',texto:'',uid:a.getAttribute('data-vercom')};mostrar('comentarios');return;}
    if(a.hasAttribute('data-apagar')){
      if(!confirm('Apagar este coment\u00e1rio (e as respostas a ele)?')) return;
      chamar('POST','/apagar',{id:+a.getAttribute('data-apagar')}).then(function(){mostrar(aba);}).catch(function(){alert('N\u00e3o foi poss\u00edvel apagar.');});
      return;
    }
    var on=a.getAttribute('data-on')==='1';
    if(!confirm(on?'Bloquear esta pessoa? Os coment\u00e1rios dela somem do blog e ela n\u00e3o poder\u00e1 mais comentar nem curtir.':'Desbloquear esta pessoa? Os coment\u00e1rios dela voltam a aparecer.')) return;
    chamar('POST','/banir',{uid:a.getAttribute('data-banir'),on:on}).then(function(){mostrar(aba);}).catch(function(){alert('N\u00e3o foi poss\u00edvel.');});
  });

  inicio();
})();
`;

// ---------------------------------------------------------------- comentarios
async function listaComentarios(env, post) {
  const r = await env.DB.prepare(
    'SELECT c.id, c.uid, c.texto, c.resp, c.quando, u.nome, u.foto FROM comentarios c JOIN usuarios u ON u.id = c.uid WHERE c.post = ? AND u.banido = 0 ORDER BY c.id LIMIT 1000'
  ).bind(post).all();
  return r.results;
}

// ---------------------------------------------------------------- roteador
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cam = url.pathname.replace(/\/+$/, '') || '/';
    // GET da propria pagina de moderacao nao manda Origin: vale como mesma origem
    const origemReq = req.headers.get('Origin') || (req.headers.get('Sec-Fetch-Site') === 'same-origin' ? url.origin : '');
    const origem = (ORIGEM_BLOG.test(origemReq) || origemReq === url.origin) ? origemReq : null;

    if (req.method === 'OPTIONS') return json(null, origem ? 204 : 403, origem);

    // paginas abertas no navegador
    if (req.method === 'GET') {
      if (cam === '/privacidade') return html(paginaPrivacidade());
      if (cam === '/exclusao-de-dados') return html(paginaExclusao());
      if (cam === '/admin') return html(paginaAdmin());
      if (cam === '/admin.js') return new Response(ADMIN_JS.replace('__BLOG__', URL_BLOG), { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' } });
      if (cam === '/') return Response.redirect(URL_BLOG, 302);
    }
    if (!env.DB) return json({ erro: 'Banco D1 n\u00e3o ligado (vari\u00e1vel DB).' }, 500, origem);
    if (!env.SEGREDO) return json({ erro: 'Falta o segredo SEGREDO.' }, 500, origem);

    try {
      await preparar(env.DB);
      faxina(env, ctx);

      const mLogin = /^\/auth\/([a-z]+)\/(inicio|volta)$/.exec(cam);
      if (mLogin && req.method === 'GET') {
        if (redesAtivas(env).indexOf(mLogin[1]) < 0) return html(pagina('Login', '<p>Rede n\u00e3o dispon\u00edvel.</p>'), 404);
        if (mLogin[1] === 'steam') return mLogin[2] === 'inicio' ? await inicioSteam(env, url) : await voltaSteam(env, url);
        return mLogin[2] === 'inicio' ? await inicioLogin(env, url, mLogin[1]) : await voltaLogin(env, url, mLogin[1]);
      }

      // daqui para baixo, so o blog (ou a pagina de moderacao) pode chamar
      if (!origem) return json({ erro: 'origem' }, 403, null);

      if (cam === '/provedores') return json({ redes: redesAtivas(env).map(r => ({ id: r, nome: nomeRede(r) })), privacidade: url.origin + '/privacidade' }, 200, origem);

      if (cam === '/auth/resultado') {
        const k = url.searchParams.get('k');
        if (!ehK(k)) return json({ erro: 'k' }, 400, origem);
        const r = await env.DB.prepare('DELETE FROM logins WHERE k = ? RETURNING sessao').bind(k).first();
        return json({ sessao: r ? r.sessao : null }, 200, origem);
      }

      const eu = await usuarioDa(req, env);

      if (cam === '/eu') {
        if (!eu) return json({ erro: 'sessao' }, 401, origem);
        return json({ id: eu.id, nome: eu.nome, foto: eu.foto, admin: eu.admin, banido: !!eu.banido }, 200, origem);
      }

      if (cam === '/resumo' && req.method === 'GET') {
        const ids = [...new Set((url.searchParams.get('p') || '').split(',').filter(ehPost))].slice(0, 30);
        const c = {}; ids.forEach(id => { c[id] = { l: 0, k: 0 }; });
        let m = [];
        if (ids.length) {
          const q = ids.map(() => '?').join(',');
          const [l, k] = await env.DB.batch([
            env.DB.prepare(`SELECT post, n FROM curtidas WHERE post IN (${q})`).bind(...ids),
            env.DB.prepare(`SELECT c.post, COUNT(*) AS n FROM comentarios c JOIN usuarios u ON u.id = c.uid WHERE c.post IN (${q}) AND u.banido = 0 GROUP BY c.post`).bind(...ids),
          ]);
          l.results.forEach(x => { c[x.post].l = x.n; });
          k.results.forEach(x => { c[x.post].k = x.n; });
          if (eu) {
            const r = await env.DB.prepare(`SELECT post FROM votos WHERE uid = ? AND post IN (${q})`).bind(eu.id, ...ids).all();
            m = r.results.map(x => x.post);
          }
        }
        return json({ c, m }, 200, origem);
      }

      if (cam === '/comentarios' && req.method === 'GET') {
        const p = url.searchParams.get('p');
        if (!ehPost(p)) return json({ erro: 'post' }, 400, origem);
        const itens = (await listaComentarios(env, p)).map(c => ({
          id: c.id, uid: c.uid, rede: c.uid.split(':')[0], nome: c.nome, foto: c.foto, texto: c.texto, resp: c.resp, quando: c.quando,
        }));
        return json({ itens }, 200, origem);
      }

      // ---- painel de moderacao (so quem esta em ADMINS)
      if (cam.indexOf('/admin/') === 0 && req.method === 'GET') {
        if (!eu || !eu.admin) return json({ erro: 'permissao' }, 403, origem);
        const DB = env.DB;
        if (cam === '/admin/resumo') {
          const rd = c => `substr(${c}, 1, instr(${c}, ':') - 1)`;
          const [c, v, u, b, pu, pc, pv] = await DB.batch([
            DB.prepare('SELECT COUNT(*) AS n FROM comentarios'),
            DB.prepare('SELECT COUNT(*) AS n FROM votos'),
            DB.prepare('SELECT COUNT(*) AS n FROM usuarios'),
            DB.prepare('SELECT COUNT(*) AS n FROM usuarios WHERE banido = 1'),
            DB.prepare(`SELECT ${rd('id')} AS rede, COUNT(*) AS n FROM usuarios GROUP BY rede`),
            DB.prepare(`SELECT ${rd('uid')} AS rede, COUNT(*) AS n FROM comentarios GROUP BY rede`),
            DB.prepare(`SELECT ${rd('uid')} AS rede, COUNT(*) AS n FROM votos GROUP BY rede`),
          ]);
          const por = {};
          const somar = (res, campo) => res.results.forEach(x => { (por[x.rede] = por[x.rede] || { rede: x.rede, pessoas: 0, comentarios: 0, curtidas: 0 })[campo] = x.n; });
          somar(pu, 'pessoas'); somar(pc, 'comentarios'); somar(pv, 'curtidas');
          return json({
            totais: { comentarios: c.results[0].n, curtidas: v.results[0].n, pessoas: u.results[0].n, bloqueados: b.results[0].n },
            porRede: Object.values(por).sort((x, y) => y.pessoas - x.pessoas),
          }, 200, origem);
        }
        if (cam === '/admin/comentarios') {
          const r = await DB.prepare('SELECT c.id, c.post, c.url, c.uid, c.texto, c.quando, u.nome, u.foto, u.banido FROM comentarios c JOIN usuarios u ON u.id = c.uid ORDER BY c.id DESC LIMIT 1000').all();
          return json({ itens: r.results }, 200, origem);
        }
        if (cam === '/admin/curtidas') {
          const p = url.searchParams.get('p');
          if (p) {
            if (!ehPost(p)) return json({ erro: 'post' }, 400, origem);
            const r = await DB.prepare('SELECT v.uid, v.quando, u.nome, u.foto FROM votos v JOIN usuarios u ON u.id = v.uid WHERE v.post = ? ORDER BY v.quando DESC').bind(p).all();
            return json({ itens: r.results }, 200, origem);
          }
          const r = await DB.prepare('SELECT post, n FROM curtidas WHERE n > 0 ORDER BY n DESC LIMIT 500').all();
          return json({ itens: r.results }, 200, origem);
        }
        if (cam === '/admin/curtidas-recentes') {
          const r = await DB.prepare('SELECT v.post, v.uid, v.quando, u.nome, u.foto FROM votos v JOIN usuarios u ON u.id = v.uid ORDER BY v.quando DESC LIMIT 100').all();
          return json({ itens: r.results }, 200, origem);
        }
        if (cam === '/admin/pessoas') {
          const r = await DB.prepare('SELECT u.id, u.nome, u.foto, u.criado, u.banido, (SELECT COUNT(*) FROM comentarios c WHERE c.uid = u.id) AS ncom, (SELECT COUNT(*) FROM votos v WHERE v.uid = u.id) AS ncurt FROM usuarios u ORDER BY u.criado DESC LIMIT 2000').all();
          return json({ itens: r.results }, 200, origem);
        }
        return json({ erro: 'caminho' }, 404, origem);
      }

      if (req.method !== 'POST') return json({ erro: 'caminho' }, 404, origem);

      // ---- daqui para baixo: precisa estar logado
      if (!eu) return json({ erro: 'sessao' }, 401, origem);
      const b = await req.json().catch(() => ({})) || {};

      if (cam === '/minha-conta/apagar') {
        const meus = await env.DB.prepare('SELECT post FROM votos WHERE uid = ?').bind(eu.id).all();
        const ops = meus.results.map(v => env.DB.prepare('UPDATE curtidas SET n = MAX(n - 1, 0) WHERE post = ?').bind(v.post));
        ops.push(
          env.DB.prepare('DELETE FROM votos WHERE uid = ?').bind(eu.id),
          env.DB.prepare('UPDATE comentarios SET resp = NULL WHERE resp IN (SELECT id FROM comentarios WHERE uid = ?)').bind(eu.id),
          env.DB.prepare('DELETE FROM comentarios WHERE uid = ?').bind(eu.id),
          env.DB.prepare('DELETE FROM usuarios WHERE id = ?').bind(eu.id),
        );
        await env.DB.batch(ops);
        return json({ ok: true }, 200, origem);
      }

      if (eu.banido) return json({ erro: 'bloqueado' }, 403, origem);

      if (cam === '/curtir') {
        if (!ehPost(b.p)) return json({ erro: 'post' }, 400, origem);
        if (await freio(env, 'curtir:' + eu.id, LIMITE.curtir)) return json({ erro: 'devagar' }, 429, origem);
        const on = b.on !== false;
        if (on) {
          const r = await env.DB.prepare('INSERT OR IGNORE INTO votos (post, uid, quando) VALUES (?, ?, ?)').bind(b.p, eu.id, Date.now()).run();
          if (r.meta.changes) await env.DB.prepare('INSERT INTO curtidas (post, n) VALUES (?, 1) ON CONFLICT (post) DO UPDATE SET n = n + 1').bind(b.p).run();
        } else {
          const r = await env.DB.prepare('DELETE FROM votos WHERE post = ? AND uid = ?').bind(b.p, eu.id).run();
          if (r.meta.changes) await env.DB.prepare('UPDATE curtidas SET n = MAX(n - 1, 0) WHERE post = ?').bind(b.p).run();
        }
        const n = await env.DB.prepare('SELECT n FROM curtidas WHERE post = ?').bind(b.p).first('n');
        return json({ n: n || 0, on }, 200, origem);
      }

      if (cam === '/comentar') {
        const texto = String(b.texto || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
        if (!ehPost(b.p) || !texto) return json({ erro: 'Escreva alguma coisa.' }, 400, origem);
        if (texto.length > MAX_TEXTO) return json({ erro: 'Coment\u00e1rio muito longo (m\u00e1ximo ' + MAX_TEXTO + ' letras).' }, 400, origem);
        if (await freio(env, 'comentar:' + eu.id, LIMITE.comentar)) return json({ erro: 'Muitos coment\u00e1rios seguidos. Espere um pouco.' }, 429, origem);
        let resp = null;
        if (b.resp) {
          const pai = await env.DB.prepare('SELECT id, resp FROM comentarios WHERE id = ? AND post = ?').bind(Number(b.resp) || 0, b.p).first();
          if (pai) resp = pai.resp || pai.id;        // respostas ficam sob o comentario principal
        }
        const link = typeof b.u === 'string' && /^\/\d{4}\/\d{2}\/[\w.\-%]+\.html$/.test(b.u) ? b.u : null;
        const r = await env.DB.prepare('INSERT INTO comentarios (post, url, uid, texto, resp, quando) VALUES (?, ?, ?, ?, ?, ?) RETURNING id, quando')
          .bind(b.p, link, eu.id, texto, resp, Date.now()).first();
        return json({ id: r.id, uid: eu.id, rede: eu.id.split(':')[0], nome: eu.nome, foto: eu.foto, texto, resp, quando: r.quando }, 200, origem);
      }

      if (cam === '/apagar') {
        if (await freio(env, 'apagar:' + eu.id, LIMITE.apagar)) return json({ erro: 'devagar' }, 429, origem);
        const c = await env.DB.prepare('SELECT id, uid FROM comentarios WHERE id = ?').bind(Number(b.id) || 0).first();
        if (!c) return json({ ok: true }, 200, origem);
        if (c.uid !== eu.id && !eu.admin) return json({ erro: 'permissao' }, 403, origem);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM comentarios WHERE resp = ?').bind(c.id),     // as respostas vao junto
          env.DB.prepare('DELETE FROM comentarios WHERE id = ?').bind(c.id),
        ]);
        return json({ ok: true }, 200, origem);
      }

      if (cam === '/banir') {
        if (!eu.admin) return json({ erro: 'permissao' }, 403, origem);
        if (typeof b.uid !== 'string' || ehAdmin(env, b.uid)) return json({ erro: 'uid' }, 400, origem);
        await env.DB.prepare('UPDATE usuarios SET banido = ? WHERE id = ?').bind(b.on === false ? 0 : 1, b.uid).run();
        return json({ ok: true }, 200, origem);
      }

      return json({ erro: 'caminho' }, 404, origem);
    } catch (e) {
      return json({ erro: 'Servidor indispon\u00edvel. Tente de novo.' }, 503, origem);
    }
  },
};