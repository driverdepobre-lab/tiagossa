import type { Movie, MovieSource } from '../types/movie';
import { httpsFirst } from './sourceOrder';
import { hasEnabledStreamAddons, resolveAddonStreamsForTitle } from '../services/addons';

/**
 * `/api/stream` só decide o destino ao ser chamado e pode cair em playlist HLS.
 * Sem o endereço final o player não reconhece o HLS e o navegador recusa o vídeo.
 */
function ehEnderecoDinamico(url: string): boolean {
  try { return new URL(url).pathname === '/api/stream'; } catch { return false; }
}

export type ResolvedMovieSources = MovieSource[] & {
  somenteApp?: boolean;
};

/**
 * `null` quando o servidor afirma que não há vídeo (404): o episódio ainda não
 * saiu em lugar nenhum. Tocar o endereço mesmo assim dava "formato inválido".
 * Limite do provedor (503), rede ou demora mantêm a fonte para o player tentar.
 */
async function resolverDinamica(source: MovieSource, signal: AbortSignal): Promise<{ source: MovieSource | null; somenteApp?: boolean }> {
  try {
    const endereco = new URL(source.url);
    endereco.searchParams.set('json', '1');
    const response = await fetch(endereco.href, { signal });
    if (response.status === 404) {
      try {
        const body = await response.json();
        return { source: null, somenteApp: !!body?.somenteApp };
      } catch {
        return { source: null, somenteApp: true };
      }
    }
    if (!response.ok) {
      return { source };
    }
    const data = await response.json();
    if (typeof data.url === 'string' && data.url) {
      return {
        source: { ...source, url: data.url },
        somenteApp: !!data.somenteApp,
      };
    }
    return {
      source,
      somenteApp: !!data.somenteApp,
    };
  } catch {
    return { source };
  }
}

/** Resolve ao abrir o título: URLs assinadas não ficam gravadas no catálogo. Fontes de addons/Debrid nunca vão ao proxy. */
export async function resolveVodSources(
  original: MovieSource[],
  signal: AbortSignal,
  movieContext?: Pick<Movie, 'type' | 'tmdbId' | 'imdbId' | 'addonMetaId' | 'seasonNumber' | 'episodeNumber'>,
): Promise<ResolvedMovieSources> {
  const temPendente = original.some((s) => s.url === 'addon-stream://pending');
  let baseOriginal = original.filter((s) => s.url !== 'addon-stream://pending');
  const precisaAddons =
    Boolean(movieContext) &&
    (temPendente || (hasEnabledStreamAddons() && !baseOriginal.some((s) => Boolean(s.addonId))));

  if (precisaAddons && movieContext) {
    try {
      const addonRes = await resolveAddonStreamsForTitle({
        tmdbId: movieContext.tmdbId,
        imdbId: movieContext.imdbId,
        addonMetaId: movieContext.addonMetaId,
        isSeries: movieContext.type === 'series',
        season: movieContext.seasonNumber,
        episode: movieContext.episodeNumber,
      });
      if (addonRes.sources.length > 0) {
        baseOriginal = [...baseOriginal, ...addonRes.sources];
      }
    } catch {
      /* falha ao consultar addons fica silenciosa e mantém demais fontes */
    }
  }

  let indicouSomenteApp = false;
  const resolvedDynamics = await Promise.all(baseOriginal.map(async source => {
    if (source.addonId || source.infoHash || source.url.startsWith('addon-debrid://')) {
      return source;
    }
    if (ehEnderecoDinamico(source.url)) {
      const res = await resolverDinamica(source, signal);
      if (res.somenteApp) indicouSomenteApp = true;
      return res.source;
    }
    return source;
  }));
  const sources = resolvedDynamics.filter((source): source is MovieSource => source !== null);
  const seen = new Set<string>();
  const finalSources: ResolvedMovieSources = httpsFirst(sources).filter(source => {
    if (seen.has(source.url)) return false;
    seen.add(source.url);
    return true;
  });
  finalSources.somenteApp = indicouSomenteApp;
  return finalSources;
}
