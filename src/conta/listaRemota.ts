/**
 * Listas adicionadas pelo suporte: o administrador guarda, no painel, as listas que o
 * próprio cliente passou (canais ao vivo e, se houver, filmes e séries), e elas entram
 * sozinhas na conta dele ao abrir o site. Só roda para quem entrou com login; mudar ou
 * apagar no painel troca ou tira as listas.
 */
import { adicionarLista, baixarLista, linkDoFormulario, listas, removerLista } from '../services/minhasListas';
import type { ConteudoDaLista } from '../services/minhasListas';

const CHAVE = 'iptv10-lista-suporte';

interface Estado { v: number; ids: string[] }

function lerEstado(): Estado | null {
  try {
    const e = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (!e) return null;
    // Versão anterior guardava um só id.
    return { v: Number(e.v) || 0, ids: Array.isArray(e.ids) ? e.ids : e.id ? [e.id] : [] };
  } catch { return null; }
}
function gravarEstado(e: Estado): void {
  try { localStorage.setItem(CHAVE, JSON.stringify(e)); } catch { /* tenta de novo na próxima visita */ }
}

/** Faixa de texto no rodapé, para o motivo de uma lista não ter carregado aparecer na tela. */
function avisar(texto: string): void {
  try {
    const caixa = document.createElement('div');
    caixa.textContent = texto;
    caixa.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;background:#222;color:#fff;padding:12px 14px;border-radius:8px;font:14px system-ui;box-shadow:0 2px 12px #0008';
    document.body.appendChild(caixa);
    window.setTimeout(() => caixa.remove(), 25_000);
  } catch { /* sem tela ainda */ }
}

const mensagem = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function aplicarListaRemota(): Promise<void> {
  try {
    const r = await fetch('/api/minha-lista', { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) return;
    const dado = await r.json() as { v: number; d: string; u: string; s: string; vd: string; vu: string; vs: string };
    const estado = lerEstado();
    if (estado && estado.v === dado.v) return;
    if (!estado && !dado.v) return;

    const itens = [
      { nome: 'Canais (suporte)', rotulo: 'canais', d: dado.d, u: dado.u, s: dado.s },
      { nome: 'Filmes e séries (suporte)', rotulo: 'filmes e séries', d: dado.vd, u: dado.vu, s: dado.vs },
    ].filter((i) => i.d);

    // Baixa tudo antes de mexer no que já está: se der erro, a lista de agora continua.
    const baixadas: { nome: string; link: string; conteudo: ConteudoDaLista }[] = [];
    const falhas: string[] = [];
    for (const item of itens) {
      const montado = linkDoFormulario(item.d, item.u, item.s);
      if ('erro' in montado) { falhas.push(`${item.rotulo}: ${montado.erro}`); continue; }
      try {
        baixadas.push({ nome: item.nome, link: montado.link, conteudo: await baixarLista(montado.link) });
      } catch (erro) {
        falhas.push(`${item.rotulo}: ${mensagem(erro)}`);
      }
    }

    const ids: string[] = [...(estado?.ids ?? [])];
    if (!falhas.length) {
      for (const id of ids.splice(0)) {
        if (listas().some((l) => l.id === id)) await removerLista(id, false);
      }
    }
    for (const item of baixadas) {
      try {
        const lista = await adicionarLista(item.nome, item.link, item.conteudo);
        ids.push(lista.id);
      } catch (erro) {
        // Lista que o cliente já tinha conta como feita.
        if (!/já está adicionada/.test(mensagem(erro))) falhas.push(`${item.nome}: ${mensagem(erro)}`);
      }
    }

    gravarEstado({ v: falhas.length ? -1 : dado.v, ids });
    if (falhas.length) avisar(`Não consegui carregar a lista do suporte (${falhas.join(' | ')}). Vou tentar de novo na próxima vez que abrir o site.`);
  } catch { /* sem rede ou sem login: nada a fazer */ }
}
