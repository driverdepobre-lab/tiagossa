/**
 * Listas adicionadas pelo suporte: o administrador guarda, no painel, as listas que o
 * próprio cliente passou (canais ao vivo e, se houver, filmes e séries), e elas entram
 * sozinhas na conta dele ao abrir o site. Só roda para quem entrou com login; mudar ou
 * apagar no painel troca ou tira as listas.
 */
import { adicionarLista, baixarLista, linkDoFormulario, listas, removerLista } from '../services/minhasListas';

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

export async function aplicarListaRemota(): Promise<void> {
  try {
    const r = await fetch('/api/minha-lista', { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) return;
    const dado = await r.json() as { v: number; d: string; u: string; s: string; vd: string; vu: string; vs: string };
    const estado = lerEstado();
    if (estado && estado.v === dado.v) return;
    if (!estado && !dado.v) return;

    for (const id of estado?.ids ?? []) {
      if (listas().some((l) => l.id === id)) await removerLista(id, false);
    }

    const itens = [
      { nome: 'Canais (suporte)', d: dado.d, u: dado.u, s: dado.s },
      { nome: 'Filmes e séries (suporte)', d: dado.vd, u: dado.vu, s: dado.vs },
    ].filter((i) => i.d);

    const ids: string[] = [];
    let completo = true;
    for (const item of itens) {
      const montado = linkDoFormulario(item.d, item.u, item.s);
      if ('erro' in montado) { completo = false; continue; }
      try {
        const conteudo = await baixarLista(montado.link);
        const lista = await adicionarLista(item.nome, montado.link, conteudo);
        ids.push(lista.id);
      } catch (erro) {
        // Lista que o cliente já tinha conta como feita; falha de rede tenta de novo na próxima visita.
        if (!(erro instanceof Error && /já está adicionada/.test(erro.message))) completo = false;
      }
    }
    gravarEstado({ v: completo ? dado.v : -1, ids });
  } catch { /* sem rede ou sem login: nada a fazer */ }
}
