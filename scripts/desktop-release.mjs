import {createPrivateKey, createPublicKey, generateKeyPairSync, sign, createHash} from 'node:crypto';
import {mkdir, readFile, writeFile, copyFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';

const repo = 'Arya-shivam/incident-lab';
const publicPath = 'apps/desktop/internal/update/release.pub';
const secretName = 'DESKTOP_RELEASE_SIGNING_KEY';
const [action, version] = process.argv.slice(2);
const publicBytes = key => createPublicKey(key).export({format:'der', type:'spki'}).subarray(-32).toString('base64');
if (action === 'configure') {
  const dir = path.join(process.env.LOCALAPPDATA, 'IncidentLab', 'release-signing');
  const privatePath = path.join(dir, 'ed25519.pem');
  await mkdir(dir, {recursive:true});
  let privateKey;
  try {
    privateKey = createPrivateKey(await readFile(privatePath));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    privateKey = generateKeyPairSync('ed25519').privateKey;
    await writeFile(privatePath, privateKey.export({type:'pkcs8',format:'pem'}), {flag:'wx',mode:0o600});
  }
  const options = {encoding:'utf8', windowsHide:true};
  const existing = spawnSync('gh', ['secret','list','-R',repo,'--json','name'], options);
  if (existing.status !== 0) throw Error('Unable to read GitHub Actions secret names.');
  const key = publicBytes(privateKey);
  try {
    const previous = (await readFile(publicPath,'utf8')).trim();
    if (previous && previous !== key) throw Error('Existing public key differs from the local signing key.');
  } catch(error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!JSON.parse(existing.stdout).some(entry=>entry.name===secretName)) {
    const result = spawnSync('gh',['secret','set',secretName,'-R',repo],{
      ...options, input:privateKey.export({type:'pkcs8',format:'pem'}),
    });
    if (result.status !== 0) throw Error('Unable to configure the release signing secret.');
  }
  await writeFile(publicPath,key+'\n');
  console.log('Release signing key configured. Public verification key written.');
} else if (action === 'sign') {
  if (!/^[1-9]\d*$/.test(version) || !Number.isSafeInteger(Number(version))) throw Error('Invalid release number.');
  const key = createPrivateKey(process.env[secretName] ?? '');
  if (key.asymmetricKeyType !== 'ed25519' || publicBytes(key) !== (await readFile(publicPath,'utf8')).trim()) {
    throw Error('The private signing key does not match the app verification key.');
  }
  const folder = 'apps/desktop/build';
  const asset = 'IncidentLab-windows-x64.exe';
  const file = path.join(folder, asset);
  await copyFile(path.join(folder,'Incident Lab.exe'),file);
  const binary = await readFile(file);
  const manifest = Buffer.from(JSON.stringify({
    version:Number(version), platform:'windows-amd64', size:binary.length,
    sha256:createHash('sha256').update(binary).digest('hex'),
  }));
  await writeFile(path.join(folder,'desktop-update.json'), JSON.stringify({
    manifest:manifest.toString('base64'), signature:sign(null,manifest,key).toString('base64'),
  }));
} else throw Error('Use desktop-release.mjs configure or sign <version>.');
