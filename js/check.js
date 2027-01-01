// The connection check: tries every step of linking two phones, all on this one phone.
import { Mail, services, newId } from './mail.js';
import { ICE } from './net.js';
const list = document.getElementById('list'), wait = ms => new Promise(r => setTimeout(r, ms));
function row(name) { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = name; b.textContent = '...'; li.append(a, b); list.append(li); return (ok, text) => { li.className = ok ? 'ok' : 'no'; b.textContent = text; return ok; }; }

/** Can this service carry a note from one address to another? */
async function service(s) {
  const done = row('Service: ' + new URL(s[1]).hostname), code = newId(), t = Date.now(); let got;
  const heard = new Promise(r => { got = r; });
  const a = await Mail.open(code, 'host', () => got(true), [s]), b = await Mail.open(code, 'guest', () => {}, [s]);
  const start = Date.now(); while (Date.now() - start < 10000 && !(a.up && b.up)) await wait(100);
  let r;
  if (!a.up || !b.up) r = done(false, 'Cannot reach it');
  else { const pad = 'x'.repeat(1500); for (let i = 0; i < 3 && !r; i++) { b.send('host', { k: 'test', pad }); r = await Promise.race([heard, wait(1800)]); } r = r ? done(true, `Works, ${Date.now() - t} ms`) : done(false, 'Connects, but loses notes' + (b.boxes[0].said ? ` (${b.boxes[0].said})` : '')); }
  a.close(); b.close(); return !!r;
}
/** Can two connections on this phone talk directly? */
async function direct() {
  const done = row('Direct phone link'); let a, b;
  try {
    a = new RTCPeerConnection(); b = new RTCPeerConnection(); a.onicecandidate = e => e.candidate && b.addIceCandidate(e.candidate).catch(() => {}); b.onicecandidate = e => e.candidate && a.addIceCandidate(e.candidate).catch(() => {});
    const dc = a.createDataChannel('x'), open = new Promise(r => { dc.onopen = () => r(true); });
    await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription); await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription);
    return (await Promise.race([open, wait(8000)])) ? done(true, 'Works') : done(false, 'Blocked by this browser or network');
  } catch (e) { return done(false, 'Not allowed: ' + e.message); } finally { a?.close(); b?.close(); }
}
/** Which kinds of path can this phone find to the outside? */
async function paths() {
  const out = row('Across the internet'), relay = row('Backup relay'), kinds = new Set(); let pc;
  try {
    pc = new RTCPeerConnection({ iceServers: ICE }); pc.onicecandidate = e => e.candidate && kinds.add(e.candidate.type || e.candidate.candidate.split(' ')[7]);
    pc.createDataChannel('x'); await pc.setLocalDescription(await pc.createOffer()); for (let i = 0; i < 80 && !(kinds.has('srflx') && kinds.has('relay')); i++) await wait(100);
  } catch { /* the rows below say so */ } finally { pc?.close(); }
  out(kinds.has('srflx'), kinds.has('srflx') ? 'Works' : 'Same Wi-Fi only'); relay(kinds.has('relay'), kinds.has('relay') ? 'Works' : 'Not available');
  return kinds;
}
const [ok, link, kinds] = await Promise.all([Promise.all(services().map(service)), direct(), paths()]);
const n = ok.filter(Boolean).length;
document.getElementById('sum').textContent = !n ? 'This network blocks every service that introduces the phones. Try mobile data or another Wi-Fi.' : !link ? 'This browser or network does not allow direct phone links. Try Chrome or Safari, or another network.' : kinds.has('srflx') || kinds.has('relay') ? 'This phone is ready to play with friends.' : 'This phone is ready to play with friends on the same Wi-Fi.';
