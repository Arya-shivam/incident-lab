import { languages, type Domain, type Language } from '@incident-lab/shared';

export const domains = ['Backend', 'Database', 'Caching', 'Frontend', 'DevOps'] as const satisfies readonly Domain[];

export type DomainBrowse = {
  page: 'domains'; query: string; domain?: Domain; tool?: string; language?: Language; path?: 'go';
};
export type Browse = DomainBrowse | { page: 'incidents'; query: string };
export type Destination = Browse | { page: 'history' } | { page: 'environment' };
export type AttemptRoute = { page: 'attempt'; id: string; backTo?: Destination; review?: true };
export type PracticeRoute = Destination | AttemptRoute;

export const practiceHome: DomainBrowse = { page: 'domains', query: '' };

function parseDestination(path: string, params: URLSearchParams): Destination | undefined {
  if (path === 'history' || path === 'environment') return { page: path };
  const query = params.get('q') ?? '';
  if (path === 'practice/incidents') return { page: 'incidents', query };
  if (path !== 'practice/domains') return;
  return {
    page: 'domains', query,
    domain: domains.find(value => value === params.get('domain')),
    language: languages.find(value => value === params.get('language')),
    tool: params.get('tool') || undefined,
    path: params.get('path') === 'go' ? 'go' : undefined,
  };
}

function split(hash: string): [string, URLSearchParams] {
  const value = hash.replace(/^#/, '');
  const separator = value.indexOf('?');
  return separator < 0 ? [value, new URLSearchParams()] : [value.slice(0, separator), new URLSearchParams(value.slice(separator + 1))];
}

export function parsePracticeRoute(hash: string): PracticeRoute {
  const [path, params] = split(hash);
  const destination = parseDestination(path, params);
  if (destination) return destination;
  if (path.startsWith('attempt/')) {
    try {
      const id = decodeURIComponent(path.slice('attempt/'.length));
      if (id && !id.includes('/')) {
        const backTo = parseDestination(...split(params.get('back') ?? ''));
        return { page: 'attempt', id, backTo, review: params.get('review') === '1' ? true : undefined };
      }
    } catch { /* Malformed escape; fall back to Practice. */ }
  }
  return practiceHome;
}

export function practiceHash(route: PracticeRoute): string {
  const params = new URLSearchParams();
  let path: string = route.page;
  if (route.page === 'attempt') {
    path += `/${encodeURIComponent(route.id)}`;
    if (route.backTo) params.set('back', practiceHash(route.backTo).slice(1));
    if (route.review) params.set('review', '1');
  } else if (route.page === 'domains' || route.page === 'incidents') {
    path = `practice/${route.page}`;
    if (route.query) params.set('q', route.query);
    if (route.page === 'domains') {
      if (route.domain) params.set('domain', route.domain);
      if (route.tool) params.set('tool', route.tool);
      if (route.language) params.set('language', route.language);
      if (route.path) params.set('path', route.path);
    }
  }
  return `#${path}${params.size ? `?${params}` : ''}`;
}

export function rememberedBrowse(page: Browse['page']): Browse {
  try {
    const route = parsePracticeRoute(sessionStorage.getItem(`incident-lab.browse.${page}`) ?? '');
    if (route.page === page) return route;
  } catch { /* The URL remains sufficient when storage is unavailable. */ }
  return { page, query: '' };
}

export function rememberedPractice(): Browse {
  try {
    if (sessionStorage.getItem('incident-lab.lastPractice') === 'incidents') return rememberedBrowse('incidents');
  } catch { /* Fall back to the default tab. */ }
  return rememberedBrowse('domains');
}

export function rememberBrowse(route: Browse) {
  try {
    sessionStorage.setItem(`incident-lab.browse.${route.page}`, practiceHash(route));
    sessionStorage.setItem('incident-lab.lastPractice', route.page);
  } catch { /* The URL remains sufficient when storage is unavailable. */ }
}
