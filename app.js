const $=id=>document.getElementById(id);
const icon=id=>'<svg class="ico"><use href="#'+id+'"/></svg>';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const topics=['Loneliness','Stress','Relationships','Anxiety','Other'];
const examples=[
{id:'demo1',name:'QuietRiver',topic:'Loneliness',title:'Feeling alone in a crowded room',body:'I’m around people all day, but lately I still feel like no one really knows me.',time:'Example post'},
{id:'demo2',name:'AmberSky',topic:'Stress',title:'Too much on my mind',body:'Work and life are piling up. I’d love a calm conversation with someone who understands.',time:'Example post'},
{id:'demo3',name:'MossyMoon',topic:'Relationships',title:'After a difficult goodbye',body:'I’m trying to find my footing after a friendship ended.',time:'Example post'},
{id:'demo4',name:'SoftCloud',topic:'Anxiety',title:'One day at a time',body:'I’ve been overthinking every little thing. Is anyone up for listening?',time:'Example post'}];
const live=location.protocol==='http:'||location.protocol==='https:';
const standalone=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
document.documentElement.classList.toggle('standalone',standalone);
let token=sessionStorage.getItem('litsen-token')||'', name=sessionStorage.getItem('litsen-name')||'';
let local;try{local=JSON.parse(localStorage.getItem('litsen-local'))}catch{}
local=local||{posts:[],pins:[]};
let state={posts:[],requests:[],peers:{},messages:{}}, view='home', filter='All', pins=[];
try{pins=JSON.parse(localStorage.getItem('litsen-pins'))||[]}catch{}
let activePeer='', pc=null, stream=null, callPeer='', callStatus='', pendingOffer=null, candidates=[], polling=false;
function toast(s){let t=document.createElement('div');t.className='toast';t.textContent=s;document.body.append(t);setTimeout(()=>t.remove(),3200)}
function modal(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;$('overlay').hidden=false;$('close').focus()}
function close(){
 if(pendingOffer){let peer=pendingOffer.peer;pendingOffer=null;candidates=[];signal(peer,{type:'end'}).catch(()=>{})}
 $('overlay').hidden=true
}
$('close').onclick=close;$('overlay').onclick=e=>{if(e.target===$('overlay'))close()};document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
async function api(path,data={}){
 if(!live)throw Error('Start the Litsen server to connect with other people.');
 let r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,token})});
 let j=await r.json();if(!r.ok)throw Error(j.error||'Unable to connect');return j;
}
function safe(fn){return async(...a)=>{try{await fn(...a)}catch(e){toast(e.message)}}}
function profile(after){
 if(name){
 modal('Anonymous profile','<p>You’re participating as <b>'+esc(name)+'</b>.</p><button class="primary" id="leaveProfile">Leave this session</button>');
 $('leaveProfile').onclick=()=>{if(callPeer)endCall(true).catch(()=>{});sessionStorage.removeItem('litsen-token');sessionStorage.removeItem('litsen-name');location.reload()};
 return
 }
 modal(name?'Anonymous profile':'Join the community','<p>Choose an anonymous community name. Avoid your real name and identifying details.</p><form id="joinForm"><label class="field">Anonymous name<input id="alias" required minlength="3" maxlength="24" placeholder="e.g. GentleFern" value="'+esc(name)+'"></label><button class="primary">'+(name?'Done':'Join Litsen')+'</button></form>');
 $('joinForm').onsubmit=safe(async e=>{e.preventDefault();let n=$('alias').value.trim();if(n.length<3)return;
 if(!name&&live){let r=await api('join',{name:n});token=r.token;name=r.name;sessionStorage.setItem('litsen-token',token);sessionStorage.setItem('litsen-name',name);await poll()}
 else if(!name){name=n;sessionStorage.setItem('litsen-name',name)}
 close();render();if(after)after()});
}
function need(fn){if(!name)profile(fn);else fn()}
$('profile').onclick=()=>profile();
$('joinTop').onclick=()=>profile();
$('privacy').onclick=()=>modal('Privacy guide','<p>Use a nickname and avoid sharing identifying details. Buddy requests must be accepted before chat or calls begin. You can end a call at any time.</p><p style="margin-top:12px">This is a prototype. Messages and profiles are held in server memory when connected. Calls require browser microphone permission and a working network connection. Peer support does not replace professional care.</p>');
function posts(){return live&&name?state.posts.length?state.posts:examples:[...local.posts,...examples]}
function avatar(n,i=0){let colors=['#efd4c5','#ded6ec','#dce6d6','#f0dfbb'];return '<div class="avatar" style="background:'+colors[i%4]+'">'+esc(n.slice(0,1).toUpperCase())+'</div>'}
function card(p,i){
 let pinned=pins.includes(p.id), own=p.name===name, example=p.id.startsWith('demo');
 return '<article class="card"><div class="cardtop">'+avatar(p.name,i)+'<div><div class="name">'+esc(p.name)+'</div><div class="small">'+esc(p.time)+'</div></div><span class="topic">'+esc(p.topic)+'</span></div><h3>'+esc(p.title)+'</h3><p>'+esc(p.body)+'</p><div class="cardfoot"><span class="small">Anonymous post</span><button class="pin" data-pin="'+esc(p.id)+'">'+icon('pin')+(pinned?'Unpin':'Pin')+'</button>'+(!own?'<button class="pin" data-connect="'+esc(p.id)+'">'+icon('chat')+'Connect</button>':'')+'</div></article>';
}
function bind(){
 document.querySelectorAll('[data-pin]').forEach(b=>b.onclick=()=>need(()=>{let id=b.dataset.pin;pins=pins.includes(id)?pins.filter(x=>x!==id):[...pins,id];localStorage.setItem('litsen-pins',JSON.stringify(pins));render();toast(pins.includes(id)?'Post pinned':'Post unpinned')}));
 document.querySelectorAll('[data-connect]').forEach(b=>b.onclick=()=>need(safe(async()=>{
 let id=b.dataset.connect,p=posts().find(x=>x.id===id);
 if(id.startsWith('demo')){modal('Example post','<p>This is a sample to introduce the board. Once another member joins and shares a post, you can send them a buddy request.</p>');return}
 modal('Connect with '+p.name,'<p>Send a buddy request. If they accept, you can chat or start a voice call.</p><button class="primary" id="sendReq">Send buddy request</button>');
 $('sendReq').onclick=safe(async()=>{await api('request',{post:id});close();await poll();toast('Buddy request sent')});
 })));
 document.querySelectorAll('[data-peer]').forEach(b=>b.onclick=()=>openChat(b.dataset.peer));
 document.querySelectorAll('[data-response]').forEach(b=>b.onclick=safe(async()=>{await api('respond',{id:b.dataset.id,accept:b.dataset.response==='yes'});await poll();toast('Request updated')}));
}
function render(){
 $('joinTop').hidden=!!name;
 $('myName').textContent=name||'Guest profile';$('myAvatar').textContent=(name||'G')[0].toUpperCase();$('profile').querySelector('.small').textContent=name?'Anonymous profile':'Join anonymously';
 let all=posts();$('postCount').textContent=all.length+' posts';
 $('filters').innerHTML=['All',...topics].map(t=>'<button class="filter '+(filter===t?'selected':'')+'" data-filter="'+t+'">'+t+'</button>').join('');
 $('filters').querySelectorAll('button').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render()});
 let shown=all.filter(p=>filter==='All'||p.topic===filter);$('cards').innerHTML=shown.length?shown.map(card).join(''):'<div class="empty">No posts in this topic yet.</div>';
 document.querySelectorAll('.nav,.footnav').forEach(b=>b.classList.toggle('active',b.dataset.view===(view==='reader'?'reading':view)));
 $('homeView').hidden=view!=='home';$('otherView').hidden=view==='home';
 if(view!=='home')renderOther();bind();
}
function navigate(v){view=v;$('crumb').textContent={home:'Community home',requests:'Buddy requests',chats:'Conversations',saved:'Pinned posts',reading:'Reading room'}[v];render();window.scrollTo(0,0)}
document.querySelectorAll('.nav,.footnav').forEach(b=>b.onclick=()=>{history.replaceState(null,'','/'+location.search);navigate(b.dataset.view)});
function renderOther(){
 if(view==='install'){renderInstall();return}
 if(view==='reader'){renderReader();return}
 if(view==='reading'){renderReading();return}
 let title={requests:'Buddy requests',chats:'Conversations',saved:'Pinned posts'}[view], content='';
 if(view==='saved'){let a=posts().filter(p=>pins.includes(p.id));content=a.map(card).join('')}
 else if(view==='requests'){
 content=state.requests.map(r=>'<article class="card"><div class="cardtop">'+avatar(state.peers[r.peer]||'Buddy')+'<div class="name">'+esc(state.peers[r.peer]||'Buddy')+'</div></div><h3>'+(r.from?'Sent request':'Incoming request')+'</h3><p>'+esc(r.status)+'</p><div class="cardfoot">'+(r.status==='pending'&&!r.from?'<button class="pin" data-response="yes" data-id="'+r.id+'">Accept</button><button class="pin" data-response="no" data-id="'+r.id+'">Decline</button>':r.status==='accepted'?'<button class="pin" data-peer="'+r.peer+'">Open chat</button>':'')+'</div></article>').join('');
 }else{content=state.requests.filter(r=>r.status==='accepted').map(r=>'<article class="card"><div class="cardtop">'+avatar(state.peers[r.peer]||'Buddy')+'<div class="name">'+esc(state.peers[r.peer]||'Buddy')+'</div></div><h3>Buddy conversation</h3><div class="cardfoot"><button class="pin" data-peer="'+r.peer+'">'+icon('chat')+' Open chat</button></div></article>').join('')}
 $('otherView').innerHTML='<div class="sectionHead"><div><h2>'+title+'</h2><div class="sub">Your Litsen community space.</div></div></div>'+(content?'<div class="grid">'+content+'</div>':'<div class="empty">Nothing here yet. Connect with a buddy from the community board.</div>');
}
$('share').onclick=()=>need(()=>{modal('Share something','<p>Share only what you feel comfortable making visible to the community.</p><form id="postForm"><label class="field">Topic<select id="topic">'+topics.map(t=>'<option>'+t+'</option>').join('')+'</select></label><label class="field">Title<input id="title" required maxlength="80" placeholder="What’s on your mind?"></label><label class="field">Your story<textarea id="body" required maxlength="800" placeholder="Write a little about how you feel…"></textarea></label><button class="primary">Post anonymously</button></form>');
 $('postForm').onsubmit=safe(async e=>{e.preventDefault();let p={title:$('title').value.trim(),body:$('body').value.trim(),topic:$('topic').value};if(!p.title||!p.body)return;
 if(live){await api('post',p);await poll()}else{local.posts.unshift({...p,id:'local'+Date.now(),name,time:'Just now'});localStorage.setItem('litsen-local',JSON.stringify(local))}
 filter='All';close();navigate('home');toast('Your post is on the board')})});
$('find').onclick=()=>{filter='All';navigate('home');$('board').scrollIntoView({behavior:'smooth'});toast('Choose a post and select Connect')};
function messageKey(peer){return [state.self,peer].sort().join('|')}
function showMessages(){if(!$('msgs')||!activePeer)return;let list=state.messages[messageKey(activePeer)]||[];$('msgs').innerHTML=list.map(m=>'<div class="message"><b>'+esc(m.name)+'</b><br>'+esc(m.body)+'</div>').join('')||'<p>Start the conversation when you’re ready.</p>';$('msgs').scrollTop=$('msgs').scrollHeight}
function openChat(peer){
 activePeer=peer;modal('Chat with '+(state.peers[peer]||'buddy'),'<div class="messages" id="msgs"></div><form id="msgForm"><input class="chatinput" id="msg" maxlength="1000" required placeholder="Write a message…"><button class="primary">Send message</button></form><button class="pin" id="callBtn" style="margin-top:14px">Start voice call</button>');
 showMessages();$('msgForm').onsubmit=safe(async e=>{e.preventDefault();let body=$('msg').value.trim();if(!body)return;await api('message',{peer,body});$('msg').value='';await poll();showMessages()});
 $('callBtn').onclick=safe(()=>startCall(peer));
}
async function poll(){
 if(!live||!token||polling)return;polling=true;
 try{let old=JSON.stringify([state.posts,state.requests,state.peers]);let next=await api('state');state=next;
 if(old!==JSON.stringify([state.posts,state.requests,state.peers]))render();showMessages();
 for(let item of next.signals||[])await receiveSignal(item);
 }catch(e){console.warn(e.message)}finally{polling=false}
}
async function signal(peer,signal){await api('signal',{peer,signal})}
function callPanel(){
 let box=$('callPanel');if(!box){box=document.createElement('div');box.id='callPanel';box.className='toast';box.style.cssText='left:50%;right:auto;transform:translateX(-50%);bottom:20px;min-width:260px;text-align:center';document.body.append(box)}
 box.innerHTML='<div>'+esc(callStatus)+'</div><button class="pin" id="hangup" style="margin:10px auto 0">End call</button>';$('hangup').onclick=safe(()=>endCall(true));
}
function cleanup(){if(pc){pc.onconnectionstatechange=null;pc.close();pc=null}if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}callPeer='';callStatus='';pendingOffer=null;candidates=[];$('callPanel')?.remove();$('remoteAudio')?.remove()}
async function endCall(notify){let peer=callPeer;cleanup();if(notify&&peer)await signal(peer,{type:'end'});toast('Call ended')}
async function setup(peer){
 if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error('Voice calls need a supported browser on HTTPS or localhost.');
 stopAmbient();
 stream=await navigator.mediaDevices.getUserMedia({audio:true});
 callPeer=peer;pc=new RTCPeerConnection({iceServers:state.iceServers||[{urls:'stun:stun.l.google.com:19302'}]});
 stream.getTracks().forEach(t=>pc.addTrack(t,stream));
 pc.onicecandidate=e=>{if(e.candidate)signal(peer,{type:'ice',candidate:e.candidate.toJSON()}).catch(()=>{})};
 pc.ontrack=e=>{let audio=$('remoteAudio')||document.createElement('audio');audio.id='remoteAudio';audio.autoplay=true;audio.srcObject=e.streams[0];document.body.append(audio);audio.play().catch(()=>toast('Tap the audio control to hear the call'));audio.controls=true};
 pc.onconnectionstatechange=()=>{if(!pc)return;if(pc.connectionState==='connected'){callStatus='Voice call connected';callPanel()}if(pc.connectionState==='failed'||pc.connectionState==='disconnected'){cleanup();toast('Call connection lost')}};
}
async function startCall(peer){
 if(callPeer)throw Error('End the current call first.');
 try{await setup(peer);callStatus='Calling '+(state.peers[peer]||'buddy')+'…';callPanel();let offer=await pc.createOffer();await pc.setLocalDescription(offer);await signal(peer,{type:'offer',description:pc.localDescription.toJSON()})}catch(e){cleanup();throw e}
}
async function receiveSignal(item){
 let s=item.signal,peer=item.peer;
 if(s.type==='offer'){
 if(callPeer||pendingOffer){await signal(peer,{type:'end'});return}
 pendingOffer={peer,description:s.description};modal('Incoming voice call','<p>'+esc(item.name)+' would like to talk. Your microphone stays off until you accept.</p><button class="primary" id="acceptCall">Accept call</button> <button class="pin" id="declineCall">Decline</button>');
 $('declineCall').onclick=safe(async()=>{pendingOffer=null;candidates=[];close();await signal(peer,{type:'end'})});
 $('acceptCall').onclick=safe(async()=>{let offer=pendingOffer;pendingOffer=null;close();try{await setup(peer);await pc.setRemoteDescription(offer.description);for(let c of candidates)await pc.addIceCandidate(c);candidates=[];let answer=await pc.createAnswer();await pc.setLocalDescription(answer);await signal(peer,{type:'answer',description:pc.localDescription.toJSON()});callStatus='Connecting…';callPanel()}catch(e){cleanup();await signal(peer,{type:'end'});throw e}});
 }else if(s.type==='answer'&&pc&&callPeer===peer){await pc.setRemoteDescription(s.description);for(let c of candidates)await pc.addIceCandidate(c);candidates=[]}
 else if(s.type==='ice'){if(pc&&callPeer===peer&&pc.remoteDescription)await pc.addIceCandidate(s.candidate);else if(callPeer===peer||pendingOffer?.peer===peer)candidates.push(s.candidate)}
 else if(s.type==='end'&&(callPeer===peer||pendingOffer?.peer===peer)){cleanup();close();toast('Call ended')}
}
let installPrompt=null;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event; if(view==='install' && navigator.userActivation?.isActive) $('installApp').click()});
window.addEventListener('appinstalled',()=>{installPrompt=null;location.replace('/')});
$('installApp').onclick=safe(async()=>{
 if(!live){modal('Install Litsen','<p>Open the hosted Litsen address in Safari on iPhone or Chrome on Android to install it. This local file cannot be installed.</p>');return}
 if(installPrompt){let prompt=installPrompt;installPrompt=null;await prompt.prompt();await prompt.userChoice;return}
 modal('Install Litsen','<p><b>iPhone or iPad</b></p><p>Open Litsen in Safari, tap Share, then Add to Home Screen.</p><p style="margin-top:14px"><b>Android</b></p><p>Open Litsen in Chrome, open the browser menu, then tap Install app or Add to Home screen.</p>')
});
if(live&&'serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});
let ambientCtx=null, riverGain=null, birdGain=null, riverSource=null, birdTimer=null;
let riverOn=false,birdsOn=false,volume=0.35,motionOn=true;
const readingItems=[
 {title:'Overcome loneliness through alchemy of love',source:'Speaking Tree',type:'Article',topic:'Loneliness',url:'https://timesofindia.indiatimes.com/toi-blogs/from-toi-print/overcome-loneliness-through-alchemy-of-love/articleshow/133416493.cms',note:'Sant Rajinder Singh reflects on loneliness and connection.'},
 {title:'Solitude Facilitates Self-realisation',source:'Speaking Tree',type:'Article',topic:'Loneliness',url:'https://timesofindia.indiatimes.com/edit-page/the-speaking-tree-solitude-facilitates-self-realisation/articleshow/992972.cms',note:'Janki Chopra explores time alone and reflection.'},
 {title:'De-stress: Meditation offers life’s panorama',source:'Speaking Tree',type:'Article',topic:'Stress',url:'https://timesofindia.indiatimes.com/toi-blogs/from-toi-print/de-stress-meditation-offers-lifes-panorama/articleshow/136512107.cms',note:'A spiritual perspective on everyday pressures from Sant Rajinder Singh.'},
 {title:'Ways to Overcome Stress & Strain',source:'Speaking Tree',type:'Article',topic:'Anxiety',url:'https://timesofindia.indiatimes.com/edit-page/speaking-treebrways-to-overcome-stress-strain/articleshow/34492054.cms',note:'A reflection on mental strain and meditation.'},
 {title:'A Fervent Plea for Compassion & Love',source:'Speaking Tree',type:'Article',topic:'Relationships',url:'https://timesofindia.indiatimes.com/edit-page/speaking-treebra-fervent-plea-for-compassion-love/articleshow/204029.cms',note:'A reflection on compassion in how we relate to others.'},
 {title:'Wings of Meditation: Freedom and Love',source:'Osho World',type:'Article',topic:'Relationships',url:'https://oshoworld.com/wings-of-meditation-freedom-and-love',note:'An Osho discourse excerpt on love, freedom and solitude.'},
 {title:'The Secret 06',source:'Osho World',type:'Article',topic:'Loneliness',url:'https://oshoworld.com/the-secret-06',note:'A discourse excerpt exploring the experience of being alone.'},
 {title:'Courage: The Joy of Living Dangerously',source:'Osho World',type:'Book listing',topic:'Anxiety',url:'https://oshoworld.com/courage-the-joy-of-living-dangerously',note:'A book listing on fear and courage. Check the publisher for available formats.'},
 {title:'Meditation: The First and Last Freedom',source:'Osho World',type:'Book listing',topic:'Stress',url:'https://oshoworld.com/meditation-the-first-and-last-freedom',note:'A guide to meditation practices. Check the publisher for available formats.'},
 {title:'The Fish in the Sea Is Not Thirsty',source:'Osho World',type:'Book PDF',topic:'Relationships',url:'https://oshoworld.com/uploads/pdf/034_The_Fish_in_the_Sea_is_Not_Thirsty.pdf',note:'A publisher-hosted discourse collection on love and relationships.'},
 {title:'The Discipline of Transcendence, Vol. 1',source:'Osho World',type:'Book PDF',topic:'Loneliness',url:'https://oshoworld.com/uploads/pdf/025_The_Discipline_of_Transcendence_Vol_1.pdf',note:'A publisher-hosted collection of spiritual discourses.'},
 {title:'Be Realistic',source:'Osho World',type:'Book PDF',topic:'Anxiety',url:'https://oshoworld.com/uploads/pdf/184_Be_Realistic.pdf',note:'A publisher-hosted book exploring uncertainty and inner life.'}
];
let readingTopic='All',readingType='All',readingSource='All';
function renderReading(){
 const options=(values,current,attr)=>values.map(v=>'<button class="filter '+(v===current?'selected':'')+'" '+attr+'="'+esc(v)+'">'+esc(v)+'</button>').join('');
 const list=readingItems.filter(r=>(readingTopic==='All'||r.topic===readingTopic)&&(readingType==='All'||(readingType==='Books'?r.type!=='Article':r.type==='Article'))&&(readingSource==='All'||r.source===readingSource));
 $('otherView').innerHTML='<div class="sectionHead"><div><h2>Reading room</h2><div class="sub">Thoughtful reading on the topics we share.</div></div><span class="count">'+list.length+' resources</span></div>'+
 '<div class="filters" aria-label="Topics">'+options(['All',...topics.slice(0,4)],readingTopic,'data-rt')+'</div>'+
 '<div class="filters" aria-label="Format">'+options(['All','Articles','Books'],readingType,'data-rf')+options(['All sources','Speaking Tree','Osho World'],readingSource==='All'?'All sources':readingSource,'data-rs')+'</div>'+
 (list.length?'<div class="grid">'+list.map(r=>'<article class="card"><div class="cardtop"><div class="name">'+esc(r.source)+'</div><span class="topic">'+esc(r.type)+'</span></div><h3>'+esc(r.title)+'</h3><p>'+esc(r.note)+'</p><div class="cardfoot"><span class="small">'+esc(r.topic)+'</span><button class="pin" data-read="'+readingItems.indexOf(r)+'">Open reader</button></div></article>').join('')+'</div>':'<div class="empty">No resources match these filters.</div>')+
 '<div class="notice">Reading notes and available PDFs open inside Litsen. Full articles are available from the publisher. These spiritual perspectives do not replace professional care.</div>';
 [['data-rt',v=>readingTopic=v],['data-rf',v=>readingType=v],['data-rs',v=>readingSource=v==='All sources'?'All':v]].forEach(([attr,set])=>{
  $('otherView').querySelectorAll('['+attr+']').forEach(b=>b.onclick=()=>{set(b.getAttribute(attr));renderReading()});
 });
 $('otherView').querySelectorAll('[data-read]').forEach(b=>b.onclick=()=>openReader(Number(b.dataset.read)));
}
let readerIndex=0;
function openReader(i,changeUrl=true){
 if(!Number.isInteger(i)||!readingItems[i])return;
 readerIndex=i;view='reader';$('crumb').textContent='Reading room';
 if(changeUrl)history.pushState(null,'','#read/'+i);
 render();window.scrollTo(0,0);
}
function renderReader(){
 let r=readingItems[readerIndex];if(!r)return;
 let reflections={
  Loneliness:'Consider what kind of connection would feel meaningful today. You might write down one thing you wish someone would understand about your experience.',
  Stress:'Notice which demands feel most pressing. Is there one small task you could pause, share or make easier today?',
  Relationships:'Think about a conversation in which you felt heard. What helped you feel comfortable, and what could you ask for in your next conversation?',
  Anxiety:'If it feels comfortable, name a few things you can see around you. Consider whether there is someone you trust whom you could talk to.'
 };
 $('otherView').innerHTML='<div class="sectionHead"><div><h2>'+esc(r.title)+'</h2><div class="sub">'+esc(r.source)+' · '+esc(r.type)+'</div></div></div>'+
 '<div class="readerActions"><button class="pin" id="backReading">← Reading room</button><button class="pin" id="copyReading">Copy app link</button><a class="pin" href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Open publisher ↗</a></div>'+
 (r.type==='Book PDF'?'<p class="small" style="margin-bottom:10px">Publisher-hosted PDF. If it does not load, use Open publisher.</p><iframe class="readerFrame" title="'+esc(r.title)+'" src="'+esc(r.url)+'" referrerpolicy="strict-origin-when-cross-origin"></iframe>':
 '<article class="card" style="min-height:0"><div class="eyebrow">LITSEN READING NOTE</div><h3>About this reading</h3><p>'+esc(r.note)+'</p><h3>A reflection for you</h3><p>'+esc(reflections[r.topic])+'</p><p class="small">This reflection was written for Litsen. Use Open publisher to read the full original or view available book formats.</p></article>');
 $('backReading').onclick=()=>{history.replaceState(null,'',location.pathname+location.search);navigate('reading')};
 $('copyReading').onclick=safe(async()=>{await navigator.clipboard.writeText(location.href);toast('Litsen reader link copied')});
}
function readRoute(){
 if(standalone&&(location.pathname==='/install'||location.hash==='#install')){location.replace('/');return}
 if(location.pathname==='/install'||location.hash==='#install'){openInstall(false);return}
 let match=location.hash.match(/^#read\/(\d+)$/);
 if(match&&readingItems[Number(match[1])])openReader(Number(match[1]),false);
 else if(view==='reader')navigate('reading');
 else if(view==='install')navigate('home');
}
function openInstall(changeUrl=true){
 view='install';$('crumb').textContent='Install Litsen';
 if(changeUrl)history.pushState(null,'','/install');
 render();window.scrollTo(0,0);
}
function renderInstall(){
 $('otherView').innerHTML='<section class="card installCard">'+
 '<img src="/icon-192.png" alt="Litsen icon" width="48" height="48" style="border-radius:12px">'+
 '<h2>Install Litsen</h2><p>Add Litsen to your home screen for quick access to the community.</p>'+
 '<button class="primary" id="installNow">Install app</button>'+
 '<div class="notice">On iPhone, open in Safari, tap Share, then Add to Home Screen. On Android, use Chrome’s Install app option.</div>'+
 '<button class="pin" id="shareInstall">Share install link</button><button class="pin" id="installBack">Visit community</button></section>';
 $('installNow').onclick=()=> $('installApp').click();
 $('shareInstall').onclick=safe(async()=>{let url=location.origin+'/install'; if(navigator.share){await navigator.share({title:'Install Litsen',url})}else{await navigator.clipboard.writeText(url);toast('Install link copied')}});
 $('installBack').onclick=()=>{history.replaceState(null,'','/');navigate('home')};
}
window.addEventListener('popstate',readRoute);
window.addEventListener('hashchange',readRoute);
try{motionOn=localStorage.getItem('litsen-motion')!=='off'}catch{}
function applyMotion(){document.body.classList.toggle('motion-off',!motionOn)}
applyMotion();
function makeAmbient(){
 if(ambientCtx)return;
 const Audio=window.AudioContext||window.webkitAudioContext;
 if(!Audio)throw Error('Nature sounds are not supported in this browser.');
 ambientCtx=new Audio();
 let ctx=ambientCtx,buffer=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate),data=buffer.getChannelData(0);
 let last=0;
 for(let i=0;i<data.length;i++){let white=Math.random()*2-1;last=(last+0.025*white)/1.025;data[i]=last*3+white*.08}
 riverSource=ctx.createBufferSource();riverSource.buffer=buffer;riverSource.loop=true;
 let high=ctx.createBiquadFilter();high.type='highpass';high.frequency.value=160;
 let low=ctx.createBiquadFilter();low.type='lowpass';low.frequency.value=1700;
 riverGain=ctx.createGain();riverGain.gain.value=0;
 birdGain=ctx.createGain();birdGain.gain.value=0;
 riverSource.connect(high).connect(low).connect(riverGain).connect(ctx.destination);
 birdGain.connect(ctx.destination);riverSource.start();
}
function updateAmbient(){
 if(!ambientCtx)return;
 let t=ambientCtx.currentTime;
 riverGain.gain.setTargetAtTime(riverOn?volume*.65:0,t,.25);
 birdGain.gain.setTargetAtTime(birdsOn?volume*.23:0,t,.25);
 $('natureBtn').classList.toggle('selected',riverOn||birdsOn);
}
function chirp(){
 if(!ambientCtx||!birdsOn)return;
 let ctx=ambientCtx,start=ctx.currentTime+.05,notes=2+Math.floor(Math.random()*3),base=1800+Math.random()*850;
 for(let i=0;i<notes;i++){
  let at=start+i*.16,dur=.10+Math.random()*.06,osc=ctx.createOscillator(),env=ctx.createGain();
  osc.type='sine';osc.frequency.setValueAtTime(base+i*95,at);
  osc.frequency.exponentialRampToValueAtTime(base*1.45+i*70,at+dur*.55);
  osc.frequency.exponentialRampToValueAtTime(base*.92,at+dur);
  env.gain.setValueAtTime(0,at);env.gain.linearRampToValueAtTime(.55,at+.025);env.gain.exponentialRampToValueAtTime(.001,at+dur);
  osc.connect(env).connect(birdGain);osc.start(at);osc.stop(at+dur+.01);
  osc.onended=()=>{osc.disconnect();env.disconnect()};
 }
}
function scheduleBirds(){
 clearTimeout(birdTimer);if(!birdsOn)return;
 chirp();birdTimer=setTimeout(scheduleBirds,3500+Math.random()*6500);
}
function stopAmbient(){
 clearTimeout(birdTimer);riverOn=false;birdsOn=false;
 if(ambientCtx){ambientCtx.close().catch(()=>{});ambientCtx=null;riverSource=null}
 $('natureBtn')?.classList.remove('selected');
}
async function changeSound(){
 if(riverOn||birdsOn){makeAmbient();await ambientCtx.resume();updateAmbient();scheduleBirds()}
 else stopAmbient();
}
$('natureBtn').onclick=()=>{
 modal('Nature sounds','<p>Make this space your own. Sounds begin only when you choose them.</p>'+
 '<label class="soundrow"><span><b>River</b><br><span class="small">Gentle flowing water</span></span><input type="checkbox" id="riverToggle" '+(riverOn?'checked':'')+'></label>'+
 '<label class="soundrow"><span><b>Birds</b><br><span class="small">Soft morning chirps</span></span><input type="checkbox" id="birdToggle" '+(birdsOn?'checked':'')+'></label>'+
 '<label class="soundrow"><span>Volume</span><input type="range" id="soundVolume" min="0" max="100" value="'+Math.round(volume*100)+'"></label>'+
 '<label class="soundrow"><span><b>Moving leaves</b><br><span class="small">Sunrise and bird animation</span></span><input type="checkbox" id="motionToggle" '+(motionOn?'checked':'')+'></label>');
 $('riverToggle').onchange=safe(async e=>{riverOn=e.target.checked;await changeSound()});
 $('birdToggle').onchange=safe(async e=>{birdsOn=e.target.checked;await changeSound()});
 $('soundVolume').oninput=e=>{volume=Number(e.target.value)/100;updateAmbient()};
 $('motionToggle').onchange=e=>{motionOn=e.target.checked;localStorage.setItem('litsen-motion',motionOn?'on':'off');applyMotion()};
};
render();readRoute();poll();setInterval(poll,1500);


