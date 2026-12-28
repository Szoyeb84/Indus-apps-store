// INDUS APPS Store — store UI (home, app detail, request board, library)
const CFG = window.INDUS_CONFIG;
const view = document.getElementById('view');
let apps = [], categories = [], spotlights = [], session = JSON.parse(localStorage.getItem('indus_session') || 'null');
let profile = JSON.parse(localStorage.getItem('indus_profile') || 'null');
let activeCategory = 'all', tab = 'home', searchText = '', wishlist = new Set();

const COLORS = ['#1f6f4a','#c4552d','#175c3c','#a8431f']; // INDUS palette: deep green and terracotta
const colorFor = s => COLORS[[...s].reduce((a,c)=>a+c.charCodeAt(0),0) % COLORS.length];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function iconHtml(a){
  return a.icon_url
    ? `<img class="appicon" src="${esc(a.icon_url)}" alt="${esc(a.name)} icon" loading="lazy">`
    : `<div class="appicon" style="background:linear-gradient(140deg,${colorFor(a.name)},#17202b33),${colorFor(a.name)}">${esc(a.name[0])}</div>`;
}
const statusLabel = s => ({coming_soon:'Coming Soon',planned:'Planned',approved:'Available',permission_pending:'Permission pending'}[s] || s);
const catName = id => (categories.find(c=>c.id===id)||{}).name || 'App';

async function refreshSession(){
  if(!session?.refresh_token) return false;
  try{
    const r = await fetch(CFG.supabaseUrl + '/auth/v1/token?grant_type=refresh_token', {
      method:'POST',
      headers:{ apikey: CFG.supabasePublishableKey, 'Content-Type':'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    const data = await r.json().catch(()=>null);
    if(!r.ok || !data?.access_token) return false;
    session = data; localStorage.setItem('indus_session', JSON.stringify(data));
    return true;
  }catch(e){ return false; }
}
async function api(path, opts={}, retried=false) {
  const headers = { apikey: CFG.supabasePublishableKey, 'Content-Type':'application/json', ...(opts.headers||{}) };
  // Publishable key goes in apikey only; Authorization carries the signed-in user's token.
  if (session?.access_token && !headers.Authorization) headers.Authorization = 'Bearer ' + session.access_token;
  const r = await fetch(CFG.supabaseUrl + path, { ...opts, headers });
  const data = await r.json().catch(()=>null);
  if (r.status === 401 && !retried && session?.refresh_token) {
    if (await refreshSession()) return api(path, opts, true);
    // Session is truly over: sign out quietly and retry as a guest for public data
    session = null; profile = null;
    localStorage.removeItem('indus_session'); localStorage.removeItem('indus_profile');
    if (typeof updateAccountBtn === 'function') updateAccountBtn();
    const guestOpts = { ...opts, headers: { ...(opts.headers||{}) } };
    delete guestOpts.headers.Authorization;
    return api(path, guestOpts, true);
  }
  if (!r.ok) throw new Error(data?.msg || data?.message || ('Request failed ('+r.status+')'));
  return data;
}

function appRow(a){
  return `<div class="row" onclick="showApp('${a.slug}')">
    ${iconHtml(a)}
    <div><h3>${esc(a.name)}</h3>
      <div class="meta">${esc(catName(a.category_id))} · ${esc(a.developer_name)}</div>
      <div class="badges"><span class="badge">${statusLabel(a.status)}</span>${a.size_mb?`<span class="badge">${a.size_mb} MB</span>`:''}${a.is_indie_spotlight?'<span class="badge">Indie Spotlight</span>':''}</div>
    </div>
    ${a.status==='approved'&&a.apk_url?`<button class="notify" data-install-btn="${a.slug}" onclick="event.stopPropagation();installApp('${a.slug}')">Install</button>`:a.status==='approved'&&a.official_url?`<button class="notify" onclick="event.stopPropagation();window.open('${a.official_url}','_blank')">Get app</button>`:`<button class="notify" onclick="event.stopPropagation();toggleWishlist('${a.id}','${esc(a.name)}')">${wishlist.has(a.id)?'Pre-registered ✓':'Pre-register'}</button>`}
  </div>`;
}


function appCard(a){
  return `<div class="card" onclick="showApp('${a.slug}')">
    ${iconHtml(a)}
    <h3>${esc(a.name)}</h3>
    <div class="meta">${esc(catName(a.category_id))}</div>
    <div class="meta">${statusLabel(a.status)}${a.size_mb?' · '+a.size_mb+' MB':''}</div>
  </div>`;
}
function section(title, list, seeAllCat){
  if(!list.length) return '';
  return `<div class="section-head"><h2>${esc(title)}</h2>${seeAllCat?`<button class="seeall" onclick="setCategory('${seeAllCat}')">See all</button>`:''}</div>
    <div class="hscroll">${list.map(appCard).join('')}</div>`;
}
const byStatus = list => [...list].sort((x,y)=>{
  const rank = a => a.status==='approved'&&a.apk_url ? 0 : a.status==='coming_soon' ? 1 : 2;
  return rank(x)-rank(y) || x.name.localeCompare(y.name);
});


const chartScore = a =>
  (a.status==='approved'&&a.apk_url ? 100 : 0) +
  (a.is_featured ? 20 : 0) + (a.is_indie_spotlight ? 10 : 0) +
  (a.icon_url ? 5 : 0) + ((a.screenshots||[]).length ? 3 : 0) +
  (a.status==='coming_soon' ? 2 : 0);
function chartRow(a, i){
  return `<div class="row chartrow" onclick="showApp('${a.slug}')">
    <div class="rank">${i+1}</div>
    ${iconHtml(a)}
    <div><h3>${esc(a.name)}</h3>
      <div class="meta">${esc(catName(a.category_id))} · ${esc(a.developer_name)}</div>
      <div class="badges"><span class="badge">${statusLabel(a.status)}</span>${a.size_mb?`<span class="badge">${a.size_mb} MB</span>`:''}</div>
    </div>
    ${a.status==='approved'&&a.apk_url?`<button class="notify" data-install-btn="${a.slug}" onclick="event.stopPropagation();installApp('${a.slug}')">Install</button>`:`<button class="notify" onclick="event.stopPropagation();toggleWishlist('${a.id}','${esc(a.name)}')">${wishlist.has(a.id)?'Pre-registered ✓':'Pre-register'}</button>`}
  </div>`;
}
function topCharts(pool){
  const ranked = [...pool].sort((x,y)=>chartScore(y)-chartScore(x) || x.name.localeCompare(y.name)).slice(0,10);
  if(!ranked.length) return '';
  return `<div class="section-head"><h2>Top charts</h2></div>
    <p class="chartnote">Ranked by what is ready to install today. No fake downloads, no paid positions.</p>
    <div class="rows">${ranked.map(chartRow).join('')}</div>`;
}


function spotlightHtml(featured){
  if(spotlights.length){
    return `<div class="spotlights">${spotlights.map(sp=>`
      <section class="spotcard">
        ${sp.image_url ? `<div class="spotimg" style="background-image:url('${esc(sp.image_url)}')"><span class="spottag">${esc(sp.tag||'Spotlight')}</span></div>` : ''}
        <div class="spotbody">
          <div class="spottext"><h1>${esc(sp.title)}</h1>${sp.subtitle?`<p>${esc(sp.subtitle)}</p>`:''}</div>
          ${sp.app_slug?`<button class="notify" onclick="showApp('${esc(sp.app_slug)}')">${esc(sp.button_text||'View')}</button>`:''}
        </div>
      </section>`).join('')}</div>`;
  }
  if(!featured.length) return '';
  return `<div class="spotlights">${featured.map(f=>`<section class="spotlight"><div class="tag">SPOTLIGHT</div>
    <h1>${esc(f.name)}</h1><p>${esc(f.short_description||'')}</p>
    <p style="margin-top:14px"><button class="notify" onclick="showApp('${f.slug}')">View app</button></p></section>`).join('')}</div>`;
}

function renderHome(){
  const featuredList = apps.filter(a=>a.is_featured); const featured = featuredList.length ? featuredList : apps.slice(0,1);
  const q = searchText.trim().toLowerCase();
  const gamesCat = categories.find(c=>c.name==='Games');
  let pool = apps;
  if(tab==='games' && gamesCat) pool = apps.filter(a=>a.category_id===gamesCat.id);
  if(tab==='apps' && gamesCat) pool = apps.filter(a=>a.category_id!==gamesCat.id);
  let list = activeCategory==='all' ? pool : pool.filter(a=>a.category_id===activeCategory);
  if(q) list = list.filter(a => (a.name+' '+(a.developer_name||'')+' '+(a.short_description||'')+' '+catName(a.category_id)).toLowerCase().includes(q));
  const suggestions = q ? byStatus(apps.filter(a =>
      (a.name+' '+(a.developer_name||'')).toLowerCase().includes(q))).slice(0,5) : [];
  const head = `
    <div class="searchwrap">
    <div class="searchbar"><span>⌕</span><input id="searchInput" type="search" placeholder="Search apps" value="${esc(searchText)}" oninput="onSearch(this.value)" autocomplete="off"></div>
    ${suggestions.length ? `<div class="suggest">${suggestions.map(a=>`
      <div class="suggestrow" onclick="showApp('${a.slug}')">${iconHtml(a)}
        <div><h3>${esc(a.name)}</h3><div class="meta">${esc(catName(a.category_id))} · ${statusLabel(a.status)}</div></div>
        <span class="suggestarrow">›</span></div>`).join('')}</div>` : ''}
    </div>
    <div class="chips">
      <button class="chip ${activeCategory==='all'?'active':''}" onclick="setCategory('all')">All</button>
      <button class="chip ${activeCategory==='charts'?'active':''}" onclick="setCategory('charts')">Top charts</button>
      ${categories.map(c=>`<button class="chip ${activeCategory===c.id?'active':''}" onclick="setCategory('${c.id}')">${esc(c.name)}</button>`).join('')}
    </div>`;
  if(activeCategory==='charts' && !q){
    view.innerHTML = head + topCharts(pool);
    return;
  }
  if(q || activeCategory!=='all'){
    view.innerHTML = head + `
      <h2>${q ? 'Results for “'+esc(searchText.trim())+'”' : esc(catName(activeCategory))}</h2>
      <div class="rows">${byStatus(list).map(appRow).join('') || '<p class="state">No app found. Try another name, or ask for it on the Request Board.</p>'}</div>`;
    return;
  }
  const available = pool.filter(a=>a.status==='approved'&&a.apk_url);
  const indie = pool.filter(a=>a.is_indie_spotlight);
  const suggested = byStatus(pool.filter(a=>!available.includes(a))).slice(0,10);
  const catSections = categories
    .filter(c=>tab==='home' || (tab==='games' ? c.id===gamesCat?.id : c.id!==gamesCat?.id))
    .map(c=>section(c.name, byStatus(pool.filter(a=>a.category_id===c.id)).slice(0,10), c.id)).join('');
  view.innerHTML = head + `
    ${tab==='home' ? spotlightHtml(featured) : ''}
    ${tab==='games' ? '<h2 style="margin-top:4px">Games</h2>' : tab==='apps' ? '<h2 style="margin-top:4px">Apps</h2>' : ''}
    ${available.length ? `<div class="section-head"><h2>Available now</h2></div><div class="rows">${available.map(appRow).join('')}</div>` : ''}
    ${section('Suggested for you', suggested)}
    ${indie.length ? section('Indie Spotlight — small developers first', indie) : (tab==='home' ? `<h2>Indie Spotlight</h2>
    <p class="state" style="padding-top:0">New and small developers get a first chance here — no paid ads pushing them down. Developer submissions open soon.</p>` : '')}
    ${catSections}
}`;
}

function showApp(slug){
  const a = apps.find(x=>x.slug===slug); if(!a) return;
  const similar = byStatus(apps.filter(x=>x.id!==a.id && x.category_id===a.category_id)).slice(0,10);
  const moreByDev = byStatus(apps.filter(x=>x.id!==a.id && x.developer_name && x.developer_name===a.developer_name)).slice(0,10);
  const stats = [
    statusLabel(a.status),
    a.size_mb ? a.size_mb+' MB' : null,
    a.version ? 'Version '+a.version : null,
    a.age_rating ? 'Rated '+a.age_rating : null,
    'No ratings yet'
  ].filter(Boolean);
  view.innerHTML = `
    <button class="back" onclick="render()">← Back</button>
    <div class="detail-head">
      ${iconHtml(a)}
      <div><h1 style="font-size:26px">${esc(a.name)}</h1>
      <div class="meta">${esc(a.developer_name)} · ${esc(catName(a.category_id))}</div>
      <div class="stats">${stats.map(t=>`<span>${esc(t)}</span>`).join('<span class="dot">·</span>')}</div></div>
    </div>
    <div class="detail-actions">
      ${a.status==='approved'&&a.apk_url?`<button class="notify" data-install-btn="${a.slug}" style="flex:1;padding:14px" onclick="installApp('${a.slug}')">Install</button><button class="iconbtn" id="cancelInstallBtn" style="display:none" onclick="cancelInstall()">Cancel</button>`:a.status==='approved'&&a.official_url?`<button class="notify" style="flex:1;padding:14px" onclick="window.open('${a.official_url}','_blank')">Get this app</button>`:`<button class="notify" style="flex:1;padding:14px" onclick="toggleWishlist('${a.id}','${esc(a.name)}',true)">${wishlist.has(a.id)?'Pre-registered ✓':'Pre-register'}</button>`}
      <button class="iconbtn" onclick="shareApp('${a.slug}')" aria-label="Share this app">Share</button>
    </div>
    ${a.status==='approved'&&a.apk_url?`<p class="state" id="installNote" style="padding:8px 0 0">The app file will download to your phone. Open it to install — Android may ask once to allow installs from your browser.</p>`:''}
    ${(a.screenshots&&a.screenshots.length)?`<div class="shots">${a.screenshots.map(u=>`<img src="${esc(u)}" alt="${esc(a.name)} preview" loading="lazy">`).join('')}</div>`:''}
    <div class="facts"><h3>About this app</h3><p>${esc(a.description || a.short_description || 'Details coming soon.')}</p>
      <div class="badges" style="margin-top:12px"><button class="chip" onclick="setCategory('${a.category_id}');tab='home';render()">${esc(catName(a.category_id))}</button></div></div>
    ${a.whats_new?`<div class="facts"><h3>What's new</h3><p>${esc(a.whats_new)}</p></div>`:''}
    <div class="facts"><h3>App info — the honest facts</h3>
      <p>Size: ${a.size_mb ? a.size_mb+' MB' : 'To be announced'}<br>
      ${a.version?'Version: '+esc(a.version)+'<br>':''}
      Data usage: ${esc(a.data_usage || 'To be announced')}<br>
      Works on low-end phones: ${a.works_on_low_end===null||a.works_on_low_end===undefined ? 'To be announced' : (a.works_on_low_end?'Yes':'No')}<br>
      Permissions: ${esc(a.permissions_info || 'Explained clearly before launch — every permission will say why it is needed.')}</p></div>
    <div class="facts"><h3>Developer</h3>
      <p><strong>${esc(a.developer_name||'INDUS')}</strong>${a.developer_about?'<br>'+esc(a.developer_about):''}
      ${a.developer_email?'<br>Email: <a href="mailto:'+esc(a.developer_email)+'">'+esc(a.developer_email)+'</a>':''}
      ${a.developer_website?'<br>Website: <a href="'+esc(a.developer_website)+'" target="_blank" rel="noopener">'+esc(a.developer_website)+'</a>':''}</p></div>
    ${section('Similar apps', similar)}
    ${moreByDev.length ? section('More by '+a.developer_name, moreByDev) : ''}`;
  window.scrollTo(0,0);
}
async function shareApp(slug){
  const a = apps.find(x=>x.slug===slug); if(!a) return;
  const url = location.origin + location.pathname + '?app=' + slug;
  try{
    if(navigator.share){ await navigator.share({ title: a.name + ' on INDUS APPS Store', text: a.short_description || a.name, url }); return; }
    await navigator.clipboard.writeText(url);
    alert('Link copied. Share it anywhere.');
  }catch(e){ /* user closed the share sheet */ }
}

async function renderRequests(){
  view.innerHTML = '<h2>App Request Board</h2>' +
    Array.from({length:4},()=>'<div class="skel-row"><div class="skel skel-icon"></div><div class="skel-lines"><div class="skel skel-line long"></div><div class="skel skel-line short"></div></div></div>').join('');
  try{
    const reqs = await api('/rest/v1/app_requests?select=*,app_request_votes(count)&order=created_at.desc');
    let myVotes = new Set();
    if(session?.user?.id){
      const v = await api('/rest/v1/app_request_votes?select=request_id&user_id=eq.'+session.user.id).catch(()=>[]);
      myVotes = new Set((v||[]).map(x=>x.request_id));
    }
    reqs.sort((a,b)=>(b.app_request_votes?.[0]?.count??0)-(a.app_request_votes?.[0]?.count??0));
    view.innerHTML = `<h2>App Request Board</h2>
      <p class="state" style="padding-top:0">Ask for the app you want. The most-voted requests get built first.</p>
      <form id="reqForm" class="reqcard">
        <label>Which app do you want?<input name="title" required maxlength="80" placeholder="e.g. Hindi photo editor"></label>
        <label>Why do you need it?<textarea name="description" rows="2" maxlength="300" placeholder="One or two honest lines"></textarea></label>
        <button class="btn primary full" type="submit">Request this app</button>
        <p class="msg" id="reqMsg"></p>
      </form>
      <div class="rows">${reqs.map(r=>`<div class="row"><div class="appicon" style="background:${colorFor(r.title)}">${esc(r.title[0]||'?')}</div>
        <div style="flex:1"><h3>${esc(r.title)}</h3><div class="meta">${esc(r.description||'')}</div>
        <div class="badges"><span class="badge">${esc(r.status)}</span><span class="badge">${r.app_request_votes?.[0]?.count ?? 0} votes</span></div></div>
        <button class="btn ${myVotes.has(r.id)?'primary':''}" onclick="toggleVote('${r.id}')">${myVotes.has(r.id)?'Voted ✓':'Vote'}</button></div>`).join('') || '<p class="state">No requests yet. Be the first to ask.</p>'}</div>`;
    document.getElementById('reqForm').onsubmit = async e=>{
      e.preventDefault();
      if(!session){ openAuth(); return; }
      const f = new FormData(e.target);
      const msg = document.getElementById('reqMsg');
      try{
        await api('/rest/v1/app_requests', { method:'POST', headers:{Prefer:'return=minimal'},
          body: JSON.stringify({ user_id: session.user.id, title: f.get('title').trim(),
            description: f.get('description').trim() || null }) });
        renderRequests();
      }catch(err){ msg.textContent = err.message; }
    };
  }catch(e){ view.innerHTML = '<h2>App Request Board</h2><p class="state">Could not load requests. '+esc(e.message)+'</p>'; }
}

async function toggleVote(requestId){
  if(!session){ openAuth(); return; }
  try{
    const mine = await api('/rest/v1/app_request_votes?select=request_id&user_id=eq.'+session.user.id+'&request_id=eq.'+requestId);
    if(mine?.length){
      await api('/rest/v1/app_request_votes?user_id=eq.'+session.user.id+'&request_id=eq.'+requestId,
        { method:'DELETE', headers:{Prefer:'return=minimal'} });
    }else{
      await api('/rest/v1/app_request_votes', { method:'POST', headers:{Prefer:'return=minimal'},
        body: JSON.stringify({ user_id: session.user.id, request_id: requestId }) });
    }
    renderRequests();
  }catch(e){ alert(e.message); }
}

function renderLibrary(){
  if(!session){
    view.innerHTML = `<h2>Library</h2><p class="state">Sign in to keep your wishlist and launch notifications in one place.</p>
       <button class="iconbtn primary" onclick="openAuth()">Sign in</button>`;
    return;
  }
  const saved = apps.filter(x=>wishlist.has(x.id));
  const name = profile?.display_name || (session.user?.email||'').split('@')[0];
  view.innerHTML = `
    <div class="profile-head">
      <div class="avatar">${esc((name||'I')[0].toUpperCase())}</div>
      <div><h2 style="margin:0">${esc(name)}</h2>
      <div class="meta">${esc(session.user?.email||'')}</div></div>
    </div>
    <div class="facts"><h3>Your profile</h3>
      <label style="display:block;font-size:13px;color:var(--muted);margin:10px 0 6px">Display name</label>
      <div style="display:flex;gap:10px">
        <input id="displayName" value="${esc(profile?.display_name||'')}" placeholder="Your name" style="flex:1;background:var(--bg);border:1px solid var(--line);color:var(--text);border-radius:12px;padding:12px;font-size:15px">
        <button class="iconbtn primary" onclick="saveDisplayName()">Save</button>
      </div>
      <p class="msg" id="profileMsg"></p>
      <p style="margin-top:10px">Apps in your wishlist: <strong>${saved.length}</strong></p>
    </div>
    <h2>Your wishlist</h2>
    <div class="rows">${saved.map(appRow).join('') || '<p class="state">Nothing here yet. Pre-register any upcoming app and it will wait for you here — we will tell you the day it launches.</p>'}</div>
    <div class="facts"><h3>Account</h3>
      <p><a href="privacy.html" style="color:var(--blue)">Privacy Policy</a> · <a href="terms.html" style="color:var(--blue)">Terms of Use</a></p>
      <p style="margin-top:8px;color:var(--muted)">Want to delete your account? Message us on Instagram @indusappsofficial and we will remove it.</p>
    </div>
    <p style="margin-top:22px"><button class="iconbtn" onclick="signOut()">Sign out</button></p>`;
}
async function saveDisplayName(){
  const v = document.getElementById('displayName').value.trim();
  const msg = document.getElementById('profileMsg');
  if(!v){ msg.textContent = 'Write a name first.'; return; }
  try{
    await api('/rest/v1/profiles?id=eq.'+session.user.id, { method:'PATCH', headers:{ Prefer:'return=minimal' }, body: JSON.stringify({ display_name: v }) });
    profile = { ...(profile||{}), display_name: v };
    localStorage.setItem('indus_profile', JSON.stringify(profile));
    msg.textContent = 'Saved.';
    renderLibrary();
  }catch(e){ msg.textContent = 'Could not save right now. Please try again.'; }
}

function renderSettings(){
  const notify = localStorage.getItem('indus_notify') !== 'off';
  const dark = document.documentElement.dataset.theme === 'dark';
  view.innerHTML = `<button class="back" onclick="tab='library';render()">← Back</button>
    <h2>Settings</h2>
    <div class="facts"><h3>Notifications</h3>
      <label class="switchrow"><span>Launch notifications for saved apps</span>
      <input type="checkbox" ${notify?'checked':''} onchange="localStorage.setItem('indus_notify', this.checked?'on':'off')"></label>
    </div>
    <div class="facts"><h3>Appearance</h3>
      <label class="switchrow"><span>Dark theme</span>
      <input type="checkbox" ${dark?'checked':''} onchange="setTheme(this.checked?'dark':'light')"></label>
      <p class="msg">The store opens in the soft light theme. Dark is your choice.</p>
    </div>
    <div class="facts"><h3>Language</h3>
      <p>English. Hindi is coming soon.</p>
    </div>
    <div class="facts"><h3>About</h3>
      <p>INDUS APPS Store<br>Build. Discover. Grow.<br>
      <a href="privacy.html" style="color:var(--blue)">Privacy Policy</a> · <a href="terms.html" style="color:var(--blue)">Terms of Use</a></p>
    </div>`;
}
function setTheme(t){
  document.documentElement.dataset.theme = t;
  localStorage.setItem('indus_theme', t);
}
function render(){
  document.querySelectorAll('nav.bottom button').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
  if(tab==='requests') return renderRequests();
  if(tab==='library') return renderLibrary();
  if(tab==='settings') return renderSettings();
  renderHome();
  const deep = new URLSearchParams(location.search).get('app');
  if(deep && !window._deepOpened){ window._deepOpened = true; if(apps.some(x=>x.slug===deep)) showApp(deep); }
}
function setCategory(id){ activeCategory=id; renderHome(); }
function onSearch(v){
  searchText = v;
  const pos = document.getElementById('searchInput')?.selectionStart;
  renderHome();
  const inp = document.getElementById('searchInput');
  if(inp){ inp.focus(); try{ inp.setSelectionRange(pos,pos); }catch(e){} }
}
async function loadWishlist(){
  wishlist = new Set();
  if(!session?.user?.id) return;
  try{
    const rows = await api('/rest/v1/wishlist?select=app_id&user_id=eq.'+session.user.id);
    wishlist = new Set(rows.map(r=>r.app_id));
  }catch(e){ /* wishlist is optional on load */ }
}
async function toggleWishlist(appId, name, fromDetail=false){
  if(!session){ openAuth(); document.getElementById('authMsg').textContent = 'Sign in first, then we will notify you when ' + name + ' launches.'; return; }
  try{
    if(wishlist.has(appId)){
      await api('/rest/v1/wishlist?user_id=eq.'+session.user.id+'&app_id=eq.'+appId, { method:'DELETE', headers:{ Prefer:'return=minimal' } });
      wishlist.delete(appId);
    } else {
      await api('/rest/v1/wishlist', { method:'POST', headers:{ Prefer:'return=minimal' }, body: JSON.stringify({ user_id: session.user.id, app_id: appId }) });
      wishlist.add(appId);
    }
    if(fromDetail){ const app = apps.find(x=>x.id===appId); if(app) showApp(app.slug); }
    else render();
  }catch(e){ alert('Could not save right now. Please try again.'); }
}

document.querySelectorAll('nav.bottom button').forEach(b=>b.onclick=()=>{ tab=b.dataset.tab; activeCategory='all'; searchText=''; render(); window.scrollTo(0,0); });


let downloadingSlug = null;
function installApp(slug){
  const a = apps.find(x=>x.slug===slug);
  if(!a || !a.apk_url) return;
  if(window.INDUSApp && window.INDUSApp.install){
    // Inside the INDUS Android app: download with Play Store-style
    // inline progress on this page, then the installer opens itself.
    downloadingSlug = slug;
    setInstallUi(slug, 'downloading', 0, 0, a.size_mb || 0);
    window.INDUSApp.install(a.apk_url, slug);
    return;
  }
  const link = document.createElement('a');
  link.href = a.apk_url;
  link.download = slug + '.apk';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
function cancelInstall(){
  if(window.INDUSApp && window.INDUSApp.cancelDownload) window.INDUSApp.cancelDownload();
}
function setInstallUi(slug, state, pct, doneMB, totalMB){
  document.querySelectorAll('[data-install-btn="'+slug+'"]').forEach(btn=>{
    if(state==='downloading'){
      btn.textContent = pct + '% of ' + (totalMB ? totalMB.toFixed(0) + ' MB' : '…');
      btn.style.background = 'linear-gradient(90deg,var(--blue) ' + pct + '%,var(--pill) ' + pct + '%)';
      btn.style.color = pct > 55 ? '#fff' : 'var(--blue-dark)';
    } else if(state==='installing'){
      btn.textContent = 'Installing…';
      btn.style.background = 'var(--blue)'; btn.style.color = '#fff';
    } else {
      btn.textContent = 'Install';
      btn.style.background = ''; btn.style.color = '';
    }
  });
  const cancel = document.getElementById('cancelInstallBtn');
  if(cancel) cancel.style.display = state==='downloading' ? '' : 'none';
  const note = document.getElementById('installNote');
  if(note && state==='downloading')
    note.textContent = 'Downloading… ' + doneMB.toFixed(1) + ' MB of ' + (totalMB ? totalMB.toFixed(1) : '…') + ' MB. It will install by itself.';
  if(note && state==='installing') note.textContent = 'Download complete. Installing…';
  if(note && (state==='cancelled' || state==='failed'))
    note.textContent = state==='failed' ? 'Download failed. Check your internet and tap Install again.' : 'Download cancelled.';
}
window.onIndusDownload = function(slug, state, pct, doneMB, totalMB){
  setInstallUi(slug || downloadingSlug, state, pct, doneMB, totalMB);
  if(state==='cancelled' || state==='failed' || state==='installing') downloadingSlug = null;
};
