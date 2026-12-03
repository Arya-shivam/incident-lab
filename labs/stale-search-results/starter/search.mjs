// The browser and checker both use this controller. No DOM or networking globals are needed here.
// search(query) -> Promise<array>; render({query, items, loading, error}) updates the view.
export function createSearchController({search, render}) {
  let disposed = false;
  async function setQuery(value) {
    if (disposed) return;
    const query = value.trim();
    if (!query) {
      render({query: '', items: [], loading: false, error: null});
      return;
    }
    render({query, items: [], loading: true, error: null});
    try {
      const items = await search(query);
      if (!disposed) render({query, items, loading: false, error: null});
    } catch (error) {
      if (!disposed) render({query, items: [], loading: false, error: error.message || String(error)});
    }
  }
  return {setQuery, dispose() { disposed = true; }};
}
