// Shared by build.mjs (Node) and site.js (browser): read a sheet, tidy it, draw it.

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const slugify = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* ---------- reading ---------- */

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

// Turns any Google Sheets link into its CSV download. Other links are used as they are.
export function csvUrl(link) {
  const url = String(link).trim();
  const gid = (url.match(/[?&#]gid=(\d+)/) || [])[1];
  const published = url.match(/spreadsheets\/d\/e\/([\w-]+)/);
  if (published) return `https://docs.google.com/spreadsheets/d/e/${published[1]}/pub?output=csv${gid ? `&single=true&gid=${gid}` : ''}`;
  const id = url.match(/spreadsheets\/d\/([\w-]+)/);
  if (id) return `https://docs.google.com/spreadsheets/d/${id[1]}/export?format=csv&gid=${gid || 0}`;
  return url;
}

// Column names we accept, so an existing sheet works without renaming its columns.
export const COLUMNS = {
  creators: {
    name: ['name', 'creator', 'creatorname', 'influencer', 'influencername', 'fullname'],
    show: ['show', 'visible', 'live', 'active', 'publish', 'showonsite', 'showonwebsite'],
    order: ['order', 'rank', 'position', 'priority'],
    instagram: ['instagram', 'ig', 'insta', 'instagramhandle', 'instagramlink', 'instagramurl', 'instagramid', 'iglink', 'ighandle', 'handle', 'username', 'profile', 'profilelink', 'profileurl'],
    followers: ['followers', 'instagramfollowers', 'igfollowers', 'followercount', 'followerscount', 'nooffollowers', 'subscribers'],
    aliases: ['otherhandles', 'oldhandles', 'oldhandle'],
    youtube: ['youtube', 'yt', 'youtubelink', 'youtubeurl', 'ytlink', 'youtubechannel'],
    main: ['maingenre'],
    reelViews: ['averagereelviews', 'avgreelviews', 'reelviews'],
    categories: ['categories', 'subgenre', 'genre', 'category', 'niche', 'niches', 'contentcategory', 'type'],
    city: ['city', 'location', 'base', 'basedin'],
    state: ['state'],
    alsoIn: ['additionallocation'],
    subscribers: ['subscribercount', 'youtubesubscribers'],
    languages: ['languages', 'language'],
    photo: ['photo', 'image', 'picture', 'photolink', 'imagelink', 'photourl', 'imageurl', 'profilepicture'],
    about: ['about', 'bio', 'description', 'intro'],
    worked: ['workedwith', 'brandsworkedwith'],
  },
  caseStudies: {
    title: ['title', 'campaign', 'campaignname', 'name', 'hashtag'],
    show: ['show', 'visible', 'live', 'active', 'publish', 'showonsite', 'showonwebsite'],
    order: ['order', 'rank', 'position', 'priority'],
    slug: ['slug', 'link', 'pageaddress'],
    brand: ['brand', 'client', 'brandname'],
    date: ['date', 'year', 'month', 'when'],
    cover: ['cover', 'image', 'photo', 'coverimage', 'coverphoto', 'imagelink'],
    influencers: ['influencers', 'creators', 'noofinfluencers', 'noofcreators', 'numberofcreators'],
    videos: ['posts', 'videos', 'reels', 'noofreels', 'noofvideos', 'deliverables', 'content'],
    views: ['views', 'totalviews', 'reach', 'impressions'],
    summary: ['summary', 'oneliner', 'tagline', 'shortdescription'],
    brief: ['brief', 'objective', 'goal', 'challenge'],
    work: ['whatwedid', 'approach', 'execution', 'strategy', 'solution'],
    result: ['result', 'results', 'outcome', 'impact'],
    links: ['reels', 'links', 'reellinks', 'videolinks', 'postlinks', 'bestcontent'],
  },
  extras: { instagram: ['instagram'], fullName: ['fullname'], order: ['order'], photo: ['photo'], about: ['about'], aliases: ['otherhandles'], worked: ['workedwith'] },
  brands: { name: ['name', 'brand', 'brandname'], logo: ['logo', 'image', 'logolink', 'logourl'], show: ['show', 'visible', 'live', 'active'] },
  numbers: { value: ['value', 'number', 'figure'], label: ['label', 'text', 'description'] },
};
const REQUIRED = { extras: 'instagram', creators: 'name', caseStudies: 'title', brands: 'name', numbers: 'value' };
const key = (h) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

export function readTable(kind, csv) {
  if (/^\s*<(!doctype|html)/i.test(csv)) throw new Error('Google returned a web page, not a sheet. Check that sharing is set to "Anyone with the link".');
  const [head = [], ...body] = parseCSV(csv);
  const names = head.map(key), used = new Set(), at = {};
  // Case studies can hold both a "Reels" count and a "Reels" list of links: tell them apart by content.
  const hasLinks = (i) => body.some((r) => /https?:/.test(r[i] || ''));
  for (const [field, options] of Object.entries(COLUMNS[kind])) {
    // Options are in order of preference, so "Sub Genre" beats a plain "Category" column.
    const i = options.map((o) => names.findIndex((n, idx) => n === o && !used.has(idx)
      && !(field === 'videos' && hasLinks(idx)) && !(field === 'links' && !hasLinks(idx)))).find((x) => x >= 0) ?? -1;
    if (i >= 0) { at[field] = i; used.add(i); }
  }
  if (!(REQUIRED[kind] in at)) throw new Error(`No "${REQUIRED[kind]}" column found. The first row must hold the column names.`);
  let rows = body.map((r) => Object.fromEntries(Object.entries(at).map(([f, i]) => [f, (r[i] || '').trim()])));
  // Skips notes typed under the list, such as terms and conditions.
  if (kind === 'creators') rows = rows.filter((r) => r.name && (handleOf(r.instagram) || parseCount(r.followers)));
  return { rows, matched: Object.entries(at).map(([f, i]) => [head[i], f]), ignored: head.filter((h, i) => h.trim() && !used.has(i)) };
}

// Writes back only the columns the site uses, so costing never reaches the saved copy.
export function toCSV({ rows, matched }) {
  const q = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [matched.map(([h]) => h), ...rows.map((r) => matched.map(([, f]) => r[f]))].map((r) => r.map(q).join(',')).join('\n') + '\n';
}

/* ---------- tidying ---------- */

export const shown = (v) => !/^(no|n|false|0|hide|hidden|off|inactive)$/i.test(v || '');
const list = (v) => (v || '').split(/[,;/|\n]+/).map((x) => x.trim()).filter(Boolean);
const safeUrl = (v) => (/^(https?:\/\/|\/(?!\/))/i.test(v || '') ? v : '');

export function parseCount(v) {
  const m = String(v || '').replace(/,/g, '').match(/([\d.]+)\s*(crores?|cr|lakhs?|lacs?|l|millions?|mn|m|thousand|k)?/i);
  if (!m) return 0;
  const unit = (m[2] || '').toLowerCase();
  const by = /^cr/.test(unit) ? 1e7 : /^l/.test(unit) ? 1e5 : /^m/.test(unit) ? 1e6 : /^(k|t)/.test(unit) ? 1e3 : 1;
  return Math.round(parseFloat(m[1]) * by) || 0;
}
export const short = (n) => (n >= 999500 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${Math.round(n / 1e3)}K` : String(n));

export function handleOf(v) {
  const s = (v || '').trim();
  const m = s.match(/instagram\.com\/([\w.]+)/i);
  if (m) return m[1].toLowerCase();
  return /^@?[\w.]+$/.test(s) ? s.replace(/^@/, '').toLowerCase() : '';
}

// Google Drive share links do not work as images, so convert them.
export function imageUrl(v, width = 900) {
  const s = (v || '').trim();
  const id = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=|thumbnail\?(?:.*&)?id=)([\w-]+)/);
  return id ? `https://lh3.googleusercontent.com/d/${id[1]}=w${width}` : safeUrl(s);
}

export function parseVideos(v) {
  const out = [];
  let handle = '';
  for (const token of (v || '').split(/[\s,]+/)) {
    const ig = token.match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]+)/i);
    const yt = token.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)|youtu\.be\/)([\w-]+)/i);
    if (ig) out.push({ handle, embed: '', photo: ig[1].toLowerCase() === 'p', url: `https://www.instagram.com/${ig[1].toLowerCase() === 'p' ? 'p' : 'reel'}/${ig[2]}/` });
    else if (yt) out.push({ handle, embed: `https://www.youtube-nocookie.com/embed/${yt[1]}`, url: `https://youtu.be/${yt[1]}` });
    else { if (/^@[\w.]+$/.test(token)) handle = token.slice(1).toLowerCase(); continue; }
    handle = '';
  }
  return out;
}

// "Samsung https://… (1.2M), Vivo" becomes each brand with the videos made for it, and their views.
const brandList = (v) => (v || '').split(/[,\n]+/).map((x) => ({ brand: x.replace(/https?:\/\/\S+(\s+\([\d.]+[KMB]?\))?/g, '').trim(), videos: parseVideos(x), views: [...x.matchAll(/https?:\/\/\S+(?:\s+\(([\d.]+[KMB]?)\))?/g)].map((m) => m[1] || '') })).filter((x) => x.brand);

const best = (b) => Math.max(0, ...b.views.map(parseCount));

function ranked(rows, extra = () => 0) {
  return rows.map((r, i) => [r, i]).sort(([a, i], [b, j]) => (parseFloat(a.order) || 1e6) - (parseFloat(b.order) || 1e6) || extra(a, b) || i - j).map(([r]) => r);
}
function unique(rows) {
  const seen = {};
  for (const r of rows) { const n = (seen[r.slug] = (seen[r.slug] || 0) + 1); if (n > 1) r.slug += `-${n}`; }
  return rows;
}

// 437 becomes "430+".
const tens = (n) => (n < 10 ? String(n) : `${Math.floor(n / 10) * 10}+`);

// Spellings in the sheet that mean the same language.
const SAME = { Nagamesse: 'Nagamese', Meitei: 'Manipuri' };

// `lead` lists the creators whose photos may be used large, from config.js.
export function tidy(raw, lead = [], tagged = '') {
  const cases = unique(ranked(raw.caseStudies.filter((r) => r.title && shown(r.show)).map((r) => ({
    ...r, slug: slugify(r.slug || r.title) || 'campaign', cover: imageUrl(r.cover, 1200), videoList: parseVideos(r.links),
    logo: imageUrl((raw.brands.find((b) => b.name.toLowerCase() === (r.brand || '').toLowerCase()) || {}).logo, 600),
  }))));
  // Photos and bios kept on the site for creators whose sheet row has none.
  const extras = new Map((raw.extras || []).map((x) => [handleOf(x.instagram), x]));
  const names = raw.creators.map((r) => slugify(r.name));
  const creators = unique(ranked(raw.creators.filter((r) => r.name && shown(r.show)).map((row) => {
    const handle = handleOf(row.instagram), r = { ...row };
    for (const [k, v] of Object.entries(extras.get(handle) || {})) if (v && (!r[k] || k === 'photo') && !v.startsWith('skip:')) r[k] = v;
    // "skip:<address>" hides that one picture, for example an empty Instagram avatar.
    if (r.photo && (extras.get(handle)?.photo || '') === `skip:${r.photo}`) r.photo = '';
    r.name = r.fullName || r.name;
    const slug = slugify(r.name), twin = names.filter((n) => n === slug).length > 1;
    const handles = [handle, ...list(r.aliases).map(handleOf)].filter(Boolean);
    return {
      name: r.name, order: r.order, slug: handle || (twin ? slugify(`${slug} ${r.city}`) : slug) || 'creator', handle, followers: parseCount(r.followers),
      youtube: safeUrl(r.youtube), categories: [...new Set([...list(r.main), ...list(r.categories)])], reelViews: parseCount(r.reelViews),
      city: [...new Set([r.city, r.state].filter(Boolean))].join(', '), state: r.state || r.city || '', alsoIn: r.alsoIn || '', subscribers: parseCount(r.subscribers), languages: [...new Set(list(r.languages).map((l) => SAME[l] || l))],
      photo: imageUrl(r.photo), about: r.about || '', worked: brandList(r.worked).map((b) => ({ ...b, logo: imageUrl((raw.brands.find((x) => x.name.toLowerCase() === b.brand.toLowerCase()) || {}).logo, 320) }))
        .sort((a, b) => best(b) - best(a)), // most watched first
      campaigns: cases.filter((c) => c.videoList.some((v) => handles.includes(v.handle))).map((c) => c.slug),
    };
  }), (a, b) => b.followers - a.followers));
  return {
    creators, cases, lead, tagged: parseVideos(tagged),
    // Only brands with a logo appear on the wall. The rest can wait in the sheet.
    brands: raw.brands.filter((r, i, all) => r.name && r.logo && shown(r.show) && all.findIndex((x) => x.logo === r.logo) === i).map((r) => ({ name: r.name, logo: imageUrl(r.logo, 320) })),
    numbers: raw.numbers.filter((r) => r.value).map((r) => ({ value: r.value.replace('{creators}', tens(creators.length)).replace('{followers}', `${Math.floor(creators.reduce((n, c) => n + c.followers, 0) / 1e6)}M`), label: r.label || '' })),
  };
}

/* ---------- drawing ---------- */
// `baked` holds the pages that exist as files. Anything newer in the sheet opens in a page that reads it live.

const href = (dir, slug, baked) => (!baked || baked.includes(`${dir}/${slug}`) ? `/${dir}/${slug}/` : `/${dir}/view/?name=${encodeURIComponent(slug)}`);
const initials = (n) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('');
const photo = (c, lazy = true) => (c.photo ? `<img src="${esc(c.photo)}" alt="${esc(c.name)}"${lazy ? ' loading="lazy"' : ''}>` : `<span class="noimg" aria-hidden="true">${esc(initials(c.name))}</span>`);

const search = (c) => `data-slug="${esc(c.slug)}" data-followers="${c.followers}" data-cat="${esc(c.categories.join('|'))}" data-loc="${esc(c.state)}" data-lang="${esc(c.languages.join('|'))}" data-find="${esc([c.name, c.handle, c.city, c.alsoIn, ...c.categories, ...c.languages].join(' ').toLowerCase())}"`;
// A campaign without a photo shows its brand's logo instead.
const cover = (c, alt = '') => (c.cover ? `<img src="${esc(c.cover)}" alt="${esc(alt)}" loading="lazy">` : c.logo ? `<span class="plate"><img src="${esc(c.logo)}" alt="${esc(c.brand)}"></span>` : `<span class="plate name">${esc(c.brand || c.title)}</span>`);

const faces = (d) => {
  const all = d.creators.filter((c) => c.photo), chosen = (d.lead || []).map((s) => all.find((c) => c.slug === s)).filter(Boolean);
  return [...chosen, ...all.filter((c) => !chosen.includes(c)).sort((a, b) => b.followers - a.followers)];
};
// Big numbers, each letter shaded from left to right like the letters of the logo.
export const letters = (t) => `<span class="lt" aria-hidden="true">${[...String(t)].map((x) => `<i${x === '₹' ? ' class="rs"' : ''}>${esc(x)}</i>`).join('')}</span><span class="sr">${esc(t)}</span>`;

// Languages written in their own script.
const SCRIPT = { Hindi: 'हिन्दी', Bengali: 'বাংলা', Assamese: 'অসমীয়া', Nepali: 'नेपाली', Marathi: 'मराठी', Gujarati: 'ગુજરાતી', Punjabi: 'ਪੰਜਾਬੀ', Tamil: 'தமிழ்', Telugu: 'తెలుగు', Kannada: 'ಕನ್ನಡ', Malayalam: 'മലയാളം', Odia: 'ଓଡ଼ିଆ' };

export const NORTHEAST = ['Arunachal Pradesh', 'Assam', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Sikkim', 'Tripura'];

// A reel shows its creator. The video itself loads only when someone presses it.
const reel = (d, v, late, nth = 1, note = '') => {
  const c = d.creators.find((x) => x.handle && x.handle === v.handle), who = c?.name || (v.handle ? `@${v.handle}` : 'Watch');
  return `<li${late ? ' hidden' : ''}><a class="reel slab${v.photo ? ' still' : ''}" href="${esc(v.url)}" data-play="${esc(v.embed || `${v.url}embed/`)}" target="_blank" rel="noopener"><span class="at" aria-hidden="true">${esc(who.replace(/^@[._]*/, '').slice(0, 2))}</span>${c?.photo ? `<img src="${esc(c.photo)}" alt="" loading="lazy">` : ''}<span class="who"><b>${esc(who)}</b><span>${note ? `<span class="sr">Play the video: </span>${note}` : v.photo ? 'See the photos' : `Play ${nth > 1 ? `video ${nth}` : v.embed ? 'it' : 'the video'}${v.embed ? ' on YouTube' : ''}`}</span></span></a></li>`;
};

// A brand's logo, or its name until brands.csv has a logo for it.
const badge = (b) => (b.logo ? `<img src="${esc(b.logo)}" alt="${esc(b.brand)}" loading="lazy">` : esc(b.brand));

// On a creator's own page, each video is labelled with the brand it was made for.
const clip = (v, late, first) => `<li${late ? ' hidden' : ''}><a class="reel slab clip${v.photo ? ' still' : ''}" href="${esc(v.url)}" data-play="${esc(v.embed || `${v.url}embed/`)}" target="_blank" rel="noopener"><span class="for">${badge(v)}${v.views ? `<small>${v.views} ${v.embed ? 'YouTube' : 'Instagram'} views</small>` : ''}</span><span class="who"><b hidden>${esc(`${first} for ${v.brand}`)}</b><span>${v.photo ? 'See it on Instagram' : `Play on ${v.embed ? 'YouTube' : 'Instagram'}`}</span></span></a></li>`;

// Four more people from the same place, or who make the same things.
const like = (d, c, baked) => {
  const others = d.creators.filter((x) => x !== c && x.photo), near = others.filter((x) => x.state && x.state === c.state);
  const same = near.length >= 4, pool = same ? near : others.filter((x) => x.categories.some((k) => c.categories.includes(k)));
  const at = pool.length > 4 ? c.slug.length * 7 % (pool.length - 3) : 0, list = pool.slice(at, at + 4);
  const all = `<p class="actions">${everyone(d)}${same && near.length > 4 ? `<a class="btn line" href="/our-creators/?loc=${encodeURIComponent(c.state)}">Only from ${esc(c.state)}</a>` : ''}</p>`;
  return `<section class="band more">${list.length < 4 ? '<h2>Looking for someone else?</h2>' : `<h2>${same ? `More from ${esc(c.state)}` : 'More creators'}</h2><ul class="roster">${draw.roster({ creators: list }, baked)}</ul>`}${all}</section>`;
};

// "Northeast" means all eight states. Anything else is a state or a city.
const from = (d, place) => d.creators.filter((c) => (place === 'Northeast' ? NORTHEAST.includes(c.state) : c.state === place || c.city.split(', ').includes(place)));

// The way to the full list, shown wherever only some creators appear.
export const everyone = (d, look = '') => `<a class="btn${look && ` ${look}`}" href="/our-creators/">View all ${tens(d.creators.length)} creators</a>`;

export const draw = {
  count: (d) => tens(d.creators.length),

  // The moving strip on the homepage: featured creators first, then the most followed.
  // It is drawn twice so the loop has no visible seam; the second copy is hidden from screen readers.
  strip: (d, baked) => {
    const list = faces(d).slice(0, 14);
    const set = (copy) => `<div class="set"${copy ? ' aria-hidden="true"' : ''}>${list.map((c) => `<a class="slab" href="${href('our-creators', c.slug, baked)}"${copy ? ' tabindex="-1"' : ''}><img src="${esc(c.photo)}" alt="" decoding="async"><span class="who"><b>${esc(c.name)}</b>${c.followers ? `<span>${short(c.followers)} followers</span>` : ''}</span></a>`).join('')}</div>`;
    return list.length ? set(false) + set(true) : '';
  },

  // Three creators beside a page heading. Each page passes its own number, so each shows different people. A place shows its own.
  slabs: (d, baked, n) => {
    const here = isNaN(n) ? faces(d).filter((c) => from(d, n).includes(c)) : null, all = here || faces(d), at = here ? 0 : 14 + (Number(n) || 0) * 3;
    return (all.length >= at + 3 ? all.slice(at, at + 3) : all.slice(0, 3)).map((c) => `<span class="slab"><img src="${esc(c.photo)}" alt="" decoding="async"></span>`).join('');
  },

  side: (d, baked, n) => {
    const all = faces(d), c = all[Number(n) % (all.length || 1)];
    return c ? `<img src="${esc(c.photo)}" alt="" loading="lazy">` : '';
  },

  numbers: (d) => d.numbers.map((n) => `<div><dt>${esc(n.label)}</dt><dd>${letters(n.value)}</dd></div>`).join(''),

  // Small faces in a block, each linking to a creator.
  wall: (d, baked, from) => faces(d).slice(Number(from) || 0).slice(0, 12).map((c) => `<a href="${href('our-creators', c.slug, baked)}" title="${esc(c.name)}">${photo(c)}</a>`).join(''),

  // Every language at least three creators speak, bigger when more of them do. Each one opens the list of those creators.
  tongues: (d) => {
    const n = {};
    for (const c of d.creators) for (const l of c.languages) n[l] = (n[l] || 0) + 1;
    const all = Object.entries(n).filter(([, k]) => k > 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return `<h2>Creators across ${all.length} languages</h2><ul>${all.map(([l, k]) => `<li style="--n:${Math.log10(k).toFixed(2)}"><a href="/our-creators/?lang=${encodeURIComponent(l)}"><b>${SCRIPT[l] || esc(l)}</b><span>${SCRIPT[l] ? `${esc(l)}, ` : ''}${k} creators</span></a></li>`).join('')}</ul>`;
  },

  // One creator's growth, told beside their photo. Empty if they are no longer with us.
  grew: (d, baked, slug) => {
    const c = d.creators.find((x) => x.slug === slug);
    return !c ? '' : `<div class="side" aria-hidden="true">${photo(c)}</div><div class="tale"><h2>${esc(c.name)} had 12,000 followers when we met</h2><p class="huge">${letters(short(c.followers))}</p><p class="lead">That's how many follow now. Along the way came an acting role on Star Plus.</p><p class="actions"><a class="btn white" href="${href('our-creators', c.slug, baked)}">Meet ${esc(c.name.split(' ')[0])}</a></p></div>`;
  },

  // Creators from one place, taking turns between states so a region is not all one state.
  place: (d, baked, slug) => {
    const top = faces(d).filter((c) => from(d, slug).includes(c)).slice(0, 3); // already beside the heading
    const turn = {}, all = from(d, slug).filter((c) => c.photo && !top.includes(c)).map((c) => [c, (turn[c.state] = (turn[c.state] || 0) + 1)]);
    return draw.roster({ creators: all.sort((a, b) => a[1] - b[1]).slice(0, 8).map(([c]) => c) }, baked);
  },
  tally: (d, baked, slug) => tens(from(d, slug).length),
  spoken: (d, baked, slug) => {
    const n = {};
    for (const c of from(d, slug)) for (const l of c.languages) n[l] = (n[l] || 0) + 1;
    return Object.entries(n).filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([l, k]) => `<li><b>${esc(l)}</b><span>${k} creators</span></li>`).join('');
  },
  picked: (d, baked, slugs) => draw.cases({ cases: slugs.split(',').map((s) => d.cases.find((c) => c.slug === s)).filter(Boolean) }, baked),

  roster: (d, baked) => d.creators.map((c) => `<li class="creator" ${search(c)}>
<a class="pic" href="${href('our-creators', c.slug, baked)}">${photo(c)}</a>
<h3><a href="${href('our-creators', c.slug, baked)}">${esc(c.name)}</a></h3>${c.handle ? `<p class="handle">@${esc(c.handle)}</p>` : ''}
<p>${[c.followers ? `${short(c.followers)} followers` : '', esc(c.city)].filter(Boolean).join(' · ')}</p>
<button type="button" class="pick" data-pick="${esc(c.slug)}" aria-pressed="false">Shortlist</button></li>`).join(''),

  filters: (d) => [['cat', 'Category', (c) => c.categories], ['loc', 'Location', (c) => [c.state]], ['lang', 'Language', (c) => c.languages]].map(([id, label, get]) => {
    const all = [...new Set(d.creators.flatMap(get).filter(Boolean))].sort();
    return all.length < 2 ? '' : `<label for="${id}">${label}<select id="${id}"><option value="">Any</option>${all.map((x) => `<option>${esc(x)}</option>`).join('')}</select></label>`;
  }).join(''),

  cases: (d, baked) => d.cases.map((c) => `<a class="case" href="${href('our-work', c.slug, baked)}">
<span class="mark${c.cover ? ' photo' : ''}">${c.cover ? `<img src="${esc(c.cover)}" alt="" loading="lazy">` : c.logo ? `<img src="${esc(c.logo)}" alt="${esc(c.brand)}" loading="lazy">` : ''}</span>
<span class="info"><strong>${esc(c.title)}</strong><span>${esc(c.summary)}</span><span class="meta">${[c.brand !== c.title ? c.brand : '', c.date].filter(Boolean).map(esc).join(' · ')}</span></span>
<span class="big">${esc(c.influencers)} <small>creators</small></span><span class="big hot">${c.views ? `${esc(c.views)} <small>views</small>` : ''}</span></a>`).join(''),

  latest: (d, baked) => draw.cases({ cases: d.cases.filter((c) => c.views).slice(0, 5) }, baked),

  // Homepage: the first campaign with views large, the next four beside it.
  star: (d, baked) => {
    const [c, ...rest] = d.cases.filter((x) => x.views).slice(0, 5);
    return !c ? '' : `<a class="star" href="${href('our-work', c.slug, baked)}">${c.logo ? `<img src="${esc(c.logo)}" alt="${esc(c.brand)}">` : `<strong>${esc(c.title)}</strong>`}<span class="huge">${letters(c.views)}</span><b>views</b><span class="lead">${esc(c.summary)}</span></a><div class="cases slim">${draw.cases({ cases: rest }, baked)}</div>`;
  },

  // "Cast your campaign": a sentence with gaps. site.js fills in the people.
  cast: (d) => {
    const often = (get, least) => Object.entries(d.creators.flatMap(get).filter(Boolean).reduce((n, x) => ({ ...n, [x]: (n[x] || 0) + 1 }), {})).filter(([, n]) => n >= least).map(([x]) => x).sort();
    const pick = (id, label, list, on) => `<select id="${id}" aria-label="${label}">${list.map(([v, t]) => `<option value="${esc(v)}"${v === on ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    return `I want ${pick('c-n', 'How many creators', ['5', '10', '20', '50', '100'].map((x) => [x, x]), '10')} ${pick('c-cat', 'What they make', [['', 'content'], ...often((c) => c.categories, 10).map((x) => [x, x.toLowerCase()])], 'Beauty')} creators from ${pick('c-loc', 'Where they are', [['NE', 'the Northeast'], ['', 'anywhere in India'], ...often((c) => [c.state], 4).map((x) => [x, x])], 'NE')}`;
  },

  brands: (d, baked, most) => d.brands.slice(0, Number(most) || undefined).map((b) => `<li><img src="${esc(b.logo)}" alt="${esc(b.name)}" loading="lazy"></li>`).join(''),

  // Homepage: two rows of logos moving in opposite directions. Each row is drawn twice so the loop has no seam.
  logos: (d, baked, most) => {
    const all = d.brands.slice(0, Number(most) || 48), half = Math.ceil(all.length / 2);
    const set = (list, copy) => `<ul class="run"${copy ? ' aria-hidden="true"' : ''}>${list.map((b) => `<li><img src="${esc(b.logo)}" alt="${copy ? '' : esc(b.name)}" title="${esc(b.name)}" loading="lazy" decoding="async"></li>`).join('')}</ul>`;
    return [all.slice(0, half), all.slice(half)].filter((l) => l.length).map((l) => `<div class="row">${set(l)}${set(l, true)}</div>`).join('');
  },

  creator: (d, baked, slug) => {
    const c = d.creators.find((x) => x.slug === slug);
    if (!c) return `<div class="band gone"><h1>This creator isn't on our roster right now</h1><p><a class="btn" href="/our-creators/">See all creators</a></p></div>`;
    const done = d.cases.filter((x) => c.campaigns.includes(x.slug));
    // Brands from the Worked with column, leaving out any already shown as a campaign.
    const first = esc(c.name.split(' ')[0]), brands = c.worked.filter((b) => !done.some((x) => x.brand.toLowerCase() === b.brand.toLowerCase()));
    const clips = brands.flatMap((b) => b.videos.map((v, i) => ({ ...v, brand: b.brand, logo: b.logo, views: b.views[i], nth: i + 1 })));
    const facts = [['Instagram followers', c.followers ? short(c.followers) : ''], ['Average reel views', c.reelViews ? short(c.reelViews) : ''], ['YouTube subscribers', c.subscribers ? short(c.subscribers) : ''], ['Location', c.city], ['Also based in', c.alsoIn], ['Makes', c.categories.join(', ')], ['Speaks', c.languages.join(', ')]].filter(([, v]) => v);
    return `<div class="band profile"><div class="portrait slab">${photo(c, false)}</div><div>
<p class="crumb">${everyone(d, 'line')}</p><h1 style="--long:${Math.max(...c.name.split(/\s+/).map((w) => w.length))}">${esc(c.name)}</h1>${c.handle ? `<p class="handle"><a href="https://www.instagram.com/${esc(c.handle)}/" rel="noopener" target="_blank">@${esc(c.handle)}</a></p>` : ''}${c.about ? `<p class="lead">${esc(c.about)}</p>` : ''}
<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
<p class="actions"><button type="button" class="btn pick" data-pick="${esc(c.slug)}" aria-pressed="false">Shortlist</button>
${c.handle ? `<a class="btn line" href="https://www.instagram.com/${esc(c.handle)}/" rel="noopener" target="_blank">Instagram</a>` : ''}${c.youtube ? `<a class="btn line" href="${esc(c.youtube)}" rel="noopener" target="_blank">YouTube</a>` : ''}</p></div></div>
${done.length ? `<section class="band"><h2>Campaigns with ${first}</h2><div class="cases">${draw.cases({ cases: done }, baked)}</div></section>` : ''}
${brands.length ? `<section class="band reels worked"><h2>${first} ${done.length ? 'also ' : ''}works with</h2><ul class="names">${brands.map((b) => `<li>${badge(b)}</li>`).join('')}</ul>${clips.length ? `<ul class="clips" style="--c:4">${clips.map((v, i) => clip(v, i > 7, first)).join('')}</ul>` : ''}${clips.length > 8 ? `<p class="actions"><button type="button" class="btn" data-all>Show all ${clips.length} posts</button></p>` : ''}</section>` : ''}
${like(d, c, baked)}`;
  },

  tagged: (d) => {
    const mine = d.tagged.filter((v) => d.creators.some((c) => c.handle && c.handle === v.handle)).slice(0, 6);
    // The brand and views come from the creator's own page.
    const made = (v) => d.creators.find((c) => c.handle === v.handle).worked.flatMap((b) => b.videos.map((x, i) => ({ url: x.url, note: `${esc(b.brand)}${b.views[i] ? `<br>${b.views[i]} views` : ''}` }))).find((x) => x.url === v.url)?.note;
    return mine.length < 3 ? '' : `<ul style="--c:${mine.length}">${mine.map((v) => reel(d, v, false, 1, made(v))).join('')}</ul>`;
  },
  case: (d, baked, slug) => {
    const c = d.cases.find((x) => x.slug === slug);
    if (!c) return `<div class="band gone"><h1>This campaign has moved or been taken down</h1><p><a class="btn" href="/our-work/">See all campaigns</a></p></div>`;
    const stats = [[c.influencers, 'creators'], [(c.videos || '').replace(/\s*[a-z ]+$/i, ''), (c.videos || '').match(/[a-z][a-z ]*$/i)?.[0] || 'posts'], [c.views, 'views']].filter(([v]) => v);
    const story = [['The brief', c.brief], ['What we did', c.work], ['The result', c.result]].filter(([, v]) => v);
    const others = d.cases.filter((x) => x !== c && x.views).slice(0, 3);
    const told = story.map(([k, v]) => `<div><h2>${k}</h2><p>${esc(v)}</p></div>`).join('');
    return `<div class="band casehead"><div><p class="crumb"><a href="/our-work/">Our work</a></p>${c.logo && !c.cover ? `<img class="client" src="${esc(c.logo)}" alt="${esc(c.brand)}">` : ''}<h1>${esc(c.title)}</h1><p class="lead">${esc(c.summary)}</p><p class="meta">${[c.brand !== c.title ? c.brand : '', c.date].filter(Boolean).map(esc).join(' · ')}</p></div>
${c.cover ? `<div class="cover"><img src="${esc(c.cover)}" alt="${esc(c.title)} campaign"></div>` : `<div class="told">${told}</div>`}
<dl class="stats">${stats.map(([v, k]) => `<div><dt>${k}</dt><dd>${letters(v)}</dd></div>`).join('')}</dl></div>
${c.cover && told ? `<section class="band story">${told}</section>` : ''}
${c.videoList.length ? `<section class="band reels"><div class="title"><h2>${c.videoList.some((v) => v.photo) ? 'See the posts' : 'Watch the videos'}</h2>${everyone(d, 'line')}</div><ul style="--c:${c.videoList.length === 6 ? 6 : 4}">${c.videoList.map((v, i, all) => reel(d, v, i > 7, v.handle ? all.slice(0, i + 1).filter((x) => x.handle === v.handle && !x.photo).length : 1)).join('')}</ul>${c.videoList.length > 8 ? `<p class="actions"><button type="button" class="btn" data-all>Show all ${c.videoList.length} ${c.videoList.some((v) => v.photo) ? 'posts' : 'videos'}</button></p>` : ''}</section>` : ''}
${others.length ? `<section class="band"><h2>More campaigns</h2><div class="cases">${draw.cases({ cases: others }, baked)}</div></section>` : ''}`;
  },
};
