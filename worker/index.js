// Porteiro do site: login de clientes, painel /admin e banco D1.
const DIAS_SESSAO = 7;
const LIBERADOS = new Set(['/favicon.ico', '/favicon.png', '/logo-iptv10reais.png', '/robots.txt', '/manifest.webmanifest']);

let tabelasProntas = false;
async function preparar(db) {
  if (tabelasProntas) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS usuarios (id INTEGER PRIMARY KEY, login TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, sal TEXT NOT NULL, validade TEXT, ativo INTEGER NOT NULL DEFAULT 1)'),
    db.prepare('CREATE TABLE IF NOT EXISTS sessoes (token TEXT PRIMARY KEY, usuario_id INTEGER, expira INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS tentativas (ip TEXT NOT NULL, quando INTEGER NOT NULL)'),
  ]);
  for (const alteracao of ['ALTER TABLE usuarios ADD COLUMN lista TEXT', 'ALTER TABLE usuarios ADD COLUMN lista_v INTEGER NOT NULL DEFAULT 0']) {
    try { await db.prepare(alteracao).run(); } catch { /* a coluna já existe */ }
  }
  tabelasProntas = true;
}

const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const aleatorio = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
async function derivar(senha, sal) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: 50000 }, chave, 256));
}
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); // horário de Brasília
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function pagina(titulo, corpo, status = 200) {
  return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title>
<style>body{margin:0;background:#0d0f14;color:#eee;font:16px system-ui;padding:24px}main{max-width:720px;margin:8vh auto}input,button{font:inherit;padding:10px;margin:4px 0;border-radius:8px;border:1px solid #333;background:#171a22;color:#eee;box-sizing:border-box}button{background:#e50914;border:0;cursor:pointer}.login{max-width:320px;margin:auto}.login input,.login button{width:100%}.u{border-top:1px solid #333;padding:12px 0}form{display:inline}.login form{display:block}.erro{color:#ff8080}</style>
<main>${corpo}</main></html>`, { status, headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' } });
}
const telaLogin = (acao, comUsuario, erro = '', status = 200) => pagina(comUsuario ? 'Entrar · IPTV 10 Pila' : 'Administrador · IPTV 10 Pila', `<div class="login"><h1>IPTV 10 Pila</h1><p>${comUsuario ? 'Entre com seu usuário e senha' : 'Painel do administrador'}</p><p class="erro">${erro}</p>
<form method="post" action="${acao}">${comUsuario ? '<input name="login" placeholder="Usuário" required autocomplete="username">' : ''}<input name="senha" type="password" placeholder="Senha" required autocomplete="current-password"><button>Entrar</button></form></div>`, status);

const ir = (para, cookie) => new Response(null, { status: 303, headers: { location: para, ...(cookie ? { 'set-cookie': cookie } : {}) } });
const cookie = (nome, valor, segundos) => `${nome}=${valor}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${segundos}`;
const lerCookie = (req, nome) => (req.headers.get('cookie') || '').match(new RegExp(`(?:^|; )${nome}=([a-f0-9]+)`))?.[1];

async function criarSessao(db, usuarioId, nome) {
  const token = aleatorio();
  const segundos = DIAS_SESSAO * 86400;
  await db.prepare('DELETE FROM sessoes WHERE expira < ?').bind(Date.now()).run();
  await db.prepare('INSERT INTO sessoes VALUES (?,?,?)').bind(await sha(token), usuarioId, Date.now() + segundos * 1000).run();
  return cookie(nome, token, segundos);
}
async function ehAdmin(req, db) {
  const t = lerCookie(req, 'adm');
  return !!t && !!(await db.prepare('SELECT 1 AS ok FROM sessoes WHERE token=? AND usuario_id IS NULL AND expira>?').bind(await sha(t), Date.now()).first());
}
async function ehCliente(req, db) {
  const t = lerCookie(req, 'sessao');
  return !!t && !!(await db.prepare('SELECT 1 AS ok FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=? AND s.expira>? AND u.ativo=1 AND (u.validade IS NULL OR u.validade>=?)')
    .bind(await sha(t), Date.now(), hoje()).first());
}

async function usuarioDaSessao(req, db) {
  const t = lerCookie(req, 'sessao');
  if (!t) return null;
  return db.prepare('SELECT u.id, u.lista, u.lista_v FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=? AND s.expira>? AND u.ativo=1 AND (u.validade IS NULL OR u.validade>=?)')
    .bind(await sha(t), Date.now(), hoje()).first();
}

async function bloqueadoPorTentativas(db, ip) {
  await db.prepare('DELETE FROM tentativas WHERE quando < ?').bind(Date.now() - 15 * 60e3).run();
  const r = await db.prepare('SELECT COUNT(*) AS n FROM tentativas WHERE ip=?').bind(ip).first();
  return r.n >= 8;
}
const errou = (db, ip) => db.prepare('INSERT INTO tentativas VALUES (?,?)').bind(ip, Date.now()).run();

async function painel(db, aviso = '') {
  const { results } = await db.prepare('SELECT id,login,validade,ativo,lista FROM usuarios ORDER BY login').all();
  const linhas = results.map((u) => {
    const estado = !u.ativo ? 'bloqueado' : u.validade && u.validade < hoje() ? 'vencido' : 'ativo';
    const id = `<input type="hidden" name="id" value="${u.id}">`;
    let l = {};
    try { l = JSON.parse(u.lista || '{}'); } catch { /* sem lista */ }
    return `<div class="u"><b>${esc(u.login)}</b> — ${estado}<br>
<form method="post" action="/admin/editar">${id}<input type="date" name="validade" value="${esc(u.validade)}"><input type="password" name="senha" placeholder="Nova senha (opcional)" minlength="6" autocomplete="new-password"><button>Salvar</button></form>
<form method="post" action="/admin/lista">${id}<b>Canais ao vivo</b><br><input name="ld" placeholder="Link, catálogo ou servidor" value="${esc(l.d)}"><input name="lu" placeholder="Usuário (pode ficar vazio)" value="${esc(l.u)}"><input name="ls" placeholder="Senha (pode ficar vazio)" value="${esc(l.s)}"><br><b>Filmes e séries (opcional)</b><br><input name="vd" placeholder="Link, catálogo ou servidor" value="${esc(l.vd)}"><input name="vu" placeholder="Usuário (pode ficar vazio)" value="${esc(l.vu)}"><input name="vs" placeholder="Senha (pode ficar vazio)" value="${esc(l.vs)}"><br><button>Salvar listas do cliente</button></form>
<form method="post" action="/admin/bloquear">${id}<button>${u.ativo ? 'Bloquear' : 'Liberar'}</button></form>
<form method="post" action="/admin/excluir">${id}<label><input type="checkbox" required> confirmar</label> <button>Excluir</button></form></div>`;
  }).join('');
  return pagina('Painel · IPTV 10 Pila', `<h1>Acessos (${results.length})</h1><p class="erro">${aviso}</p>
<form method="post" action="/admin/criar"><input name="login" placeholder="Usuário" required><input name="senha" type="password" placeholder="Senha (mín. 6)" minlength="6" required autocomplete="new-password"><label> Válido até <input type="date" name="validade"></label> <button>Criar acesso</button></form>
<p>Sem data, o acesso não vence.</p>${linhas}<p><a href="/admin/sair" style="color:#aaa">Sair do painel</a></p>`);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const rota = url.pathname.replace(/\/+$/, '') || '/';
    if (LIBERADOS.has(rota) || rota.startsWith('/icons/')) return env.ASSETS.fetch(req);
    // Service worker mínimo: limpa o que o antigo guardou e deixa o navegador oferecer a instalação.
    // Não guarda nada, então o login continua valendo em todo acesso.
    if (rota === '/sw.js') {
      return new Response("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.map(n=>caches.delete(n)))).then(()=>self.clients.claim())));self.addEventListener('fetch',()=>{});",
        { headers: { 'content-type': 'text/javascript', 'cache-control': 'no-store' } });
    }

    const db = env.DB;
    await preparar(db);
    const post = req.method === 'POST';
    if (post && req.headers.get('origin') !== url.origin) return new Response('Origem inválida', { status: 403 });
    const form = post ? await req.formData() : null;
    const campo = (n) => String(form?.get(n) ?? '').trim();
    const ip = req.headers.get('cf-connecting-ip') || '?';
    const muitas = 'Muitas tentativas. Espere 15 minutos.';

    if (rota === '/login') {
      if (!post) return telaLogin('/login', true);
      if (await bloqueadoPorTentativas(db, ip)) return telaLogin('/login', true, muitas, 429);
      const u = await db.prepare('SELECT * FROM usuarios WHERE login=?').bind(campo('login').toLowerCase()).first();
      const certo = u && (await derivar(campo('senha'), u.sal)) === u.hash;
      if (!certo) { await errou(db, ip); return telaLogin('/login', true, 'Usuário ou senha incorretos.', 401); }
      if (!u.ativo || (u.validade && u.validade < hoje())) return telaLogin('/login', true, 'Acesso bloqueado ou vencido.', 403);
      return ir('/home', await criarSessao(db, u.id, 'sessao'));
    }
    if (rota === '/sair') return ir('/login', cookie('sessao', '', 0));

    if (rota === '/admin' || rota.startsWith('/admin/')) {
      if (!env.ADMIN_SENHA) return pagina('Painel · IPTV 10 Pila', '<p>Falta criar o segredo ADMIN_SENHA no Cloudflare.</p>', 500);
      if (rota === '/admin/entrar' && post) {
        if (await bloqueadoPorTentativas(db, ip)) return telaLogin('/admin/entrar', false, muitas, 429);
        if ((await sha(campo('senha'))) !== (await sha(env.ADMIN_SENHA.trim()))) { await errou(db, ip); return telaLogin('/admin/entrar', false, 'Senha incorreta.', 401); }
        return ir('/admin', await criarSessao(db, null, 'adm'));
      }
      if (!(await ehAdmin(req, db))) return telaLogin('/admin/entrar', false);
      if (rota === '/admin/sair') {
        await db.prepare('DELETE FROM sessoes WHERE token=?').bind(await sha(lerCookie(req, 'adm'))).run();
        return ir('/admin', cookie('adm', '', 0));
      }
      if (!post) return painel(db);
      const id = Number(campo('id'));
      const validade = campo('validade') || null;
      const senha = campo('senha');
      const derrubar = () => db.prepare('DELETE FROM sessoes WHERE usuario_id=?').bind(id).run();
      if (rota === '/admin/criar') {
        const login = campo('login').toLowerCase();
        if (!login || senha.length < 6) return painel(db, 'Preencha o usuário e uma senha de 6 caracteres ou mais.');
        if (await db.prepare('SELECT 1 AS ok FROM usuarios WHERE login=?').bind(login).first()) return painel(db, 'Esse usuário já existe.');
        const sal = aleatorio();
        await db.prepare('INSERT INTO usuarios (login,hash,sal,validade) VALUES (?,?,?,?)').bind(login, await derivar(senha, sal), sal, validade).run();
      } else if (rota === '/admin/editar') {
        await db.prepare('UPDATE usuarios SET validade=? WHERE id=?').bind(validade, id).run();
        if (senha) {
          if (senha.length < 6) return painel(db, 'Senha curta demais.');
          const sal = aleatorio();
          await db.prepare('UPDATE usuarios SET hash=?, sal=? WHERE id=?').bind(await derivar(senha, sal), sal, id).run();
          await derrubar();
        }
      } else if (rota === '/admin/lista') {
        const d = campo('ld'), vd = campo('vd');
        const nova = d || vd ? JSON.stringify({ d, u: campo('lu'), s: campo('ls'), vd, vu: campo('vu'), vs: campo('vs') }) : null;
        const atual = await db.prepare('SELECT lista FROM usuarios WHERE id=?').bind(id).first();
        if ((atual?.lista ?? null) !== nova) await db.prepare('UPDATE usuarios SET lista=?, lista_v=? WHERE id=?').bind(nova, Date.now(), id).run();
      } else if (rota === '/admin/bloquear') {
        await db.prepare('UPDATE usuarios SET ativo=1-ativo WHERE id=?').bind(id).run();
        await derrubar();
      } else if (rota === '/admin/excluir') {
        await derrubar();
        await db.prepare('DELETE FROM usuarios WHERE id=?').bind(id).run();
      }
      return ir('/admin');
    }

    if (rota === '/api/minha-lista') {
      const u = await usuarioDaSessao(req, db);
      if (!u) return new Response('{}', { status: 401, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
      let l = {};
      try { l = JSON.parse(u.lista || '{}'); } catch { /* sem lista */ }
      return new Response(JSON.stringify({ v: u.lista_v || 0, d: l.d || '', u: l.u || '', s: l.s || '', vd: l.vd || '', vu: l.vu || '', vs: l.vs || '' }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }

    if (rota === '/api/lista') {
      if (!(await ehCliente(req, db))) return new Response('Entre no site primeiro', { status: 401 });
      let alvo;
      try { alvo = new URL(url.searchParams.get('url') || ''); } catch { return new Response('Endereço inválido', { status: 400 }); }
      const nome = alvo.hostname.toLowerCase();
      const privado = /^(localhost|.*\.local|.*\.internal)$/.test(nome) || /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(nome) || nome.includes(':') || nome.startsWith('[');
      if (!['http:', 'https:'].includes(alvo.protocol) || privado) return new Response('Endereço não permitido', { status: 400 });
      try {
        const resp = await fetch(alvo.href, { headers: { 'user-agent': 'VLC/3.0.20 LibVLC/3.0.20', accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(25000) });
        if (!resp.ok) return new Response(`o servidor da lista respondeu ${resp.status} ao site (pode estar bloqueando o acesso)`, { status: 502 });
        return new Response(resp.body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
      } catch (erro) {
        return new Response(`o site não conseguiu falar com o servidor da lista (${String(erro && erro.message || erro).slice(0, 80)})`, { status: 502 });
      }
    }

    if (!(await ehCliente(req, db))) return ir('/login');
    const r = await env.ASSETS.fetch(req);
    const resposta = new Response(r.body, r);
    if (r.headers.get('content-type')?.includes('text/html')) resposta.headers.set('cache-control', 'no-store');
    return resposta;
  },
};
