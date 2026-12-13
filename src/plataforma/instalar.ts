/**
 * Botão "Instalar app": o Chrome (Android e computador) avisa por `beforeinstallprompt`
 * que o site pode ser instalado. Guardamos o aviso e o botão da barra o dispara com um
 * toque, igual ao "Instalar app" dos três pontinhos do navegador.
 * Não aparece se o site já está instalado, nem em navegadores que não oferecem isso.
 */
import { useSyncExternalStore } from 'react';

interface EventoInstalar extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let evento: EventoInstalar | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

const jaInstalado = (): boolean => {
  try {
    return window.matchMedia('(display-mode: standalone)').matches
      || window.matchMedia('(display-mode: fullscreen)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch { return false; }
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    evento = e as EventoInstalar;
    avisar();
  });
  window.addEventListener('appinstalled', () => {
    evento = null;
    avisar();
  });
}

function assinar(f: () => void): () => void {
  ouvintes.add(f);
  return () => { ouvintes.delete(f); };
}

/** Verdadeiro quando o navegador deixa instalar agora. */
export function usePodeInstalar(): boolean {
  return useSyncExternalStore(assinar, () => evento !== null && !jaInstalado(), () => false);
}

export async function instalarApp(): Promise<void> {
  const e = evento;
  if (!e) return;
  try {
    await e.prompt();
    await e.userChoice;
  } catch { /* a pessoa fechou a janela */ }
  // O aviso só vale uma vez; se ela recusou, o navegador manda outro depois.
  evento = null;
  avisar();
}
