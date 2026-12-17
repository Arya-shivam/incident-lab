import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {catalog, getLab, loadLabs, publicLab} from '../apps/api/src/labs.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'apps/desktop/assets/catalog.json');
await loadLabs();
const cards = catalog();
const payload = {
  catalog: {
    domains: cards.filter(card => card.kind === 'domain').map(card => ({
      id: card.id, title: card.title, duration: card.duration, domain: card.domain,
      language: card.language, summary: card.summary, difficulty: card.difficulty,
      stack: card.stack, variants: card.variants ?? [{language: card.language, runtime: card.runtime}],
    })),
    incidents: cards.filter(card => card.kind === 'incident').map(card => ({
      id: card.id, title: card.title, duration: card.duration,
      alert: card.alert, impact: card.impact, severity: card.severity ?? '',
    })),
  },
  briefs: cards.map(card => {
    const lab = publicLab(getLab(card.id));
    return {id: lab.id, title: lab.title, scenario: lab.scenario, brief: lab.brief,
      objectives: lab.objectives, reproduction: lab.reproduction};
  }),
};
const text = JSON.stringify(payload, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (await fs.readFile(output, 'utf8') !== text) {
    throw new Error('Packaged catalog is stale. Run npm run desktop:catalog.');
  }
  console.log('Packaged catalog matches the validated lab manifests.');
} else {
  await fs.mkdir(path.dirname(output), {recursive: true});
  await fs.writeFile(output, text);
  console.log(`Packaged ${cards.length} public exercise cards and briefs.`);
}
