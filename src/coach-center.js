/* Consent-based coaching. No coach reads the athlete's private training-state table. */
(()=>{
'use strict';
const C=window.GridironCloud;if(!C)return;
const T={coach:'gridiron_coaches',link:'gridiron_coach_links',assignment:'gridiron_coach_assignments',progress:'gridiron_coach_progress'};
let dialog=null,owner='',links=[],incoming=[],registered=null,roster=[],reports=[],assigned=[],selected='',coachDate='',draft=[],draftTitle='',view='athlete',busy=false,loading=false,notice='',shareTimer=null,shareFingerprint=new Map(),lastRefresh=0;
const mine=()=>C.active()&&account?.id?.startsWith('cloud-')?account.id.slice(6):'';
const clean=(v,n)=>String(v||'').trim().slice(0,n);
const uuid=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const weekday=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(parse(d).getTime())&&dateStr(parse(d))===d&&[1,2,3,4,5].includes(parse(d).getDay());
const own=()=>{const id=mine();if(id!==owner){owner=id;links=[];incoming=[];registered=null;roster=[];reports=[];assigned=[];selected='';draft=[];draftTitle='';coachDate='';shareFingerprint.clear();lastRefresh=0;if(dialog?.open)dialog.close()}return id};
const rowKey=l=>l.athlete_id+'|'+l.program;
const result=async q=>{const r=await q;if(r.error)throw r.error;return r.data};
const authorized=async()=>{const id=own();if(!id)throw Error('Sign in with an online account first.');const a=await C.access();if(a.userId!==id||mine()!==id)throw Error('Account changed.');return a};
function status(t){notice=t;const n=dialog?.querySelector('[data-coach-status]');if(n)n.textContent=t}
const exerciseIds=()=>Object.keys(E).filter(id=>gymAllowed(id)&&!['speed','power'].includes(E[id][6])&&id!=='neck');
const validExercise=e=>e&&exerciseIds().includes(e.id)&&Number.isInteger(e.sets)&&e.sets>=1&&e.sets<=5&&Number.isInteger(e.reps)&&e.reps>=1&&e.reps<=20;
function validateDraft(rows){return Array.isArray(rows)&&rows.length<=8&&rows.every(validExercise)&&new Set(rows.map(e=>e.id)).size===rows.length}
function safeForAthlete(e){
 if(!validExercise(e))return false;
 if(effectiveEquipment()==='gym')return true;
 const eq=effectiveEquipment(),allowed=new Set(Object.values(muscleExercises[eq]||{}).flat());
 if(eq==='bodyweight')return allowed.has(e.id);
 return allowed.has(e.id)||Object.values(muscleExercises.bodyweight).flat().includes(e.id);
}
function sharedLogs(state,linkedAt,asOf=today()){
 const start=parse(asOf);start.setDate(start.getDate()-29);const earliest=dateStr(start);
 return (state?.history||[]).filter(x=>E[x.ex]&&typeof x.date==='string'&&x.date>=earliest&&x.date<=asOf&&Number(x.stamp)>=Date.parse(linkedAt)&&Number.isFinite(+x.w)&&+x.w>=0&&Number.isFinite(+x.reps)&&+x.reps>=0).slice(-500).map(x=>({date:x.date,exercise:E[x.ex][0],set:Math.max(1,Math.round(+x.set||1)),weight:Math.round(+x.w*100)/100,reps:Math.round(+x.reps),target:Math.max(1,Math.round(+x.target||1))}));
}
async function publish(){
 const id=own();if(!id||!links.length)return;
 try{
  const {client,userId}=await authorized();
  for(const l of links.filter(x=>x.athlete_id===id)){
   if(mine()!==id)return;
   const state=storedJSON('gridiron-account:cloud-'+id+':'+l.program,null);
   const logs=sharedLogs(state,l.created_at),key=l.coach_id+'|'+l.program,fingerprint=JSON.stringify(logs);
   if(shareFingerprint.get(key)===fingerprint)continue;
   await result(client.from(T.progress).upsert({athlete_id:userId,coach_id:l.coach_id,program:l.program,logs,updated_at:new Date().toISOString()},{onConflict:'athlete_id,coach_id,program'}));
   shareFingerprint.set(key,fingerprint);
  }
 }catch(e){if(dialog?.open)status('Training log sharing could not update. Refresh to retry.')}
}
function queueShare(){clearTimeout(shareTimer);if(own()&&links.some(l=>l.athlete_id===owner))shareTimer=setTimeout(publish,1800)}
const oldSave=save;save=function(){const out=oldSave();queueShare();return out};
async function refreshData({show=false}={}){
 if(loading||!own())return;loading=true;
 try{
  const {client,userId:id}=await authorized();
  const [c,l,a,p]=await Promise.all([
   result(client.from(T.coach).select('coach_id,display_name').eq('coach_id',id).maybeSingle()),
   result(client.from(T.link).select('athlete_id,coach_id,program,athlete_name,coach_label,created_at').or('athlete_id.eq.'+id+',coach_id.eq.'+id)),
   result(client.from(T.assignment).select('athlete_id,coach_id,program,workout_date,title,exercises,revision,updated_at').or('athlete_id.eq.'+id+',coach_id.eq.'+id).gte('workout_date',today()).order('workout_date').limit(500)),
   result(client.from(T.progress).select('athlete_id,coach_id,program,logs,updated_at').eq('coach_id',id))
  ]);
  if(mine()!==id)return;
  registered=c;links=l||[];roster=links.filter(x=>x.coach_id===id);incoming=(a||[]).filter(x=>x.athlete_id===id);assigned=(a||[]).filter(x=>x.coach_id===id);reports=p||[];
  if(!roster.some(x=>rowKey(x)===selected)){selected=roster[0]?rowKey(roster[0]):'';loadDraft()}
  lastRefresh=Date.now();queueShare();
  if(show&&dialog?.open)draw();
 }catch(e){if(show)status(String(e.message||'Unable to load coaching.'))}
 finally{loading=false}
}
const selectedLink=()=>roster.find(l=>rowKey(l)===selected);
function loadDraft(){
 const l=selectedLink();if(!weekday(coachDate)||coachDate<today())coachDate=dates(0).find(d=>d>=today())||muscleDates()[0];
 const a=l&&assigned.find(x=>x.athlete_id===l.athlete_id&&x.program===l.program&&x.workout_date===coachDate);
 draft=a?.exercises?.map(x=>({...x}))||[];draftTitle=a?.title||'';
}
function makeRow(e,i){
 return '<div class="coach-ex-row"><label>Exercise<select data-coach-id="'+i+'">'+exerciseIds().map(id=>'<option value="'+esc(id)+'" '+(e.id===id?'selected':'')+'>'+esc(E[id][0])+'</option>').join('')+'</select></label><label>Sets<input data-coach-sets="'+i+'" type="number" min="1" max="5" value="'+e.sets+'"></label><label>Reps<input data-coach-reps="'+i+'" type="number" min="1" max="20" value="'+e.reps+'"></label><button data-coach-remove="'+i+'" aria-label="Remove exercise">×</button></div>';
}
function coachBody(){
 if(!registered)return '<div class="panel"><h3>Create coach profile</h3><p>For an adult coach authorized by their team. A profile alone gives no access to athletes.</p><label>Coach name<input id="coachDisplayName" maxlength="60" value="'+esc(account?.name||'')+'"></label><button class="primary full" data-coach-act="register">Create coach profile</button></div>';
 const l=selectedLink(),a=l&&assigned.find(x=>x.athlete_id===l.athlete_id&&x.program===l.program&&x.workout_date===coachDate);
 const report=l&&reports.find(x=>x.athlete_id===l.athlete_id&&x.program===l.program);
 const logs=Array.isArray(report?.logs)?report.logs:[],days=new Set(logs.map(x=>x.date)).size;
 const week=Array.from({length:5},(_,i)=>{const d=parse(coachDate);d.setDate(d.getDate()-(d.getDay()+6)%7+i);return dateStr(d)});
 return '<div class="panel"><div class="eyebrow">YOUR COACH CODE</div><h3>'+esc(registered.display_name)+'</h3><p>Give this code directly to an athlete you coach. They must choose to connect and share their logs.</p><input readonly id="coachCode" value="'+esc(owner)+'"><button class="full" data-coach-act="copy">Copy code</button></div><div class="panel"><h3>Athletes · '+roster.length+'</h3>'+(!roster.length?'<p>No athletes connected yet.</p>':'<label>Select athlete<select id="coachAthlete">'+roster.map(x=>'<option value="'+esc(rowKey(x))+'" '+(selected===rowKey(x)?'selected':'')+'>'+esc(x.athlete_name+' · '+modeLabels[x.program])+'</option>').join('')+'</select></label><button class="full" data-coach-act="removeAthlete">Disconnect athlete</button>')+'</div>'+(!l?'':'<div class="panel"><div class="eyebrow">WEEKLY TRAINING PLAN</div><h3>Assign workouts</h3><label>Workout date<input type="date" id="coachDate" min="'+today()+'" value="'+esc(coachDate)+'"></label><div class="coach-week">'+week.map((d,i)=>{const item=assigned.find(x=>x.athlete_id===l.athlete_id&&x.program===l.program&&x.workout_date===d);return '<button data-coach-date="'+d+'" '+(d<today()?'disabled':'')+' class="'+(coachDate===d?'active':'')+'">'+weekdays[i].slice(0,3)+'<small>'+d.slice(8)+'</small><small>'+ (item?(item.exercises.length?'Set':'Rest'):'—')+'</small></button>'}).join('')+'</div><label>Session name<input id="coachTitle" maxlength="80" value="'+esc(draftTitle||(draft.length?'Coach workout':'Coach rest day'))+'"></label><div id="coachDraft">'+draft.map(makeRow).join('')+'</div><button class="full" data-coach-act="addExercise" '+(draft.length>=8?'disabled':'')+'>+ Add exercise</button><button class="primary full" data-coach-act="assign">'+(draft.length?'Publish workout':'Assign rest day')+'</button>'+(a?'<button class="full" data-coach-act="cancelAssignment">Remove assignment</button>':'')+'<small>Use supervised, age-appropriate loads. Athletes choose safe loads; no forced max attempts. Empty workout = rest day.</small></div><div class="panel"><div class="eyebrow">SHARED TRAINING LOG</div><h3>'+esc(l.athlete_name)+'</h3><div class="row between"><span><b>'+logs.length+'</b> sets</span><span><b>'+days+'</b> days</span></div><small>Last 30 days, since athlete joined. Up to 500 most recent sets.</small>'+ (report?'<small> · Updated '+esc(new Date(report.updated_at).toLocaleString())+'</small>':'')+(logs.length?'<div class="coach-log">'+[...logs].reverse().map(x=>'<div class="training-plan-ex"><div><b>'+esc(x.exercise)+'</b><small>'+esc(x.date)+' · Set '+esc(x.set)+'</small></div><span>'+esc(x.weight)+' lb × '+esc(x.reps)+'</span></div>').join('')+'</div>':'<p>No shared sets yet.</p>')+'</div>');
}
function athleteBody(){
 const link=links.find(x=>x.athlete_id===owner&&x.program===mode);
 const rows=incoming.filter(x=>x.program===mode);
 return '<div class="panel"><div class="eyebrow">'+esc(modeLabels[mode])+'</div><h3>Your coach</h3>'+(link?'<p>Connected to '+esc(link.coach_label)+'. Your recent logged sets (exercise, date, reps and load) are shared while connected.</p><button class="full" data-coach-act="disconnect">Disconnect coach and stop sharing</button>':'<p>Enter a code received directly from your trusted coach. If you are under 18, get parent/guardian permission and follow your school or team rules before connecting.</p><label>Coach code<input id="joinCode" autocomplete="off" placeholder="Coach code"></label><label>Coach name (for your reference)<input id="joinLabel" maxlength="60"></label><label>Name to share with coach<input id="joinName" maxlength="60" value="'+esc(account?.name||'')+'"></label><label class="coach-consent"><input type="checkbox" id="joinConsent"> I agree to share my logged training sets with this coach and receive workout assignments. I have permission where required.</label><button class="primary full" data-coach-act="join">Connect to coach</button>')+'</div><div class="panel"><h3>Assigned workouts</h3>'+(!rows.length?'<p>No upcoming assignments.</p>':rows.map((a,i)=>'<div class="coach-assignment"><div class="eyebrow">'+esc(a.workout_date)+'</div><h3>'+esc(a.title)+'</h3>'+(!a.exercises.length?'<p>Rest day</p>':a.exercises.map(e=>'<div class="training-plan-ex"><b>'+esc(E[e.id]?.[0]||'Unavailable exercise')+'</b><span>'+esc(e.sets)+' × '+esc(e.reps)+'</span></div>').join(''))+'<button class="full" data-coach-apply="'+i+'">'+(S.plans[a.workout_date]?.coachRevision===a.revision?'Open assigned workout':'Apply assigned '+(a.exercises.length?'workout':'rest day'))+'</button></div>').join(''))+'<small>Assignments never erase completed work. You can decline unsafe exercises or keep a chosen rest day.</small></div>';
}
function draw(){
 if(!dialog?.open)return;
 dialog.innerHTML='<div class="row between"><div><div class="eyebrow">GRIDIRON TEAMS</div><h2>Coach center</h2></div><button data-coach-act="close" aria-label="Close">×</button></div><div class="row coach-switch"><button class="'+(view==='athlete'?'primary':'')+'" data-coach-act="athlete">Athlete</button><button class="'+(view==='coach'?'primary':'')+'" data-coach-act="coach">Coach</button><button data-coach-act="refresh">Refresh</button></div><p role="status" data-coach-status>'+esc(notice)+'</p>'+(view==='coach'?coachBody():athleteBody());
}
function readDraft(){
 if(!dialog?.open)return;
 draftTitle=dialog.querySelector('#coachTitle')?.value||draftTitle;
 draft=draft.map((e,i)=>({id:dialog.querySelector('[data-coach-id="'+i+'"]')?.value||e.id,sets:Number(dialog.querySelector('[data-coach-sets="'+i+'"]')?.value??e.sets),reps:Number(dialog.querySelector('[data-coach-reps="'+i+'"]')?.value??e.reps)}));
}
function applyAssignment(a){
 if(!S.profile||!own()||a.athlete_id!==owner||a.program!==mode||!weekday(a.workout_date)||a.workout_date<today())throw Error('Open the assigned program first.');
 if(!links.some(l=>l.athlete_id===owner&&l.program===mode&&l.coach_id===a.coach_id))throw Error('Coach connection unavailable.');
 if(!validateDraft(a.exercises)||a.exercises.some(e=>!safeForAthlete(e)))throw Error('This assignment includes an unavailable or unsuitable exercise for your equipment or age. Ask your coach to revise it.');
 const d=a.workout_date,old=S.plans[d],index=(parse(d).getDay()+6)%7;
 if(old?.coachRevision===a.revision){openMuscleDate(d);dialog.close();render();appScrollTo(0,0);return}
 if(old&&workoutStarted(old)||S.history.some(x=>x.date===d))throw Error('Training already recorded for this date. Existing work is protected.');
 if(readinessFor(d)?.sore==='pain')throw Error('Training paused because pain was reported.');
 if(S.restDays.includes(index)&&a.exercises.length)throw Error('This is your chosen rest day. Change it in Plan first if appropriate.');
 if(!confirm('Use this coach assignment for '+d+'? Your regular program remains saved.'))return;
 openMuscleDate(d);
 if(old)localStorage.setItem('gridiron-coach-plan-backup:'+owner+':'+mode+':'+d+':'+Date.now(),JSON.stringify(old));
 const ex=a.exercises.map(e=>{
  const built=make(e.id);built.sets=Array.from({length:e.sets},(_,j)=>{
   const r=rec(e.id,j,d);return {...r,target:e.reps,reps:e.reps,why:'Coach rep target · '+r.why,done:false};
  });return built;
 });
 S.plans[d]={name:'Coach · '+a.title,session:d+'-coach-'+Date.now(),ex,finished:false,program:mode,week:cycleWeek(d),sessionNumber:1,setCountConfirmed:true,gymInventoryVersion:1,coachRevision:a.revision,coachId:a.coach_id};
 focusChoice=null;save();dialog.close();render();appScrollTo(0,0);
}
async function handle(act,b){
 if(busy)return;
 if(act==='close'){dialog.close();return}
 if(act==='athlete'||act==='coach'){view=act;notice='';draw();return}
 if(act==='refresh'){notice='Refreshing…';draw();await refreshData({show:true});if(notice==='Refreshing…')status('Updated.');return}
 if(act==='copy'){try{await navigator.clipboard.writeText(owner);status('Coach code copied.')}catch(e){dialog.querySelector('#coachCode')?.select();status('Select and copy the code.')}return}
 if(act==='addExercise'){readDraft();if(draft.length<8){const id=exerciseIds().find(id=>!draft.some(e=>e.id===id));if(id)draft.push({id,sets:2,reps:8})}draw();return}
 if(b.dataset.coachRemove!==undefined){readDraft();draft.splice(Number(b.dataset.coachRemove),1);draw();return}
 if(b.dataset.coachDate){coachDate=b.dataset.coachDate;loadDraft();draw();return}
 if(b.dataset.coachApply!==undefined){try{const a=incoming.filter(x=>x.program===mode)[Number(b.dataset.coachApply)];if(!a)throw Error('Assignment not found.');applyAssignment(a)}catch(e){status(e.message)}return}
 busy=true;
 try{
  const {client,userId:id}=await authorized();
  if(act==='register'){
   const name=clean(dialog.querySelector('#coachDisplayName')?.value,60);if(!name)throw Error('Enter a coach name.');
   await result(client.from(T.coach).insert({coach_id:id,display_name:name}));
  }else if(act==='join'){
   const code=clean(dialog.querySelector('#joinCode')?.value,36).toLowerCase(),label=clean(dialog.querySelector('#joinLabel')?.value,60),name=clean(dialog.querySelector('#joinName')?.value,60);
   if(!uuid(code)||code===id||!label||!name||!dialog.querySelector('#joinConsent')?.checked)throw Error('Enter a valid coach code and both names, then confirm permission to share.');
   await result(client.from(T.link).insert({athlete_id:id,coach_id:code,program:mode,athlete_name:name,coach_label:label}));
  }else if(act==='disconnect'){
   if(!confirm('Disconnect and remove coach access to shared logs and assignments? Already applied workouts and local records stay saved.'))return;
   await result(client.from(T.link).delete().eq('athlete_id',id).eq('program',mode));shareFingerprint.clear();
  }else{
   const l=selectedLink();if(!l)throw Error('Choose an athlete.');
   if(act==='removeAthlete'){
    if(!confirm('Disconnect this athlete?'))return;
    await result(client.from(T.link).delete().eq('athlete_id',l.athlete_id).eq('coach_id',id).eq('program',l.program));
   }else if(act==='assign'){
    readDraft();const title=clean(dialog.querySelector('#coachTitle')?.value,80);
    if(!weekday(coachDate)||coachDate<today()||!title||!validateDraft(draft))throw Error('Choose a future weekday, session title and up to eight distinct exercises (1–5 sets, 1–20 reps each).');
    await result(client.from(T.assignment).upsert({athlete_id:l.athlete_id,coach_id:id,program:l.program,workout_date:coachDate,title,exercises:draft,revision:crypto.randomUUID(),updated_at:new Date().toISOString()},{onConflict:'athlete_id,coach_id,program,workout_date'}));
   }else if(act==='cancelAssignment'){
    if(!confirm('Remove this upcoming assignment? Previously applied workouts stay saved.'))return;
    await result(client.from(T.assignment).delete().eq('athlete_id',l.athlete_id).eq('coach_id',id).eq('program',l.program).eq('workout_date',coachDate));
   }
  }
  notice='Saved.';await refreshData({show:false});if(act==='assign'||act==='cancelAssignment')loadDraft();draw();
 }catch(e){status(String(e.message||'Could not save.'))}
 finally{busy=false}
}
function open(){
 if(!own()){alert('Sign in with an online account to use coaching.');return}
 if(!dialog){dialog=document.createElement('dialog');dialog.className='coach-dialog';document.body.append(dialog);
  dialog.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;handle(b.dataset.coachAct||'',b)});
  dialog.addEventListener('change',e=>{if(e.target.id==='coachAthlete'){selected=e.target.value;loadDraft();draw()}else if(e.target.id==='coachDate'){if(!weekday(e.target.value)||e.target.value<today()){status('Select today or a future weekday.');e.target.value=coachDate;return}coachDate=e.target.value;loadDraft();draw()}});
 }
 if(!weekday(coachDate)||coachDate<today())loadDraft();
 notice='Loading coach center…';dialog.showModal();draw();refreshData({show:true}).then(()=>{if(dialog.open&&notice==='Loading coach center…')status('Ready.')});
}
const entry=()=>'<section class="panel coach-entry"><div class="eyebrow">TEAM TRAINING</div><h3>Coach center</h3><p>'+(C.active()?'Manage athletes, view assignments and share training logs.':'Sign in online to connect with a coach.')+'</p><button class="primary full" data-open-coach>Open coach center →</button></section>';
const prevProfile=profile;profile=function(){const h=prevProfile();if(!account||editing||programOpen||baselinePage||formSelected||formLibraryOpen||recoveryOpen||checkinOpen)return h;return entry()+h};
const prevSchedule=schedule;schedule=function(){
 const h=prevSchedule();if(!account||!S.profile)return h;
 const rows=own()?incoming.filter(a=>a.program===mode&&dates(0).includes(a.workout_date)):[];
 return entry()+(rows.length?'<section class="panel"><div class="eyebrow">COACH ASSIGNMENTS THIS WEEK</div>'+rows.map(a=>'<div class="training-plan-ex"><div><b>'+esc(a.title)+'</b><small>'+esc(a.workout_date)+'</small></div><span>'+a.exercises.length+' exercises</span></div>').join('')+'<button data-open-coach class="full">Review assignments</button></section>':'')+h
};
const prevWorkout=workouts;workouts=function(){
 const h=prevWorkout();if(!account||!S.profile||day>4||checkinOpen||baselinePage||formSelected||!own())return h;
 const a=incoming.find(x=>x.program===mode&&x.workout_date===current());
 if(!a&&!S.plans[current()]?.coachRevision)return h;
 return '<section class="panel coach-entry"><div class="eyebrow">COACH ASSIGNMENT</div><b>'+esc(a?.title||S.plans[current()]?.name)+'</b><button data-open-coach class="full">'+(a&&S.plans[current()]?.coachRevision!==a.revision?'Review assigned workout':'Coach center')+'</button></section>'+h;
};
document.addEventListener('click',e=>{if(e.target.closest?.('[data-open-coach]')){e.preventDefault();e.stopImmediatePropagation();open()}},true);
const prevRender=render;render=function(){
 prevRender();if(account&&C.active()&&!S.profile&&programOpen&&!app.querySelector('[data-open-coach]')){
  const pane=app.querySelector('.workout-scroll-viewport')||app;const box=document.createElement('div');box.innerHTML=entry();pane.append(box);
 }
 if(own()&&Date.now()-lastRefresh>60000)refreshData().catch(()=>{});
};
window.addEventListener('focus',()=>{if(own())refreshData().catch(()=>{})});
setInterval(()=>{if(own()&&document.visibilityState==='visible')refreshData().catch(()=>{})},60000);
const css=document.createElement('style');css.textContent='.coach-dialog{width:min(94vw,620px);max-height:88dvh;overflow:auto;padding:14px;border:1px solid var(--ui-line,#a78ac8);background:var(--ui-surface,#1a1625);color:var(--ui-ink,#fff);border-radius:22px}.coach-dialog::backdrop{background:#0009}.coach-switch button{flex:1}.coach-dialog h2,.coach-dialog h3{margin:6px 0}.coach-dialog .coach-ex-row{display:grid;grid-template-columns:minmax(0,1fr) 62px 62px 34px;gap:5px;align-items:end}.coach-ex-row input,.coach-ex-row select{padding:7px 4px}.coach-ex-row button{padding:7px}.coach-week{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;margin:8px 0}.coach-week button{padding:5px 2px}.coach-week small{display:block;font-size:10px}.coach-consent{display:flex;gap:7px;align-items:start}.coach-consent input{flex:0 0 18px;width:18px;height:18px}.coach-log{max-height:380px;overflow:auto}.coach-assignment{padding:10px 0;border-bottom:1px solid var(--ui-line)}.coach-entry{margin:10px 0}.coach-entry h3{margin:4px 0}@media(max-width:360px){.coach-dialog .coach-ex-row{grid-template-columns:minmax(0,1fr) 48px 48px 30px}}';document.head.append(css);
if(own())refreshData().catch(()=>{});
render();
})();
