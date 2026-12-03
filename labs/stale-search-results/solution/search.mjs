// A request may complete, but only the current user intent may publish a view.
export function createSearchController({search, render}) {
  let disposed = false;
  let generation = 0;
  async function setQuery(value) {
    if (disposed) return;
    const current = ++generation;
    const query = value.trim();
    if (!query) {
      render({query: '', items: [], loading: false, error: null});
      return;
    }
    render({query, items: [], loading: true, error: null});
    try {
      const items = await search(query);
      if (!disposed && current === generation) render({query, items, loading: false, error: null});
    } catch (error) {
      if (!disposed && current === generation) render({query, items: [], loading: false, error: error.message || String(error)});
    }
  }
  return {setQuery, dispose() { disposed = true; generation += 1; }};
}
