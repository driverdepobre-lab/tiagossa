/**
 * Lista adicionada pelo suporte: o administrador guarda, no painel, a lista que o
 * próprio cliente passou, e ela entra sozinha na conta dele ao abrir o site.
 * Só roda para quem entrou com login; mudar ou apagar no painel troca ou tira a lista.
 */
import { adicionarLista, baixarLista, linkDoFormulario, listas, removerLista } from '../services/minhasListas';

const CHAVE = 'iptv10-lista-suporte';

interface Estado { v: number; id: string | null }

function lerEstado(): Estado | null {
  try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch { return null; }
}
function gravarEstado(e: Estado): void {
  try { localStorage.setItem(CHAVE, JSON.stringify(e)); } catch { /* tenta de novo na próxima visita */ }
}

export async function aplicarListaRemota(): Promise<void> {
  try {
    const r = await fetch('/api/minha-lista', { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) return;
    const dado = await r.json() as { v: number; d: string; u: string; s: string };
    const estado = lerEstado();
    if ((estado?.v ?? 0) === dado.v) return;

    if (estado?.id && listas().some((l) => l.id === estado.id)) await removerLista(estado.id, false);

    if (!dado.d) { gravarEstado({ v: dado.v, id: null }); return; }
    const montado = linkDoFormulario(dado.d, dado.u, dado.s);
    if ('erro' in montado) return;
    try {
      const conteudo = await baixarLista(montado.link);
      const lista = await adicionarLista('Lista do suporte', montado.link, conteudo);
      gravarEstado({ v: dado.v, id: lista.id });
    } catch (erro) {
      // Lista que o cliente já tinha: só registra. Falha de rede: tenta de novo na próxima visita.
      if (erro instanceof Error && /já está adicionada/.test(erro.message)) gravarEstado({ v: dado.v, id: null });
    }
  } catch { /* sem rede ou sem login: nada a fazer */ }
}
