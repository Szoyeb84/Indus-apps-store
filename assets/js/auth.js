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
      msg.textContent = 'Welcome' + (prof[0]?.display_name ? ', '+prof[0].display_name : '') + '. Role: ' + (prof[0]?.role || 'user') + '.';
      updateAccountBtn(); setTimeout(()=>{ dialog.close(); render(); }, 900);
    } else {
      msg.textContent = 'Account created. Check your email to confirm, then sign in.';
    }
  }catch(e){ msg.textContent = e.message; }
}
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
(async function handleRecovery(){
  const hash = new URLSearchParams(location.hash.slice(1));
  if(hash.get('type') !== 'recovery' || !hash.get('access_token')) return;
  const token = hash.get('access_token');
  history.replaceState(null,'',location.pathname);
  const pw = prompt('Set your new INDUS password (at least 8 characters):');
  if(!pw || pw.length < 8){ alert('Password not set. Use the email link again when ready.'); return; }
  try{
    const r = await fetch(CFG.supabaseUrl + '/auth/v1/user', {
      method:'PUT',
      headers:{ apikey: CFG.supabasePublishableKey, Authorization:'Bearer '+token, 'Content-Type':'application/json' },
      body: JSON.stringify({ password: pw })
    });
    if(!r.ok) throw new Error('Could not set password ('+r.status+')');
    alert('Password set. Now sign in with your email and new password.');
    openAuth();
  }catch(err){ alert(err.message); }
})();
document.getElementById('signInBtn').onclick = ()=>authCall('/auth/v1/token?grant_type=password');
document.getElementById('signUpBtn').onclick = ()=>authCall('/auth/v1/signup');
function signOut(){ session=null; localStorage.removeItem('indus_session'); updateAccountBtn(); render(); }
function updateAccountBtn(){
  document.getElementById('accountBtn').textContent = session ? (session.user?.email?.split('@')[0] || 'Account') : 'Sign in';
}

// ---- Load live data ----
(async function init(){
  updateAccountBtn();
  view.innerHTML = '<p class="state">Loading the store…</p>';
  try{
    [categories, apps] = await Promise.all([
      api('/rest/v1/categories?select=*&order=sort_order'),
      api('/rest/v1/apps?select=*&order=is_featured.desc,name')
    ]);
    render();
  }catch(e){
    view.innerHTML = '<p class="state">The store could not load right now. '+esc(e.message)+'</p>';
  }
})();
