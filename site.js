import config from '/config.js';
import { csvUrl, readTable, tidy, draw, short, parseCSV, NORTHEAST } from '/lib.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const baked = JSON.parse($('#baked').textContent);

/* ---------- live data ---------- */
const FILES = { extras: 'creator-extras', creators: 'creators', caseStudies: 'case-studies', brands: 'brands', numbers: 'numbers' };
let data = null;

const kept = {};
// The copy published with the site, fetched once.
const savedRows = (kind) => (kept[kind] ||= fetch(`/data/${FILES[kind]}.csv`).then((r) => r.text()).then((t) => readTable(kind, t).rows));

async function load(kind) {
  const saved = () => savedRows(kind);
  if (!config.sheets[kind]) return saved();
  try {
    const r = await fetch(csvUrl(config.sheets[kind]), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Google Sheets answered ${r.status}`);
    const { rows } = readTable(kind, await r.text());
    if (!rows.length) throw new Error('The sheet has no rows');
    return rows;
  } catch (e) {
    console.warn(`Could not read the ${kind} sheet, showing the saved copy.`, e);
    return saved();
  }
}

const ready = (async () => {
  const kinds = Object.keys(FILES);
  // "Cast your campaign" starts from the saved copy, so nobody waits for Google Sheets.
  if ($('.cast')) Promise.all([savedRows('creators'), savedRows('extras')]).then(([creators, extras]) => {
    if (data) return;
    data = tidy({ creators, extras, caseStudies: [], brands: [], numbers: [] }, config.lead);
    cast();
  }).catch(() => {});
  const rows = await Promise.all(kinds.map(load));
  data = tidy(Object.fromEntries(kinds.map((k, i) => [k, rows[i]])), config.lead, config.tagged);
  const wanted = new URLSearchParams(location.search).get('name');
  for (const el of $$('[data-live]')) {
    // Someone has already opened the full list or started a video here: leave it alone until the next visit.
    if (el.dataset.used || el.querySelector('iframe')) continue;
    const html = draw[el.dataset.live](data, baked, el.dataset.slug || wanted);
    // Compare as parsed HTML so unchanged parts of the page never flicker.
    const t = document.createElement('template');
    t.innerHTML = html;
    if (t.innerHTML !== el.innerHTML) el.innerHTML = html;
  }
  if (document.body.dataset.view) document.title = `${$('h1').textContent} | Madify`;
  // A link such as /our-creators/?lang=Assamese opens the list already filtered.
  for (const k of ['cat', 'loc', 'lang']) { const v = new URLSearchParams(location.search).get(k), box = $(`#${k}`); if (v && box) box.value = v; }
  const seek = new URLSearchParams(location.search).get('q'); if (seek && $('#find')) $('#find').value = seek;
  filter(); paint(); cast();
})().catch((e) => console.error(e));

// The moving faces can be paused.
$('#hold')?.addEventListener('click', (e) => {
  const held = $('.moving').classList.toggle('held');
  e.target.setAttribute('aria-pressed', held);
  e.target.textContent = held ? 'Play' : 'Pause';
});
$('#still')?.addEventListener('click', (e) => {
  const still = $('.stripbox').classList.toggle('still');
  e.target.setAttribute('aria-pressed', still);
  e.target.textContent = still ? 'Play' : 'Pause';
});

// A photo that can't load becomes the creator's initials.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName === 'IMG' && img.closest('.strip,.slabs,.reel')) return img.remove();
  if (img.tagName !== 'IMG' || !img.closest('.pic,.portrait,.castfaces,.wall')) return;
  img.replaceWith(Object.assign(document.createElement('span'), { className: 'noimg', textContent: img.alt.split(/\s+/).map((w) => w[0]).slice(0, 2).join('') }));
}, true);

/* ---------- campaign videos ---------- */
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-play]');
  if (!a || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  a.replaceWith(Object.assign(document.createElement('iframe'), { src: a.dataset.play, className: a.dataset.play.includes('youtube') ? 'yt' : '', title: `Video by ${$('b', a).textContent}`, allow: 'autoplay; encrypted-media; fullscreen', allowFullscreen: true }));
});

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-all]');
  if (!b) return;
  const live = b.closest('[data-live]');
  if (live) live.dataset.used = '1';
  const late = $$('.reels li[hidden]');
  for (const li of late) li.hidden = false;
  b.parentElement.remove();
  $('a', late[0])?.focus({ preventScroll: true });
});

/* ---------- email ---------- */
const gmail = (subject, body) => `https://mail.google.com/mail/?view=cm&fs=1&to=${config.email}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* some in-app browsers only allow the older way below */ }
  const box = Object.assign(document.createElement('textarea'), { value: text, readOnly: true }), back = document.activeElement;
  box.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(box); box.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* reported as not copied */ }
  box.remove(); back?.focus();
  return ok;
}
// On a computer an email link often opens an app nobody uses, so copy the address and offer Gmail instead.
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a[href^="mailto:"]');
  if (!a || !matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  e.preventDefault();
  const done = await copy(config.email);
  $('#toast')?.remove();
  const t = Object.assign(document.createElement('div'), { id: 'toast' });
  t.setAttribute('role', 'status');
  const g = Object.assign(document.createElement('a'), { href: gmail('', ''), target: '_blank', rel: 'noopener', textContent: 'Write in Gmail' });
  const app = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Use my email app' });
  app.onclick = () => { location.href = a.href; };
  t.append(Object.assign(document.createElement('span'), { textContent: done ? `${config.email} copied` : config.email }), g, app);
  document.body.append(t);
  setTimeout(() => t.remove(), 12000);
});

/* ---------- shortlist ---------- */
let picks = [];
try { picks = JSON.parse(localStorage.getItem('madify-shortlist')) || []; } catch { /* private browsing */ }
const chosen = () => (data ? picks.map((s) => data.creators.find((c) => c.slug === s)).filter(Boolean) : []);

function paint() {
  for (const b of $$('[data-pick]')) {
    const on = picks.includes(b.dataset.pick);
    b.setAttribute('aria-pressed', on);
    b.textContent = on ? 'Shortlisted' : 'Shortlist';
  }
  const people = chosen(), bar = $('#tray');
  bar.hidden = !people.length || !!$('#enquiry');
  document.body.classList.toggle('has-tray', !bar.hidden);
  $('#tray-text').textContent = `${people.length} creator${people.length === 1 ? '' : 's'}, ${short(people.reduce((n, c) => n + c.followers, 0))} followers`;
  const box = $('#picked');
  if (box) {
    box.replaceChildren(...people.map((c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.drop = c.slug; b.textContent = `${c.name} ×`; b.setAttribute('aria-label', `Remove ${c.name}`);
      return b;
    }));
    $('#picked-wrap').hidden = !people.length;
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pick],[data-drop],#tray-clear');
  if (!b) return;
  const slug = b.dataset.pick || b.dataset.drop;
  picks = !slug ? [] : picks.includes(slug) ? picks.filter((x) => x !== slug) : [...picks, slug];
  try { localStorage.setItem('madify-shortlist', JSON.stringify(picks)); } catch { /* private browsing */ }
  paint();
});

/* ---------- cast your campaign ---------- */
let turn = 0, lineUp = [];
// Creators already shown elsewhere on the homepage come last, so the page isn't the same few faces.
const seen = (c) => config.lead.slice(0, 14).includes(c.slug) || config.tagged.includes(`@${c.handle} `);
function cast() {
  const out = $('#castout');
  if (!out || !data) return;
  const want = Number($('#c-n').value), cat = $('#c-cat').value, loc = $('#c-loc').value;
  const fits = data.creators.filter((c) => (!cat || c.categories.includes(cat)) && (!loc || (loc === 'NE' ? NORTHEAST.includes(c.state) : c.state === loc)))
    .sort((a, b) => !!b.photo - !!a.photo || seen(a) - seen(b) || config.lead.includes(b.slug) - config.lead.includes(a.slug) || b.followers - a.followers);
  const from = fits.length > want ? (turn * want) % fits.length : 0;
  lineUp = [...fits.slice(from), ...fits.slice(0, from)].slice(0, want);
  const reach = short(lineUp.reduce((n, c) => n + c.followers, 0)), show = lineUp.slice(0, 20);
  $('#castfaces').replaceChildren(...show.map((c) => {
    const a = document.createElement('a');
    a.href = baked.includes(`our-creators/${c.slug}`) ? `/our-creators/${c.slug}/` : `/our-creators/view/?name=${c.slug}`;
    a.title = c.name;
    const img = Object.assign(document.createElement('img'), { src: c.photo, alt: c.name, loading: 'lazy' });
    a.append(c.photo ? img : c.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join(''));
    return a;
  }), ...(lineUp.length > show.length ? [Object.assign(document.createElement('span'), { textContent: `+${lineUp.length - show.length}` })] : []));
  $('#casttext').textContent = !fits.length ? 'None of our exclusive creators fit that, but our wider network may. Ask us.'
    : fits.length < want ? `We manage ${fits.length} who fit, with ${reach} followers between them. We can look for the rest in our wider network.`
    : `These ${want} have ${reach} followers between them.`;
  $('#castmore').hidden = fits.length <= want;
  $('#castpick').hidden = !fits.length;
  const words = (id) => $(id).selectedOptions[0].textContent;
  $('#castask').href = `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(`Hi Madify, I want ${want} ${words('#c-cat')} creators from ${words('#c-loc')} for a campaign.`)}`;
}
document.addEventListener('change', (e) => { if (e.target.closest('.cast')) { turn = 0; cast(); } });
$('#castmore')?.addEventListener('click', () => { turn++; cast(); });
$('#castpick')?.addEventListener('click', () => {
  picks = [...new Set([...picks, ...lineUp.map((c) => c.slug)])];
  try { localStorage.setItem('madify-shortlist', JSON.stringify(picks)); } catch { /* private browsing */ }
  paint();
});

/* ---------- roster search ---------- */
let limit = 50;
function filter() {
  if (!$('#roster')) return;
  const q = $('#find').value.trim().toLowerCase(), by = $('#sort').value;
  const want = ['cat', 'loc', 'lang'].map((k) => [k, $(`#${k}`)?.value]).filter(([, v]) => v);
  const place = new Map((data?.creators || []).map((c, i) => [c.slug, i]));
  let n = 0, more = 0;
  for (const ul of $$('#roster')) {
    const cards = $$('.creator', ul);
    if (data) cards.sort((a, b) => (by === 'followers' ? b.dataset.followers - a.dataset.followers : by === 'name' ? $('h3', a).textContent.localeCompare($('h3', b).textContent) : place.get(a.dataset.slug) - place.get(b.dataset.slug)));
    let here = 0;
    for (const c of cards) {
      c.hidden = !(c.dataset.find.includes(q) && want.every(([k, v]) => c.dataset[k].split('|').includes(v)));
      if (!c.hidden && ++here > limit) { c.hidden = true; more++; }
    }
    if (data) ul.append(...cards);
    ul.hidden = !here; n += here;
  }
  $('#more').hidden = !more; $('#more').textContent = `Show ${more} more`;
  $('#none').hidden = n > 0;
  $('#count').textContent = `${n} creator${n === 1 ? '' : 's'}`;
}
$('.tools')?.addEventListener('input', () => { limit = 50; filter(); });
$('#more')?.addEventListener('click', () => { limit = Infinity; filter(); });
filter();

/* ---------- enquiry form ---------- */
const form = $('#enquiry');
form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!data) await ready; // phones only let WhatsApp open straight after the tap
  const f = Object.fromEntries(new FormData(form));
  const via = e.submitter?.value || 'whatsapp', note = $('#sent');
  if (f.website) return; // hidden field, only bots fill it in
  delete f.website;
  f.creators = chosen().map((c) => `${c.name}${c.handle ? ` (@${c.handle})` : ''}`).join(', ');
  const text = `Hi Madify, I'm ${f.name} from ${f.brand}. I'd like to plan a campaign.${f.creators ? `\nCreators I like: ${f.creators}` : ''}${f.email ? `\nMy email: ${f.email}` : ''}`;
  if (via === 'save') {
    e.submitter.disabled = true; note.textContent = 'Sending…';
    try {
      const r = await fetch(config.enquiryEndpoint, { method: 'POST', body: JSON.stringify(f) });
      if (!(await r.json()).ok) throw new Error();
      form.reset(); note.textContent = 'Thanks, we have your enquiry and will reply by email.';
    } catch { note.textContent = `That didn't send. Please email ${config.email} instead.`; }
    e.submitter.disabled = false;
    return;
  }
  note.textContent = 'Opening WhatsApp with your message. Press send there to finish.';
  const chat = `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(text)}`, tab = window.open(chat, '_blank');
  if (tab) tab.opener = null; else location.href = chat;
});
$('[data-copy]')?.addEventListener('click', async (e) => {
  const { copy: address } = e.currentTarget.dataset;
  $('#sent').textContent = await copy(address) ? `Copied ${address}` : `Your browser blocked copying. Our email is ${address}`;
});

/* ---------- menu ---------- */
$('#menu')?.addEventListener('click', (e) => {
  const open = document.body.classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', open);
});

/* ---------- sheet checker (only on /sheet-check/) ---------- */
$('#check')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const kind = $('#kind').value, link = $('#link').value.trim(), out = $('#report');
  const p = (t, c) => Object.assign(document.createElement('p'), { textContent: t, className: c || '' });
  out.replaceChildren(p('Reading the sheet…'));
  try {
    let r;
    try { r = await fetch(csvUrl(link)); } catch { throw new Error('Google refused the request. Share the sheet as "Anyone with the link: Viewer" and try again.'); }
    if (!r.ok) throw new Error(`Google Sheets answered ${r.status}. Check the link and the sharing setting.`);
    const csv = await r.text(), { rows, matched, ignored } = readTable(kind, csv);
    const all = { creators: [], caseStudies: [], brands: [], numbers: [], [kind]: rows };
    const t = tidy(all), items = t[kind === 'caseStudies' ? 'cases' : kind];
    const warn = [];
    if (kind === 'creators') for (const c of items) {
      const miss = [!c.handle && 'Instagram', !c.followers && 'followers'].filter(Boolean);
      if (miss.length) warn.push(`${c.name}: no ${miss.join(', ')}`);
    }
    if (kind === 'caseStudies') for (const c of items) {
      const miss = [!c.cover && 'cover image', !c.views && 'views', !c.videoList.length && 'video links'].filter(Boolean);
      if (miss.length) warn.push(`${c.title}: no ${miss.join(', ')}`);
    }
    const priv = parseCSV(csv)[0].filter((h) => /phone|mobile|whats|contact|mail|rate|cost|price|commercial|address|bank|upi|pan\b/i.test(h));
    const line = document.createElement('code');
    line.textContent = `${kind}: '${link}',`;
    out.replaceChildren(
      p(`It works. ${items.length} of ${rows.length} rows will show on the site.`, 'good'),
      ...(priv.length ? [p(`Careful: this sheet is public and has a column called ${priv.map((x) => `"${x}"`).join(', ')}. The website ignores it, but anyone with the link can read it. Move it to a private sheet.`, 'bad')] : []),
      p(`Columns used: ${matched.map(([h]) => h).join(', ')}.`),
      ...(ignored.length ? [p(`Columns ignored: ${ignored.join(', ')}.`)] : []),
      ...(warn.length ? [p(`Gaps to fill: ${warn.slice(0, 12).join('; ')}${warn.length > 12 ? `; and ${warn.length - 12} more` : ''}.`)] : []),
      p('Paste this into config.js:'), line,
    );
  } catch (err) { out.replaceChildren(p(err.message, 'bad')); }
});
