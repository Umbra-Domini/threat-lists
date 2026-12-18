// Builds urlhaus-hosts.txt (one host per line) from the URLhaus "online" feed.
// Run by the GitHub Action. The Auth-Key stays in a repository secret and never reaches the website.
import { writeFileSync } from 'node:fs';

const FEED = 'https://urlhaus.abuse.ch/downloads/text_online/';
const API_FALLBACK = 'https://urlhaus-api.abuse.ch/v1/urls/recent/';
const KEY = process.env.ABUSECH_AUTH_KEY;

// Big shared platforms. URLhaus may list one bad file on them, but the whole host is not bad.
const SHARED = [
  'github.com', 'githubusercontent.com', 'google.com', 'googleusercontent.com', 'googleapis.com',
  'dropbox.com', 'dropboxusercontent.com', 'discord.com', 'discordapp.com', 'discordapp.net',
  'mediafire.com', 'mega.nz', 'onedrive.live.com', 'sharepoint.com', 'amazonaws.com', 'cloudfront.net',
  'azureedge.net', 'windows.net', 'telegram.org', 't.me', 'pastebin.com', 'bit.ly', 'tinyurl.com'
];

const headers = {
  'User-Agent': 'Unmask-ThreatLists/1.0 (+https://un-mask.netlify.app)',
  ...(KEY ? { 'Auth-Key': KEY } : {}),
};

let urls = [];
const res = await fetch(FEED, { headers });

if (res.ok) {
  urls = (await res.text()).split('\n');
} else {
  console.warn(`URLhaus text feed answered with status ${res.status}. Trying API fallback...`);
  const apiRes = await fetch(API_FALLBACK, { headers });
  if (!apiRes.ok) {
    console.warn(`URLhaus API fallback answered with status ${apiRes.status}. Keeping the old list.`);
    process.exit(0);
  }
  const data = await apiRes.json();
  urls = (data.urls || [])
    .filter((u) => u && u.url_status === 'online' && u.url)
    .map((u) => u.url);
}

const hosts = new Set();
for (const raw of urls) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  let h;
  try { h = new URL(line).hostname.toLowerCase().replace(/\.$/, ''); } catch { continue; }
  if (h.startsWith('[')) continue; // IPv6
  if (!/^([a-z0-9-]+(\.[a-z0-9-]+)+|\d{1,3}(\.\d{1,3}){3})$/.test(h)) continue;
  if (SHARED.some((d) => h === d || h.endsWith('.' + d))) continue;
  hosts.add(h);
}

// A broken answer must never replace a good list.
if (hosts.size < 20) {
  console.warn(`Only ${hosts.size} hosts found. Keeping the old list.`);
  process.exit(0);
}

const out = ['# Hosts that URLhaus (abuse.ch) lists as serving malware. Rebuilt daily by GitHub Actions.',
  ...[...hosts].sort()].join('\n') + '\n';
writeFileSync('urlhaus-hosts.txt', out);
console.log(`Wrote ${hosts.size} hosts (${out.length} bytes).`);
