import {createSearchController} from './search.mjs';
const input = document.querySelector('#query');
const results = document.querySelector('#results');
const status = document.querySelector('#status');
const activity = document.querySelector('#activity');
function log(message) {
  const item = document.createElement('li');
  item.textContent = message;
  activity.prepend(item);
  while (activity.children.length > 12) activity.lastElementChild.remove();
}
const controller = createSearchController({
  async search(query) {
    log('Started “' + query + '”');
    const response = await fetch('/api/search?q=' + encodeURIComponent(query));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Search request failed');
    log('Completed “' + query + '” in simulated ' + data.delayMs + ' ms network delay');
    return data.items;
  },
  render(state) {
    status.classList.toggle('error', Boolean(state.error));
    status.textContent = state.error ? 'Could not search: ' + state.error : state.loading ? 'Searching “' + state.query + '”…' : state.query ? state.items.length + ' result(s) for “' + state.query + '”' : 'Type to search 8 operational guides.';
    results.replaceChildren(...state.items.map(item => {
      const row = document.createElement('li');
      const title = document.createElement('h3'); title.textContent = item.title;
      const excerpt = document.createElement('p'); excerpt.textContent = item.excerpt;
      const category = document.createElement('span'); category.textContent = item.category;
      row.append(title, excerpt, category); return row;
    }));
  }
});
input.addEventListener('input', () => { void controller.setQuery(input.value); });
document.querySelector('#reproduce').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  input.value = 'n'; input.dispatchEvent(new Event('input'));
  await new Promise(resolve => setTimeout(resolve, 100));
  input.value = 'node'; input.dispatchEvent(new Event('input'));
  await new Promise(resolve => setTimeout(resolve, 750));
  button.disabled = false;
});
window.addEventListener('pagehide', () => controller.dispose());
