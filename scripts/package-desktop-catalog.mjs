import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {catalog, getLab, loadLabs, publicLab, starterFiles} from '../apps/api/src/labs.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'apps/desktop/assets/catalog.json');
await loadLabs();
const cards = catalog();

async function readTextFiles(dir, prefix = '') {
  const out = {};
  let entries;
  try {
    entries = await fs.readdir(dir, {withFileTypes: true});
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      Object.assign(out, await readTextFiles(full, rel));
    } else if (entry.isFile()) {
      out[rel] = await fs.readFile(full, 'utf8');
    }
  }
  return out;
}

function decodeBase64Files(encoded) {
  const out = {};
  for (const [k, v] of Object.entries(encoded)) {
    out[k] = Buffer.from(v, 'base64').toString('utf8');
  }
  return out;
}

const domains = [];
const incidents = [];
const briefs = [];

for (const card of cards) {
  const defaultLab = getLab(card.id);
  const requiresDocker = defaultLab.runtime === 'kubernetes' || (defaultLab.services?.length ?? 0) > 0;

  if (card.kind === 'domain') {
    domains.push({
      id: card.id,
      title: card.title,
      duration: card.duration,
      domain: card.domain,
      language: card.language,
      summary: card.summary,
      difficulty: card.difficulty,
      stack: card.stack,
      variants: card.variants ?? [{language: card.language, runtime: card.runtime}],
      requiresDocker,
    });
  } else {
    incidents.push({
      id: card.id,
      title: card.title,
      duration: card.duration,
      alert: card.alert,
      impact: card.impact,
      severity: card.severity ?? '',
    });
  }

  const pub = publicLab(defaultLab);
  const starter = {};
  let checkFiles = {};

  if (!requiresDocker && card.kind === 'domain') {
    const variants = card.variants ?? [{language: card.language, runtime: card.runtime}];
    for (const v of variants) {
      const variantLab = getLab(card.id, v.language);
      starter[v.language] = decodeBase64Files(await starterFiles(variantLab));
    }
    if (defaultLab.runtime === 'go') {
      checkFiles = await readTextFiles(path.join(root, 'labs', card.id, 'private'));
    }
  }

  briefs.push({
    id: pub.id,
    title: pub.title,
    scenario: pub.scenario,
    brief: pub.brief,
    objectives: pub.objectives,
    reproduction: pub.reproduction,
    hints: pub.hints ?? [],
    starter,
    checkFiles,
  });
}

const payload = {
  catalog: {domains, incidents},
  briefs,
};

const text = JSON.stringify(payload, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if ((await fs.readFile(output, 'utf8')) !== text) {
    throw new Error('Packaged catalog is stale. Run npm run desktop:catalog.');
  }
  console.log('Packaged catalog matches the validated lab manifests.');
} else {
  await fs.mkdir(path.dirname(output), {recursive: true});
  await fs.writeFile(output, text);
  console.log(`Packaged ${cards.length} public exercise cards and briefs.`);
}
