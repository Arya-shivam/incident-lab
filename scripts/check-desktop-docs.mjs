import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const docsRoot = path.join(root, 'docs');
const specPath = path.join(docsRoot, 'desktop', 'SPEC.md');
const learningRoot = path.join(docsRoot, 'learning');
const failures = [];

async function markdownFiles(directory) {
  const entries = await fs.readdir(directory, {withFileTypes: true});
  const nested = await Promise.all(entries.map(entry => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return markdownFiles(target);
    return entry.isFile() && entry.name.endsWith('.md') ? [target] : [];
  }));
  return nested.flat().sort();
}

function links(text) {
  return [...text.matchAll(/\[[^\]]*\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)].map(match => match[1]);
}

function anchors(text) {
  const values = new Set([...text.matchAll(/<a\s+id="([^"]+)"\s*>/g)].map(match => match[1]));
  const occurrences = new Map();
  for (const match of text.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const base = match[1].trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-');
    const count = occurrences.get(base) || 0;
    occurrences.set(base, count + 1);
    values.add(count ? `${base}-${count}` : base);
  }
  return values;
}

const files = [path.join(root, 'README.md'), ...await markdownFiles(docsRoot)];
const contents = new Map(await Promise.all(files.map(async file => [file, await fs.readFile(file, 'utf8')])));
const spec = contents.get(specPath);
assert(spec, 'The desktop specification must exist.');
const decisions = [...spec.matchAll(/^### (ADR-\d{3}):/gm)].map(match => match[1]);
const decisionSet = new Set(decisions);
if (decisionSet.size !== decisions.length) failures.push('Duplicate ADR identifiers in desktop specification.');
if (!decisions.length) failures.push('The desktop specification contains no ADRs.');
for (const id of decisions) {
  if (!anchors(spec).has(id.toLowerCase())) failures.push(`Missing explicit decision anchor: ${id}`);
  const start = spec.indexOf(`### ${id}:`);
  const next = spec.indexOf('\n### ADR-', start + 1);
  const record = spec.slice(start, next < 0 ? spec.length : next);
  for (const field of ['Status:', 'Choice:', 'Reason:', 'Alternative', 'Cost and proof:']) {
    if (!record.includes(field)) failures.push(`${id} is missing ${field}`);
  }
}

for (const [file, text] of contents) {
  const relative = path.relative(root, file);
  for (const id of new Set(text.match(/ADR-\d{3}/g) || [])) {
    if (!decisionSet.has(id)) failures.push(`${relative}: unknown decision ${id}`);
  }
  for (const link of links(text)) {
    if (/^[a-z][a-z\d+.-]*:/i.test(link)) continue;
    const [encodedTarget, encodedFragment] = link.split('#', 2);
    const target = encodedTarget ? path.resolve(path.dirname(file), decodeURIComponent(encodedTarget)) : file;
    try {
      const stat = await fs.stat(target);
      if (encodedFragment && stat.isFile() && target.endsWith('.md')) {
        const targetText = contents.get(target) ?? await fs.readFile(target, 'utf8');
        if (!anchors(targetText).has(decodeURIComponent(encodedFragment))) {
          failures.push(`${relative}: missing anchor in ${link}`);
        }
      }
    } catch (error) {
      failures.push(`${relative}: cannot resolve ${link} (${error.code || error.message})`);
    }
  }
}

const indexPath = path.join(learningRoot, 'README.md');
const index = contents.get(indexPath);
assert(index, 'The learning index must exist.');
const indexed = links(index).filter(link => /^\d+-[^/]+\.md$/.test(link));
const indexedPaths = new Set(indexed.map(link => path.resolve(learningRoot, link)));
const concepts = files.filter(file => path.dirname(file) === learningRoot && file !== indexPath);
if (indexedPaths.size !== indexed.length) failures.push('The learning index contains duplicate concept links.');
if (!concepts.length) failures.push('The learning library contains no concepts.');
const sections = ['Meaning', 'In Incident Lab', 'Why it matters', 'Failure example', 'Check your understanding', 'Related decisions'];
const referencedDecisions = new Set();
for (const file of concepts) {
  const relative = path.relative(root, file);
  const text = contents.get(file);
  if (!indexedPaths.has(file)) failures.push(`${relative}: concept is missing from the learning index.`);
  if (!/^\d+-[a-z0-9-]+\.md$/.test(path.basename(file))) failures.push(`${relative}: invalid concept filename.`);
  for (const section of sections) {
    const escaped = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`^## ${escaped}\\r?\\n+([^]*?)(?=^## |$)`, 'm');
    const match = text.match(pattern);
    if (!match || !match[1].trim()) failures.push(`${relative}: missing or empty ${section} section.`);
  }
  const references = text.match(/ADR-\d{3}/g) || [];
  if (!references.length) failures.push(`${relative}: no related architecture decision.`);
  references.forEach(id => referencedDecisions.add(id));
}
for (const id of decisions) {
  if (!referencedDecisions.has(id)) failures.push(`${id}: no learning file explains this decision.`);
}
if (indexedPaths.size !== concepts.length) failures.push('Learning index and concept file counts differ.');

if (failures.length) {
  failures.forEach(failure => console.error(failure));
  process.exitCode = 1;
} else {
  console.log(`Documentation checks passed: ${files.length} Markdown files, ${decisions.length} decisions, ${concepts.length} learning files.`);
}
