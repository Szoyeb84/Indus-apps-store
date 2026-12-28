// INDUS APPS Store — one normal login; role read from the database
// ---- Auth (one normal login; role read from profiles) ----
const dialog = document.getElementById('authDialog');
function openAuth(){ dialog.showModal(); }
document.getElementById('closeAuth').onclick = ()=>dialog.close();
document.getElementById('accountBtn').onclick = ()=>{
  if(session){ tab='library'; render(); } else openAuth();
};
async function authCall(path){
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const msg = document.getElementById('authMsg');
  if(!email || !password){ msg.textContent='Enter your email and password.'; return; }
  msg.textContent='Please wait…';
  try{
    const data = await api(path, { method:'POST', body: JSON.stringify({email, password}) });
    if(data.access_token){
      session = data; localStorage.setItem('indus_session', JSON.stringify(data));
      const prof = await api('/rest/v1/profiles?select=role,display_name&id=eq.'+data.user.id);
      profile = prof[0] || null; localStorage.setItem('indus_profile', JSON.stringify(profile));
      msg.textContent = 'Welcome' + (prof[0]?.display_name ? ', '+prof[0].display_name : '') + '. Role: ' + (prof[0]?.role || 'user') + '.';
      updateAccountBtn(); loadWishlist().then(()=>setTimeout(()=>{ dialog.close(); render(); }, 900));
    } else {
      msg.textContent = 'Account created. Check your email to confirm, then sign in.';
    }
  }catch(e){ msg.textContent = e.message; }
}
document.getElementById('googleBtn').onclick = ()=>{
  if(!document.getElementById('agreeTerms').checked){
    document.getElementById('authMsg').textContent = 'Please tick the box to agree to the Terms of Use and Privacy Policy first.';
    return;
  }
  const redirect = encodeURIComponent(location.origin + location.pathname);
  location.href = CFG.supabaseUrl + '/auth/v1/authorize?provider=google&redirect_to=' + redirect;
};
// Returning from Google sign-in: session tokens arrive in the URL hash
(async function handleOAuthReturn(){
  const hash = new URLSearchParams(location.hash.slice(1));
  if(!hash.get('access_token') || hash.get('type') === 'recovery') return;
  const token = hash.get('access_token');
  history.replaceState(null,'',location.pathname);
  try{
    const user = await api('/auth/v1/user', { headers:{ Authorization:'Bearer '+token } });
    session = { access_token: token, refresh_token: hash.get('refresh_token'), user };
    localStorage.setItem('indus_session', JSON.stringify(session));
    const prof = await api('/rest/v1/profiles?select=role,display_name&id=eq.'+user.id);
    profile = prof[0] || null; localStorage.setItem('indus_profile', JSON.stringify(profile));
    updateAccountBtn(); render();
  }catch(e){ /* stay signed out */ }
})();
document.getElementById('forgotLink').onclick = async (e)=>{
  e.preventDefault();
  const email = document.getElementById('email').value.trim();
  const msg = document.getElementById('authMsg');
  if(!email){ msg.textContent='Type your email first, then tap this link.'; return; }
  msg.textContent='Sending email…';
  try{
    await api('/auth/v1/recover', { method:'POST', body: JSON.stringify({email, redirect_to: location.origin + location.pathname}) });
    msg.textContent='Email sent. Open it, tap the link, and set your password there.';
  }catch(err){ msg.textContent = err.message; }
};
// Returning from a password-reset email: #access_token=...&type=recovery
(function handleRecovery(){
  const hash = new URLSearchParams(location.hash.slice(1));
  const msg = document.getElementById('authMsg');
  if(hash.get('error_description') || hash.get('error')){
    history.replaceState(null,'',location.pathname);
    openAuth();
    msg.textContent = 'That email link has expired or was already used. Type your email and tap "Forgot password" to get a fresh link, then open it right away.';
    return;
  }
  if(hash.get('type') !== 'recovery' || !hash.get('access_token')) return;
  const token = hash.get('access_token');
  history.replaceState(null,'',location.pathname);
  openAuth();
  document.querySelector('#authDialog h2').textContent = 'Set your password';
  msg.textContent = 'Type your new password below (at least 8 characters), then tap Set password.';
  const btn = document.getElementById('signInBtn');
  btn.textContent = 'Set password';
  document.getElementById('signUpBtn').style.display = 'none';
  btn.onclick = async ()=>{
    const pw = document.getElementById('password').value;
    if(!pw || pw.length < 8){ msg.textContent = 'Password must be at least 8 characters.'; return; }
    msg.textContent = 'Setting password…';
    try{
      const r = await fetch(CFG.supabaseUrl + '/auth/v1/user', {
        method:'PUT',
        headers:{ apikey: CFG.supabasePublishableKey, Authorization:'Bearer '+token, 'Content-Type':'application/json' },
        body: JSON.stringify({ password: pw })
      });
      const data = await r.json().catch(()=>({}));
      if(!r.ok) throw new Error((data.msg || data.message || data.error_description || 'Could not set password') + ' ('+r.status+'). Get a fresh link and try again.');
      msg.textContent = 'Password set. Now sign in with your email and new password.';
      btn.textContent = 'Sign in';
      document.getElementById('signUpBtn').style.display = '';
      btn.onclick = ()=>authCall('/auth/v1/token?grant_type=password');
    }catch(err){ msg.textContent = err.message; }
  };
})();
document.getElementById('signInBtn').onclick = ()=>authCall('/auth/v1/token?grant_type=password');
document.getElementById('signUpBtn').onclick = ()=>{
  if(!document.getElementById('agreeTerms').checked){
    document.getElementById('authMsg').textContent = 'Please tick the box to agree to the Terms of Use and Privacy Policy first.';
    return;
  }
  authCall('/auth/v1/signup');
};
function signOut(){ session=null; profile=null; localStorage.removeItem('indus_session'); localStorage.removeItem('indus_profile'); updateAccountBtn(); render(); }
function updateAccountBtn(){
  const btn = document.getElementById('accountBtn');
  const av = document.getElementById('avatarBtn');
  if(session){
    btn.style.display = 'none';
    av.style.display = 'grid';
    const name = profile?.display_name || session.user?.email?.split('@')[0] || 'I';
    av.textContent = name[0].toUpperCase();
  } else {
    btn.style.display = '';
    av.style.display = 'none';
    btn.textContent = 'Sign in';
  }
}
document.getElementById('avatarBtn').onclick = ()=>{
  const name = profile?.display_name || session?.user?.email?.split('@')[0] || 'Your account';
  document.getElementById('sheetName').textContent = name;
  document.getElementById('sheetEmail').textContent = session?.user?.email || '';
  document.getElementById('sheetAvatar').textContent = name[0].toUpperCase();
  document.getElementById('profileSheet').showModal();
};
function menuGo(where){
  document.getElementById('profileSheet').close();
  if(where==='help'){ location.href = 'https://www.instagram.com/indusappsofficial'; return; }
  tab = (where==='requests') ? 'requests' : (where==='settings' ? 'settings' : 'library');
  render(); window.scrollTo(0,0);
  if(where==='profile'){ setTimeout(()=>document.getElementById('displayName')?.focus(), 100); }
}

// Keep the saved role fresh for an existing session
if(session?.user?.id){
  api('/rest/v1/profiles?select=role,display_name&id=eq.'+session.user.id)
    .then(prof=>{ profile = prof[0] || profile; localStorage.setItem('indus_profile', JSON.stringify(profile)); if(tab==='library') render(); })
    .catch(()=>{});
}

// ---- Load live data ----
(async function init(){
  updateAccountBtn();
  try{
    const rows = await api('/rest/v1/site_settings?select=value&key=eq.maintenance');
    if(rows?.[0]?.value?.on && profile?.role !== 'admin' && profile?.role !== 'team'){
      document.body.innerHTML = `<div style="min-height:100vh;display:grid;place-items:center;background:#f4f6fb;font-family:system-ui,sans-serif;padding:24px">
        <div style="text-align:center;max-width:420px">
          <div style="font-size:64px;font-weight:800;color:#1c2b4a">404</div>
          <h1 style="color:#1c2b4a;margin:8px 0">Server maintenance</h1>
          <p style="color:#5a6a8a;line-height:1.6">INDUS APPS is under maintenance right now.<br>Please come back soon.</p>
          <p style="color:#8a97b5;font-size:13px;letter-spacing:2px;margin-top:28px">BUILD. DISCOVER. GROW.</p>
        </div></div>`;
      return;
    }
  }catch(e){}
  view.innerHTML = '<div class="skel skel-banner"></div>' +
    Array.from({length:6},()=>'<div class="skel-row"><div class="skel skel-icon"></div><div class="skel-lines"><div class="skel skel-line long"></div><div class="skel skel-line short"></div></div></div>').join('');
  try{
    [categories, apps, spotlights] = await Promise.all([
      api('/rest/v1/categories?select=*&order=sort_order'),
      api('/rest/v1/apps?select=*&order=is_featured.desc,name'),
      api('/rest/v1/spotlights?select=*&is_active=eq.true&order=sort_order,created_at').catch(()=>[])
    ]);
    await loadWishlist();
    render();
  }catch(e){
    view.innerHTML = '<p class="state">The store could not load right now. '+esc(e.message)+'</p>';
  }
})();
