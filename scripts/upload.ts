// Put a clip on YouTube: the video, with the title and description that npm run clip saved beside it.
//   npm run upload -- clips/2026-12-25-mossy.mp4 [--privacy private|unlisted|public]   (private unless told otherwise)
// Needs YT_CLIENT_ID, YT_CLIENT_SECRET and YT_REFRESH_TOKEN in the environment (README, "Daily YouTube clip").
import { appendFileSync, readFileSync } from 'fs';
import { parseArgs } from 'util';

const die = (msg: string): never => { console.error(msg); process.exit(1); };
const { values: opt, positionals: [file] } = parseArgs({ allowPositionals: true, options: { privacy: { type: 'string', default: 'private' } } });
if (!file?.endsWith('.mp4')) die('Usage: npm run upload -- <clip.mp4> [--privacy private|unlisted|public]');
if (!['private', 'unlisted', 'public'].includes(opt.privacy!)) die('--privacy is private, unlisted or public');
const secret = (k: string) => process.env[k]?.trim() || die(`${k} isn't set`);
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

async function accessToken(): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({
    client_id: secret('YT_CLIENT_ID'), client_secret: secret('YT_CLIENT_SECRET'), refresh_token: secret('YT_REFRESH_TOKEN'), grant_type: 'refresh_token' }) });
  const o = await res.json() as { access_token?: string; error?: string; error_description?: string };
  return o.access_token ?? die(`Google refused the sign-in: ${o.error} ${o.error_description ?? ''}${o.error === 'invalid_grant' ? '. YT_REFRESH_TOKEN has expired or been revoked: make a new one' : ''}`);
}

async function main() {
  const video = readFileSync(file), [title, , ...rest] = readFileSync(file.replace(/\.mp4$/, '.txt'), 'utf8').split('\n');
  const plain = (s: string) => s.replace(/[<>]/g, '').trim(); // YouTube refuses these two
  const body = {
    snippet: { title: plain(title).slice(0, 100), description: plain(rest.join('\n')), categoryId: '20', defaultLanguage: 'en' }, // 20: Gaming
    status: { privacyStatus: opt.privacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: false },
  };
  const auth = { Authorization: `Bearer ${await accessToken()}` }, size = video.length;
  const open = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=false', { method: 'POST', body: JSON.stringify(body),
    headers: { ...auth, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(size) } });
  const to = open.headers.get('location');
  if (!open.ok || !to) return die(`YouTube refused the upload (${open.status}): ${await open.text()}`);

  // one upload session, resumed where it broke off, so a dropped connection never posts the clip twice
  let from = 0, ask = false;
  for (let k = 0; k < 6; k++) {
    if (k) await wait(1000 * 2 ** k);
    const res = await fetch(to, ask ? { method: 'PUT', headers: { ...auth, 'Content-Range': `bytes */${size}` } }
      : { method: 'PUT', body: new Uint8Array(video.subarray(from)), headers: { ...auth, 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${from}-${size - 1}/${size}` } }).catch(() => null);
    if (res?.ok) {
      const v = await res.json() as { id: string; status?: { privacyStatus?: string } }, line = `https://youtube.com/shorts/${v.id} (${v.status?.privacyStatus ?? opt.privacy}): ${body.snippet.title}`;
      console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
      return;
    }
    if (res?.status === 308) { from = Number(/-(\d+)$/.exec(res.headers.get('range') ?? '')?.[1] ?? -1) + 1; ask = from >= size; }
    else if (!res || res.status >= 500) ask = true; // did it arrive? ask before sending more
    else return die(`YouTube refused the video (${res.status}): ${await res.text()}`);
  }
  die('YouTube kept dropping the upload. Check the channel before trying again.');
}
main().catch(e => die(e.stack ?? String(e)));
