// Keeps source.json (a SideStore/AltStore source) pointed at the newest Endcord iOS IPA,
// so SideStore offers each Discord/Endcord update automatically.
import { writeFile, readFile } from 'node:fs/promises';

const headers = { 'user-agent': 'veil-source-updater', ...(process.env.GITHUB_TOKEN && { authorization: `Bearer ${process.env.GITHUB_TOKEN}` }) };
const rels = await (await fetch('https://api.github.com/repos/Endcord/endcord-mobile/releases?per_page=30', { headers })).json();
const rel = rels.find((r) => r.tag_name?.startsWith('ios-v') && !r.prerelease && r.assets?.some((a) => a.name === 'Endcord.ipa'));
if (!rel) throw new Error('no ios release with Endcord.ipa found');
const ipa = rel.assets.find((a) => a.name === 'Endcord.ipa');

const source = {
  name: 'Veil',
  identifier: 'io.github.vrehaanplays.veil',
  subtitle: 'Discord with Endcord + Veil',
  apps: [{
    name: 'Discord (Endcord)',
    bundleIdentifier: 'com.hammerandchisel.discord',
    developerName: 'Endcord',
    subtitle: 'Modded Discord',
    localizedDescription: 'Discord with the Endcord mod. Install the Veil plugin from the plugins menu.',
    iconURL: 'https://vrehaanplays.github.io/veil-plugin/icon.png',
    versions: [{
      version: rel.tag_name.replace('ios-v', ''),
      date: rel.published_at,
      downloadURL: ipa.browser_download_url,
      size: ipa.size,
      minOSVersion: '16.0',
    }],
  }],
};

const next = JSON.stringify(source, null, 2) + '\n';
let prev = '';
try { prev = await readFile('source.json', 'utf8'); } catch {}
if (prev !== next) { await writeFile('source.json', next); console.log('updated to', rel.tag_name); } else console.log('already current:', rel.tag_name);
