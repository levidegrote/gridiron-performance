/* Gridiron cloud accounts. Existing browser accounts and saved data are kept separately. */
(()=>{
'use strict';
const URL_BASE='https://yzcprzqclrqoegyscflm.supabase.co';
const PUBLISHABLE_KEY='sb_publishable_SmaKmc7_1XSElHuuaJljag_tQKtcN02';
const SDK='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js';
const CALLBACK=location.origin+'/gridiron-performance/src/index.html';
const MODES=Object.keys(modeLabels), marker='gridiron-cloud-active-v1', table='gridiron_training_states';
let client=null,loading=null,cloudId=null,cloudReady=false,cloudBusy=false,cloudTimer=null,cloudMessage='',dialog=null,authAction='login',working=false,recovering=false,conflicts=new Set();
const cloudAccount=()=>!!account&&!!cloudId&&account.id==='cloud-'+cloudId;
const dataKey=(id,m)=>'gridiron-account:cloud-'+id+':'+m;
const metaKey=(id,m)=>'gridiron-cloud-meta:'+id+':'+m;
const readMeta=(id,m)=>storedJSON(metaKey(id,m),{revision:0,dirty:false});
const writeMeta=(id,m,v)=>localStorage.setItem(metaKey(id,m),JSON.stringify(v));
const validState=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Array.isArray(v.history)&&v.plans&&typeof v.plans==='object'&&Array.isArray(v.schedule);
function status(message){cloudMessage=message;const el=document.getElementById('cloudSyncStatus');if(el)el.textContent=message}
function errorText(e){return String(e?.message||'Unable to connect. Try again when online.')}
async function getClient(){
 if(client)return client;
 if(!loading)loading=(async()=>{
  if(!window.supabase?.createClient)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=SDK;script.async=true;script.crossOrigin='anonymous';script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('Cloud login could not load. Check your connection.'))};document.head.append(script)});
  if(!window.supabase?.createClient)throw Error('Cloud login library unavailable.');
  client=window.supabase.createClient(URL_BASE,PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'gridiron-supabase-auth-v1',flowType:'implicit'}});
  client.auth.onAuthStateChange((event,session)=>{
   if(event==='PASSWORD_RECOVERY')recovering=true;
   if(event==='SIGNED_OUT'||(cloudId&&session?.user?.id&&session.user.id!==cloudId)){
    setTimeout(()=>{if(cloudAccount()){cloudReady=false;cloudId=null;conflicts.clear();localStorage.removeItem(marker);originalSignOut();}},0);
   }
  });
  return client;
 })().catch(e=>{loading=null;throw e});
 return loading;
}
async function authenticatedUser(c){
 const {data,error}=await c.auth.getUser();
 if(error||!data?.user)throw Error('Cloud session expired. Sign in again.');
 return data.user;
}
async function remoteRows(c,id){
 const {data,error}=await c.from(table).select('program,state,revision,updated_at').eq('user_id',id);
 if(error)throw error;
 for(const row of data||[])if(!MODES.includes(row.program)||!validState(row.state)||!Number.isSafeInteger(Number(row.revision)))throw Error('Unrecognized cloud workout data. Local data was not changed.');
 return new Map((data||[]).map(row=>[row.program,row]));
}
function keepRemote(id,m,row){
 if(row){localStorage.setItem(dataKey(id,m),JSON.stringify(row.state));writeMeta(id,m,{revision:Number(row.revision),dirty:false})}
}
function localSnapshot(a){
 if(!a||a.id.startsWith('cloud-'))return null;
 const out={};
 for(const m of MODES){const v=storedJSON('gridiron-account:'+a.id+':'+m,null);if(validState(v)&&(v.profile||v.history.length))out[m]=v}
 return out;
}
async function enterCloud(user,copy=null){
 const c=await getClient(),id=user.id;
 const rows=await remoteRows(c,id);
 const previousAccount=account;
 if(previousAccount&&!cloudAccount())save();
 conflicts.clear();
 let copied=false,copyBlocked=false;
 if(copy&&Object.keys(copy).length){
  const meaningful=v=>validState(v)&&!!(v.profile||v.history.length||Object.keys(v.plans).length);
  const hasCache=MODES.some(m=>meaningful(storedJSON(dataKey(id,m),null)));
  const hasRemote=[...rows.values()].some(row=>meaningful(row.state));
  if(hasRemote||hasCache)copyBlocked=true;
  else{
   for(const [m,v] of Object.entries(copy)){localStorage.setItem(dataKey(id,m),JSON.stringify(v));writeMeta(id,m,{revision:Number(rows.get(m)?.revision||0),dirty:true})}
   copied=true;
  }
 }
 for(const m of MODES){
  const row=rows.get(m),meta=readMeta(id,m),local=localStorage.getItem(dataKey(id,m));
  if(meta.dirty&&local){
   if(Number(row?.revision||0)!==Number(meta.revision||0))conflicts.add(m);
  }else if(row)keepRemote(id,m,row);
  else if(local&&Number(meta.revision)>0)conflicts.add(m);
 }
 forgetSession(); // local credentials and stored workouts remain intact
 cloudId=id;cloudReady=true;
 localStorage.setItem(marker,id);
 const preferred=MODES.find(m=>storedJSON(dataKey(id,m),null)?.profile);
 const person={id:'cloud-'+id,name:String(user.user_metadata?.display_name||user.email?.split('@')[0]||'Athlete').slice(0,40),email:user.email||'',cloud:true};
 if(preferred&&!localStorage.getItem(accountModeKey(person)))localStorage.setItem(accountModeKey(person),preferred);
 activateAccount(person);
 status(copyBlocked?'Cloud account already contains data. No local workouts were copied. Your local account remains available.':copied?'Local workouts copied to cloud account on this device. Syncing…':conflicts.size?'Sync conflict: both copies are preserved. Resolve in Settings.':'Cloud account connected.');
 closeDialog();applyLandingTab();render();appScrollTo(0,0);scheduleSync();
}
const originalSave=save;
save=function(){
 if(!cloudAccount()||!cloudReady)return originalSave();
 const id=cloudId,m=mode,key=dataKey(id,m),before=localStorage.getItem(key),after=JSON.stringify(S);
 if(before!==after){
  try{
   const old=readMeta(id,m);writeMeta(id,m,{revision:Number(old.revision)||0,dirty:true});
   originalSave();if(localStorage.getItem(key)!==after)throw Error('Browser storage full');
   status(conflicts.size?'Sync conflict — both copies kept.':'Saved on device; syncing…');
   scheduleSync();
  }catch(e){status('Could not save locally. Keep this page open and export your data.');storage=false}
 }else originalSave();
};
function scheduleSync(){
 if(!cloudReady||!cloudAccount())return;
 clearTimeout(cloudTimer);cloudTimer=setTimeout(()=>{syncCloud(false).catch(()=>{})},1200);
}
async function syncCloud(pull=false){
 if(!cloudAccount()||!cloudReady||cloudBusy)return false;
 const id=cloudId;cloudBusy=true;
 let reload=false;
 try{
  const c=await getClient();
  const {data:sessionData,error:sessionError}=await c.auth.getSession();
  if(sessionError||sessionData?.session?.user?.id!==id)throw Error('Sign in again to sync.');
  const rows=await remoteRows(c,id);
  if(!cloudAccount()||cloudId!==id)return false;
  for(const m of MODES){
   const row=rows.get(m),meta=readMeta(id,m),local=localStorage.getItem(dataKey(id,m)),remoteRevision=Number(row?.revision||0);
   if(meta.dirty&&local){
    if(remoteRevision!==Number(meta.revision||0)){conflicts.add(m);continue}
    const state=JSON.parse(local);
    if(!validState(state))throw Error('Local workout data is invalid; no cloud copy was overwritten.');
    let result;
    if(remoteRevision===0)result=await c.from(table).insert({user_id:id,program:m,state,revision:1}).select('revision').single();
    else result=await c.from(table).update({state,revision:remoteRevision+1,updated_at:new Date().toISOString()}).eq('user_id',id).eq('program',m).eq('revision',remoteRevision).select('revision').maybeSingle();
    if(result.error){if(result.error.code==='23505'){conflicts.add(m);continue}throw result.error}
    if(!result.data){conflicts.add(m);continue}
    if(!cloudAccount()||cloudId!==id)return false;
    writeMeta(id,m,{revision:Number(result.data.revision),dirty:localStorage.getItem(dataKey(id,m))!==local});
    conflicts.delete(m);
   }else if(pull&&row&&remoteRevision!==Number(meta.revision||0)){
    if(localStorage.getItem(dataKey(id,m))!==local||readMeta(id,m).dirty)continue;
    keepRemote(id,m,row);conflicts.delete(m);if(m===mode)reload=true;
   }else if(!row&&local&&Number(meta.revision)>0)conflicts.add(m);
  }
  if(!cloudAccount()||cloudId!==id)return false;
  if(reload){S=loadMode(mode);normalizeMode();syncSchedule();focusChoice=null;render()}
  const pending=MODES.some(m=>readMeta(id,m).dirty);
  status(conflicts.size?'Sync conflict in '+[...conflicts].map(m=>modeLabels[m]).join(', ')+'. Both copies are safe.':pending?'Changes queued for sync.':'Synced · '+new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
  if(pending&&!conflicts.size)scheduleSync();
  return !pending&&!conflicts.size;
 }catch(e){status('Saved locally. Cloud sync unavailable: '+errorText(e));return false}
 finally{cloudBusy=false}
}
function downloadSnapshot(){
 if(!cloudAccount())return;
 const out={};
 for(const m of MODES){const v=storedJSON(dataKey(cloudId,m),null);if(validState(v))out[m]=v}
 const url=URL.createObjectURL(new Blob([JSON.stringify({format:'gridiron-cloud-device-backup',version:1,programs:out},null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='gridiron-device-backup-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function useCloudCopy(){
 if(!cloudAccount()||cloudBusy)return;
 if(!confirm('Use the server copy for conflicting programs? A separate backup of this device will be kept.'))return;
 const id=cloudId;cloudBusy=true;
 try{
  const c=await getClient();const user=await authenticatedUser(c);if(user.id!==id)throw Error('Account changed.');
  const rows=await remoteRows(c,id);
  if(!cloudAccount()||cloudId!==id)throw Error('Account changed.');
  for(const m of [...conflicts]){
   const row=rows.get(m);if(!row)continue;
   const local=localStorage.getItem(dataKey(id,m));
   if(local)localStorage.setItem('gridiron-cloud-conflict-backup:'+id+':'+m+':'+Date.now(),local);
   keepRemote(id,m,row);conflicts.delete(m);
  }
  S=loadMode(mode);normalizeMode();syncSchedule();focusChoice=null;render();
  status(conflicts.size?'Some conflicts could not be resolved automatically.':'Cloud version restored. Device backup retained.');
 }catch(e){status(errorText(e))}finally{cloudBusy=false}
}
const originalSignOut=signOutAccount;
signOutAccount=function(){
 if(!cloudAccount())return originalSignOut();
 if(working)return;
 working=true;
 (async()=>{
  try{
   save();const ok=await syncCloud(false);
   if(!ok&&!confirm('Some changes might not be synchronized. They remain saved on this device. Sign out anyway?'))return;
   clearTimeout(cloudTimer);
   const c=await getClient(),result=await c.auth.signOut({scope:'local'});
   if(result.error)throw result.error;
   cloudReady=false;cloudId=null;conflicts.clear();localStorage.removeItem(marker);originalSignOut();
  }catch(e){status('Sign-out failed: '+errorText(e))}
  finally{working=false}
 })();
};
function closeDialog(){if(dialog?.open)dialog.close()}
function formStatus(message){const el=document.getElementById('cloudAuthStatus');if(el)el.textContent=message}
function drawDialog(){
 const signup=authAction==='signup',reset=authAction==='reset',recover=authAction==='recover';
 dialog.innerHTML='<section class="cloud-dialog-content"><div class="row between"><div><div class="eyebrow">GRIDIRON CLOUD</div><h2>'+(recover?'Set new password':reset?'Reset password':signup?'Create online account':'Sign in on any device')+'</h2></div><button type="button" id="cloudClose" aria-label="Close">✕</button></div>'+(!recover?'<div class="row cloud-auth-switch"><button type="button" data-cloud-action="login" class="'+(authAction==='login'?'primary':'')+'">Sign in</button><button type="button" data-cloud-action="signup" class="'+(signup?'primary':'')+'">Create account</button></div>':'')+
 '<form id="cloudAuthForm">'+(!recover?'<label for="cloudEmail">Email</label><input id="cloudEmail" name="email" type="email" autocomplete="email" required>':'')+(signup?'<label for="cloudName">Athlete name</label><input id="cloudName" name="displayName" autocomplete="name" maxlength="40" required>':'')+(!reset?'<label for="cloudPassword">Password</label><input id="cloudPassword" name="password" type="password" autocomplete="'+(signup||recover?'new-password':'current-password')+'" '+(signup||recover?'minlength="10" ':'')+'maxlength="128" required>':'')+((signup||recover)?'<label for="cloudConfirm">Confirm password</label><input id="cloudConfirm" name="confirmPassword" type="password" autocomplete="new-password" minlength="10" required>':'')+
 (!recover&&!reset&&account&&!cloudAccount()?'<label class="cloud-migrate"><input name="copyLocal" type="checkbox"> Copy my existing profile, training history and settings to this online account, if it has no saved workouts. My local copy stays on this device.</label>':'')+
 '<button type="submit" class="primary full" '+(working?'disabled':'')+'>'+(recover?'Save new password':reset?'Send reset email':signup?'Create online account':'Sign in')+'</button></form>'+(!recover&&!reset?'<button type="button" class="full" data-cloud-action="reset">Forgot password?</button>':'')+'<p id="cloudAuthStatus" role="status"></p><small>'+(recover?'Choose a unique password.':reset?'If your account can receive email, use the link to reset your password.':'Cloud accounts store your training data privately in Supabase. Existing browser-only accounts remain separate.')+'</small></section>';
}
function openDialog(action='login'){
 authAction=action;
 if(!dialog){dialog=document.createElement('dialog');dialog.id='cloudAuthDialog';dialog.className='cloud-auth-dialog';document.body.append(dialog);
 dialog.addEventListener('cancel',ev=>{if(working)ev.preventDefault()});
 dialog.addEventListener('click',ev=>{
  const b=ev.target.closest('button');if(!b||working)return;
  if(b.id==='cloudClose'){closeDialog();return}
  if(b.dataset.cloudAction){const email=dialog.querySelector('#cloudEmail')?.value||'';authAction=b.dataset.cloudAction;drawDialog();const input=dialog.querySelector('#cloudEmail');if(input)input.value=email}
 });
 dialog.addEventListener('submit',async ev=>{
  if(ev.target.id!=='cloudAuthForm')return;ev.preventDefault();if(working)return;
  const f=ev.target.elements,email=String(f.email?.value||'').trim(),password=String(f.password?.value||'');
  const actionNow=authAction,copy=f.copyLocal?.checked?localSnapshot(account):null;
  if((actionNow==='signup'||actionNow==='recover')&&password!==f.confirmPassword?.value){formStatus('Passwords do not match.');return}
  working=true;const button=ev.target.querySelector('button[type=submit]');button.disabled=true;formStatus('Connecting…');
  try{
   const c=await getClient();
   if(actionNow==='reset'){
    const {error}=await c.auth.resetPasswordForEmail(email,{redirectTo:CALLBACK+'?cloud=recovery'});if(error)throw error;
    formStatus('Check your email for a password reset link.');return;
   }
   if(actionNow==='recover'){
    const {error}=await c.auth.updateUser({password});if(error)throw error;
    recovering=false;history.replaceState({},'',CALLBACK);await enterCloud(await authenticatedUser(c));return;
   }
   if(actionNow==='signup'){
    const {data,error}=await c.auth.signUp({email,password,options:{data:{display_name:String(f.displayName?.value||'').trim()},emailRedirectTo:CALLBACK}});if(error)throw error;
    if(!data.session){formStatus('Check your email to confirm your account. Return to this device and sign in to copy existing workouts, if desired.');return}
   }else{
    const {error}=await c.auth.signInWithPassword({email,password});if(error)throw error;
   }
   await enterCloud(await authenticatedUser(c),copy);
  }catch(e){formStatus(errorText(e))}
  finally{working=false;button.disabled=false}
 });
 }
 drawDialog();if(!dialog.open)dialog.showModal();
}
const oldLogin=loginPage;
loginPage=function(){
 const html=oldLogin();
 return html.replace('<div class="auth-switch">','<section class="panel cloud-entry"><div class="eyebrow">SYNC ACROSS DEVICES</div><h2>Online account</h2><p>Sign in with email to access your workouts on another phone or computer.</p><button type="button" id="cloudOpen" class="primary full">Cloud sign in / create account</button></section><div class="auth-switch">');
};
const oldProfile=profile;
profile=function(){
 let html=oldProfile();
 if(!account||!S.profile||baselinePage||programOpen||editing||formSelected||formLibraryOpen||recoveryOpen||checkinOpen)return html;
 if(cloudAccount()){
  html=html.replace('SIGNED IN / LOCAL ACCOUNT','SIGNED IN / CLOUD ACCOUNT').replace('Your training programs and saved history belong to this browser account.','Your training data is stored on this device and synchronized to your online account.');
  return '<section class="elite-settings-row"><div class="eyebrow">CLOUD SYNC</div><h3>'+esc(account.email||account.name)+'</h3><p id="cloudSyncStatus" role="status">'+esc(cloudMessage||'Connected')+'</p><button type="button" class="full" id="cloudSyncNow">Sync now</button><button type="button" class="full" id="cloudDownload">Export device backup</button>'+(conflicts.size?'<button type="button" class="full" id="cloudUseRemote">Use cloud version (keep local backup)</button>':'')+'<small>Automatic uploads when you save. Sync now to check another device. Conflicts never overwrite either copy silently.</small></section>'+html;
 }
 return '<section class="elite-settings-row"><div class="eyebrow">CROSS-DEVICE ACCOUNT</div><h3>Cloud sign in</h3><p>Keep your existing local account or explicitly copy its workouts to a new online account.</p><button type="button" class="primary full" id="cloudOpen">Connect online account</button></section>'+html;
};
document.addEventListener('click',ev=>{
 const b=ev.target.closest?.('#cloudOpen,#cloudSyncNow,#cloudDownload,#cloudUseRemote');if(!b)return;
 ev.preventDefault();ev.stopImmediatePropagation();
 if(b.id==='cloudOpen'){openDialog();return}
 if(b.id==='cloudSyncNow'){save();syncCloud(true).then(()=>{if(tab==='profile'&&cloudAccount())render()});return}
 if(b.id==='cloudDownload'){downloadSnapshot();return}
 if(b.id==='cloudUseRemote')useCloudCopy();
},true);
// Authenticated bridge for coach features; never exposes administrative credentials.
window.GridironCloud=Object.freeze({
 async access(){if(!cloudAccount()||!cloudReady)throw Error('Sign in to your online account first.');const c=await getClient();const user=await authenticatedUser(c);if(user.id!==cloudId||!cloudAccount())throw Error('Account changed.');return {client:c,userId:user.id}},
 active:()=>cloudAccount()&&cloudReady,
 sync:()=>syncCloud(true)
});
window.addEventListener('online',()=>{if(cloudAccount())scheduleSync()});
window.addEventListener('focus',()=>{if(cloudAccount()&&!dialog?.open&&!dlg.open&&!pending&&!document.activeElement?.matches('input,select,textarea'))syncCloud(true).catch(()=>{})});
const css=document.createElement('style');css.textContent='.cloud-auth-dialog{width:min(94vw,440px);max-height:85dvh;overflow:auto;padding:16px;background:var(--ui-surface,#1b1727);color:var(--ui-ink,#fff);border:1px solid var(--ui-line,#a681cf);border-radius:22px}.cloud-auth-dialog::backdrop{background:#000a}.cloud-dialog-content h2{margin:4px 0 10px}.cloud-dialog-content label{display:block}.cloud-dialog-content .cloud-migrate{display:flex;gap:8px;align-items:start;font-size:12px;line-height:1.5;margin:12px 0}.cloud-migrate input{flex:0 0 18px;width:18px;height:18px}.cloud-auth-switch>button{flex:1}.cloud-entry{margin:12px 0}.cloud-auth-dialog #cloudAuthStatus{min-height:1em;overflow-wrap:anywhere}';document.head.append(css);
render();
(async()=>{
 const hash=location.hash,params=new URLSearchParams(location.search),callback=params.get('cloud')==='recovery'||/access_token=|type=recovery|error_description=/.test(hash);
 if(!localStorage.getItem(marker)&&!callback)return;
 try{
  const c=await getClient();const {data,error}=await c.auth.getSession();if(error)throw error;
  if(recovering||params.get('cloud')==='recovery'||/type=recovery/.test(hash)){
   if(!data.session)throw Error('Recovery link expired or invalid. Request another reset email.');
   recovering=true;openDialog('recover');return;
  }
  if(data.session)await enterCloud(await authenticatedUser(c));
  else localStorage.removeItem(marker);
 }catch(e){localStorage.removeItem(marker);openDialog('login');formStatus(errorText(e))}
})();
})();
