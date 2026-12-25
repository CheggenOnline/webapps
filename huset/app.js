import {icon as i, roomIcon} from './icons.js';
import * as homey from './homey.js';
import {lamp,shortcut,check,symbolNames,deviceIcons,scenes} from './homey.js';
import {installed,memorable,recall,remember,forget,getDemo,storeDemo,demo,runDemo} from './phone.js';

const $=s=>document.querySelector(s);
const esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const dialog=$('#sheet');
const fmt=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:1});
const temp=x=>fmt.format(x)+' °C';
const pct=x=>Math.round(x*100)+' %';
const isOwner=()=>!profile||profile.owner;
const byId=id=>board.tiles.find(t=>t.id===id);
const rooms=()=>[...new Set(board.tiles.filter(t=>!shortcut(t)).map(t=>t.room))];
const opt=(label,value,selected)=>'<option value="'+esc(value)+'" '+(selected?'selected':'')+'>'+esc(label)+'</option>';
const button=(action,label,symbol='',style='text',extra='')=>'<button type="button" class="'+style+'" data-do="'+action+'" '+extra+'>'+(symbol?i(symbol,18):'')+esc(label)+'</button>';
const round=(action,label,symbol,style='circle',extra='')=>'<button type="button" class="'+style+'" data-do="'+action+'" aria-label="'+esc(label)+'" title="'+esc(label)+'" '+extra+'>'+i(symbol,21)+'</button>';
const input=(name,label,value='',max=60,attrs='')=>'<label class="field">'+label+'<input type="text" name="'+name+'" maxlength="'+max+'" value="'+esc(value)+'" '+attrs+'></label>';
const submit=label=>'<button type="submit" class="primary">'+esc(label)+'</button>';
const toggle=(name,label,selected)=>'<label class="checkrow"><input type="checkbox" name="'+name+'" '+(selected?'checked':'')+'><span>'+esc(label)+'</span></label>';
const note=(text,symbol='info')=>'<p class="note">'+i(symbol,19)+'<span>'+esc(text)+'</span></p>';
const wait=ms=>new Promise(r=>setTimeout(r,ms));

let profile=null,board=getDemo(),saved=false,room='',issue='',busy=false,reading=false,seq=0,toastTimer;
let pending=null,chosen=null,screen='',target='',formRev=0,confirmAction=null,order=null,picker=null;
function toast(text){
  const el=$('#toast');
  if(dialog.open)dialog.append(el);else document.body.append(el);
  clearTimeout(toastTimer);el.textContent=text;el.classList.add('show');
  toastTimer=setTimeout(()=>el.classList.remove('show'),3200);
}
function error(message){
  const where=$('#formError');
  if(dialog.open&&where){where.textContent=message;where.hidden=false;where.scrollIntoView({block:'nearest'})}
  else toast(message);
}
function close(){
  if($('#toast')?.parentElement===dialog)document.body.append($('#toast'));
  dialog.close();dialog.innerHTML='';screen='';target='';pending=null;order=null;picker=null;chosen=null;confirmAction=null;
  document.documentElement.classList.remove('modal');
}
function sheet(key,title,body,back='',id=''){
  if($('#toast')?.parentElement===dialog)document.body.append($('#toast'));
  $('#toast').classList.remove('show');
  screen=key;target=id;formRev=board.rev;
  dialog.innerHTML='<div class="sheetTop">'+(back?round(back,'Tilbake','back','bare'):'')+'<h2 id="sheetTitle">'+esc(title)+'</h2>'+round('close','Lukk','close','close')+'</div>'+
    '<div class="sheetBody">'+body+'<p class="formError" role="alert" id="formError" hidden></p></div>';
  document.documentElement.classList.add('modal');
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  const x=dialog.querySelector('[data-do="close"]');if(x)x.focus({preventScroll:true});
  setBusy(busy);
}
function setBusy(value){
  busy=value;
  document.body.classList.toggle('busy',value);
  dialog.setAttribute('aria-busy',String(value));
  $('#content').setAttribute('aria-busy',String(value));
}
function renderHeader(){
  const now=new Date();
  const h=Number(new Intl.DateTimeFormat('nb-NO',{timeZone:'Europe/Oslo',hour:'2-digit',hourCycle:'h23'}).format(now));
  const day=now.toLocaleDateString('nb-NO',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Oslo'});
  $('#date').textContent=day[0].toUpperCase()+day.slice(1);
  const greeting=h<5?'God natt':h<10?'God morgen':h<17?'God dag':'God kveld';
  $('#hello').textContent=greeting+(profile?.nickname?', '+profile.nickname:'');
  $('#brand').textContent=board.name;
  const lights=board.tiles.filter(t=>lamp(t)&&t.available!==false);
  const indoor=board.tiles.find(t=>Number.isFinite(t.temp)&&t.available!==false&&!/^(ute|hage|terrasse|utendørs|outdoor|garden)\b/i.test(t.room));
  const active=board.tiles.filter(t=>t.on&&t.available!==false);
  const stats=[];
  if(lights.length)stats.push('<span class="warm">'+i('bulb',19)+lights.filter(t=>t.on).length+' lys på</span>');
  if(indoor)stats.push('<span class="cool">'+i('thermo',19)+temp(indoor.temp)+' '+esc(indoor.room.toLowerCase()==='stue'?'i stua':indoor.room)+'</span>');
  if(!lights.length&&board.tiles.length)stats.push('<span>'+i('power',18)+active.length+' på</span>');
  if(!board.tiles.length)stats.push('<span>'+i('home',18)+'Felles kontrollpanel</span>');
  $('#summary').innerHTML=issue?'<span>'+i('wifi',19)+'Kan ikke hente status</span>':stats.join('<b></b>');
  const status=profile?(issue?'Frakoblet':'Homey Pro'):'Demo';
  $('#actions').innerHTML='<button type="button" data-do="'+(profile?'settings':'connect')+'" class="status '+(profile?(issue?'bad':'online'):'demo')+'"><span class="dot"></span>'+status+
    (profile?'':'<span class="connectLabel">Koble til</span>')+'</button>'+
    (isOwner()?round('add','Legg til','plus','circle topAdd'):'')+round('settings','Innstillinger','gear');
}
function status(tile){
  if(issue||tile.available===false)return 'Utilgjengelig';
  if(tile.kind==='sensor')return Number.isFinite(tile.temp)?temp(tile.temp):'Ukjent';
  if(tile.on==null)return 'Ukjent';
  if(tile.on&&Number.isFinite(tile.dim))return pct(tile.dim);
  return tile.on?'På':'Av';
}
function switchHTML(t,large=false){
  if(t.kind!=='switch')return '';
  const disabled=!!issue||t.available===false||t.on==null;
  return '<button type="button" class="switch'+(large?' large':'')+'" data-do="toggle" data-id="'+esc(t.id)+'" role="switch" aria-label="'+esc(t.name+' i '+t.room)+'" aria-checked="'+(t.on===true)+'" '+(disabled?'disabled':'')+'><span><b></b></span></button>';
}
function symbol(t,small=false){
  return '<span class="symbol '+(t.on&&!issue&&t.available!==false?'lit ':'')+(lamp(t)?'amber ':'')+(t.kind==='sensor'?'sensor ':'')+'ic-'+esc(t.icon)+'">'+i(t.icon,small?22:27)+'</span>';
}
function card(t){
  const lit=t.on&&!issue&&t.available!==false;
  return '<article class="tile '+(lit?(lamp(t)?'glow':'powered'):'')+'">'+
    '<button type="button" class="detail" data-do="detail" data-id="'+esc(t.id)+'" aria-label="'+esc('Åpne '+t.name+', '+t.room+', '+status(t))+'">'+
    symbol(t)+'<span class="caption"><strong>'+esc(t.name)+'</strong><span class="subline"><span>'+esc(t.room)+'</span><b>·</b><span>'+esc(status(t))+'</span></span></span></button>'+
    (t.kind==='sensor'?'<span class="reading">'+i('thermo',19)+'</span>':switchHTML(t))+'</article>';
}
function sceneButton(t){
  return '<button type="button" class="scene ic-'+esc(t.icon)+'" data-do="run" data-id="'+esc(t.id)+'" '+(issue?'disabled':'')+'><span>'+i(t.icon,25)+'</span><strong>'+esc(t.name)+'</strong></button>';
}
function render(){
  const scroll=$('.filters')?.scrollLeft||0;
  const focus=document.activeElement;
  const oldFocus=focus?.closest('main')&&focus.dataset.do?[focus.dataset.do,focus.dataset.id,focus.dataset.room]:null;
  renderHeader();
  $('#banner').innerHTML=issue?'<div class="alert">'+i('wifi',20)+'<span>'+esc(issue)+'</span>'+button('refresh','Prøv igjen','reload')+'</div>':'';
  const flows=board.tiles.filter(shortcut);
  const all=rooms();if(!all.includes(room))room='';
  const list=board.tiles.filter(t=>!shortcut(t)&&(!room||room===t.room));
  const add=isOwner()?'<button class="addTile" data-do="add">'+i('plus',21)+'Legg til</button>':'';
  $('#content').innerHTML=(flows.length?'<section class="scenes"><h2>Snarveier</h2><div class="sceneList">'+flows.map(sceneButton).join('')+'</div></section>':'')+
    '<section class="devices"><div class="sectionhead"><h2>Enheter</h2>'+
    (isOwner()&&board.tiles.length?button('manage','Rediger','edit'):'')+'</div>'+
    (all.length?'<nav class="filters" aria-label="Filtrer rom">'+['',...all].map(r=>'<button data-do="room" class="chip" data-room="'+esc(r)+'" aria-pressed="'+(room===r)+'">'+roomIcon(r)+esc(r||'Alle')+'</button>').join('')+'</nav>':'')+
    (list.length?'<div class="tiles">'+list.map(card).join('')+add+'</div>':'<div class="empty">'+i('devices',36)+'<h3>Ingen enheter ennå</h3><p>'+(isOwner()?'Velg hvilke brytere som skal vises her.':'Nye brytere vises her når de blir lagt til.')+'</p>'+(isOwner()?button('add','Legg til enheter','plus','primary'):'')+'</div>')+
    '</section><footer>'+(profile?button('refresh','Oppdater status','reload'):'<span>Demomodus</span>'+button('connect','Koble til Homey','link'))+'</footer>';
  if($('.filters'))$('.filters').scrollLeft=scroll;
  if(oldFocus)Array.from(document.querySelectorAll('main button')).find(x=>x.dataset.do===oldFocus[0]&&x.dataset.id===oldFocus[1]&&x.dataset.room===oldFocus[2])?.focus({preventScroll:true});
  $('#content').setAttribute('aria-busy',String(busy));
}
async function refresh(force=false){
  if(!profile||(!force&&(busy||reading||document.hidden)))return;
  const requestId=++seq;reading=true;
  try{
    const incoming=await homey.read(profile);
    if(requestId!==seq)return;
    const changed=board.rev!==incoming.rev;
    const update=issue||JSON.stringify(incoming)!==JSON.stringify(board);
    board=incoming;issue='';
    if(update)render();
    if(screen==='detail'&&update&&!dialog.querySelector('input:focus')){
      const t=byId(target);
      if(t)detail(t);else close();
    }
    if(changed&&!force&&!dialog.open)toast('Kontrollpanelet er oppdatert');
  }catch(e){
    if(requestId===seq){issue=e.message;render();if(screen==='detail')close()}
  }finally{if(requestId===seq)reading=false}
}
async function saveBoard(next,rev=formRev){
  check(isOwner(),'Bare den som administrerer kan redigere.');
  check(rev===board.rev,'Oppsettet ble endret. Åpne redigering på nytt.');
  if(profile){
    const state=await homey.save(profile,{...next,rev});
    board={...next,rev:state.rev};
  }else{
    board={...next,rev:rev+1};storeDemo(board);
  }
  render();
}
async function runAction(t,value,confirmed=false){
  check(!issue&&t&&t.available!==false,'Oppdater status før du fortsetter.');
  if(t.confirm&&!confirmed){
    confirmAction={id:t.id,value,rev:board.rev};
    const what=shortcut(t)?'Starte snarveien':typeof value==='boolean'?(value?'Slå på':'Slå av'):'Endre lysstyrken for';
    sheet('confirm',what+' '+t.name+'?',(shortcut(t)?note('Dette starter en Flow i Homey.','play'):'')+button('confirm','Bekreft','','primary')+button('close','Avbryt','','secondary'));
    return;
  }
  const inDetail=screen==='detail';
  if(screen==='confirm')close();
  if(profile){
    const oldRev=board.rev;
    if(shortcut(t)||t.confirm){
      const latest=await homey.read(profile);
      check(latest.rev===oldRev,'Oppsettet er endret. Oppdater før du fortsetter.');
    }
    try{await homey.control(profile,t,value)}
    catch(e){await refresh(true);throw e}
    if(shortcut(t))toast('Sendt til Homey · '+t.name);
    await wait(330);
    await refresh(true);
    if(!shortcut(t)&&!issue&&typeof value==='boolean'&&byId(t.id)?.on!==value)toast('Sendt. Venter på enheten.');
  }else{
    if(shortcut(t)){runDemo(board,t.id);toast(t.name+' · Demo')}
    else if(typeof value==='boolean'){t.on=value;if(value&&t.dim===0)t.dim=1}
    else{t.dim=value;t.on=value>0}
    storeDemo(board);render();
  }
  if(inDetail&&dialog.open&&byId(t.id))detail(byId(t.id));
}


function menuButton(action,ico,name,info=''){
  return '<button type="button" class="menu" data-do="'+action+'">'+i(ico,22)+'<span><strong>'+esc(name)+'</strong>'+(info?'<small>'+esc(info)+'</small>':'')+'</span>'+i('next',17)+'</button>';
}
function settings(){
  sheet('settings','Innstillinger',
    '<div class="menugroup">'+
    (profile?menuButton('connection','signal','Homey Pro',issue?'Kontakt mangler':(saved?'Husket på denne telefonen':'Tilkoblet i denne fanen')):menuButton('connect','link','Koble til Homey','Du bruker demomodus'))+
    menuButton('sharing','people','Del hjemmet','Sett opp den andre telefonen')+
    menuButton('install','phone','Huset på iPhone',installed?'Åpnet fra hjemskjermen':'Legg til på hjemskjermen')+
    '</div><div class="menugroup">'+
    (isOwner()?menuButton('rename','home','Navn på hjemmet',board.name)+menuButton('manage','edit','Rediger oppsett','Endre navn, rom og rekkefølge'):'')+
    (profile?menuButton('disconnect','unlink','Koble fra denne telefonen'):menuButton('reset','reload','Nullstill demo'))+
    '</div>'+(profile?'':note('Demoen lagres lokalt. Her kan du teste brytere uten å endre noe i Homey.'))+
    '<a class="plainLink" href="../" target="_blank" rel="noopener noreferrer">Alle webapper</a>');
}
function install(){
  sheet('install','Huset på iPhone',
    '<ol class="steps"><li>Åpne denne siden i <strong>Safari</strong> på iPhonen.</li><li>Trykk på <strong>Del</strong> '+i('share',17)+' og velg <strong>Legg til på Hjem-skjerm</strong>. Slå på «Åpne som nettapp» hvis valget vises.</li><li>Trykk <strong>Legg til</strong> og åpne Huset fra det nye ikonet.</li><li>Velg <strong>Koble til</strong> i appen og huk av for å huske telefonen.</li></ol>'+
    note('Du slipper daglig innlogging. Hvis appdata slettes eller nøkkelen tilbakekalles, må du koble til på nytt.','key')+
    button('copy','Kopier adressen','clipboard','secondary'),'settings');
}
function permissions(owner){
  return '<ul class="scopes"><li>Se og styre enheter</li><li>'+(owner?'Se og endre variabler':'Se variabler')+'</li>'+
   (owner?'<li>Se soner for å hente romnavn</li>':'')+
   '<li>'+(owner?'Se og starte Flows':'Starte Flows')+' hvis dere vil bruke snarveier</li></ul>';
}
function share(){
  sheet('sharing','Del hjemmet',
   '<p>Gi hver telefon en egen nøkkel. Du kan da fjerne tilgangen for én av dem uten å påvirke den andre.</p>'+
   '<ol class="steps"><li>Koble til den første telefonen som <strong>Administrator</strong> og legg til enhetene dere ønsker.</li>'+
   '<li>Lag en ny nøkkel på <a href="https://my.homey.app/" target="_blank" rel="noopener noreferrer">my.homey.app</a> under <strong>Settings · API Keys</strong>. Gi den andre telefonen disse tilgangene.'+permissions(false)+'</li>'+
   '<li>Del kun appadressen. Legg Huset på hjemskjermen på den andre iPhonen. Åpne ikonet, velg <strong>Koble til · Medlem</strong> og fyll inn samme Homey-ID og den nye nøkkelen.</li></ol>'+
   note('Begge ser samme oppsett. Medlemmet trenger kun lesetilgang til variabler. Nøkkelen kan gi tilgang til flere enheter enn de som vises her.','shield')+
   button('share','Del appadressen','share','primary')+button('copy','Kopier adressen','clipboard','secondary'),'settings');
}
function connection(){
  sheet('connection','Tilkobling','<div class="menugroup"><div class="inforow">Tilgang <strong>'+(profile.owner?'Administrator':'Medlem')+'</strong></div><div class="inforow">Lagring <strong>'+(saved?'Denne telefonen':'Kun denne økten')+'</strong></div><div class="inforow">Oppsett <strong>Homey Pro</strong></div></div>'+
   (issue?note(issue,'warn'):'')+
   '<p>Oppsettet ligger i tekstvariabelen <strong>'+homey.variableName+'</strong> i Homey. Appen henter endringer mens den er åpen og når du kommer tilbake.</p>'+
   note('For å sperre en mistet telefon sletter du nøkkelen under Settings · API Keys i Homey.','key')+
   button('connect','Endre tilkobling','link','primary')+button('disconnect','Koble fra','unlink','secondary'),'settings');
}
function connectForm(){
  pending=null;
  const owner=profile?.owner??true;
  sheet('connect','Koble til Homey',
    (!installed?'<button class="installTip" type="button" data-do="install">'+i('phone',23)+'<span><strong>Bruk ikonet på iPhone</strong><small>Legg til på hjemskjermen før du kobler til. Vanlige faner husker ikke nøkkelen.</small></span>'+i('next',18)+'</button>':'')+
    '<form id="connectForm" autocomplete="off"><div class="segments"><button type="button" data-do="role" data-id="owner" aria-pressed="'+owner+'">Administrator</button><button type="button" data-do="role" data-id="member" aria-pressed="'+!owner+'">Medlem</button></div>'+
    '<p id="roleText" class="explain"></p>'+
    input('host','Homey-ID eller adresse',profile?.host||'',96,'required placeholder="ID fra Homey-appen" autocapitalize="none" spellcheck="false" autocorrect="off"')+
    '<p class="hint">I Homey-appen finner du ID-en under Mer · Innstillinger · Generelt.</p>'+
    '<label class="field">API-nøkkel<input type="password" name="token" required maxlength="2048" autocorrect="off" spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="Lim inn nøkkelen for denne telefonen"></label>'+
    '<details '+(profile?'':'open')+'><summary>Lag en nøkkel med riktig tilgang</summary><p>Åpne <a href="https://my.homey.app/" target="_blank" rel="noopener noreferrer">my.homey.app</a> og velg <strong>Settings · API Keys · New API Key</strong>. Lag én per telefon. Velg bare disse rettighetene.</p><div id="rights"></div></details>'+
    input('nickname','Fornavn på denne telefonen (valgfritt)',profile?.nickname||'',18,'placeholder="Fornavn"')+
    (memorable?toggle('remember','Husk denne iPhonen',true)+note('Nøkkelen lagres kryptert i nettappen på denne telefonen. Del aldri nøkkelen eller bruk en nøkkel med full tilgang.','lock'):
    note('Her varer tilkoblingen til du laster siden på nytt. Åpne fra iPhone-hjemskjermen for å huske nøkkelen.','key'))+
    submit('Test og koble til')+
    '<details><summary>Hvis tilkoblingen feiler</summary><p>Du kan bruke den regionale HTTPS-adressen til din Homey Pro (remoteUrl) i ID-feltet. På hjemmenettet kan du også bruke Homeys lokale IP-adresse. Lokal IP virker bare når telefonen når hjemmenettet.</p></details></form>',
    profile?'connection':'');
  setRole(owner);
}
function setRole(owner){
  const form=$('#connectForm');
  form.dataset.role=owner?'owner':'member';
  form.querySelectorAll('[data-do="role"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===form.dataset.role)));
  $('#roleText').textContent=owner?'Sett opp hjemmet, legg til brytere og styr enhetene.':'Bruk oppsettet fra den første telefonen og styr enheter.';
  $('#rights').innerHTML=permissions(owner);
}
async function finishSetup(state,keep){
  if(keep)await remember(state.profile);
  else if(saved||installed)await forget();
  saved=keep;profile=state.profile;board=state.board;room='';issue='';
  close();render();toast('Koblet til Homey Pro');
  if(profile.owner&&!board.tiles.length)await add();
}
async function tryConnection(data,owner){
  const c=homey.credentials(data.get('host'),data.get('token'),owner,data.get('nickname'));
  const keep=memorable&&data.has('remember');
  const result=await homey.connect(c);
  if(result.missing){
    pending={c,keep};
    sheet('initialize','Opprett felles oppsett',
      '<p>Kontakt med Homey Pro. Fant '+result.total+' støttede enheter.</p><p>Huset vil opprette tekstvariabelen <strong>'+homey.variableName+'</strong> under Logikk på Homey. Begge iPhonene leser menyen med brytere og snarveier derfra.</p>'+
      note('Du velger selv hvilke enheter dere vil se. Ingen brytere aktiveres ved tilkobling.','shield')+
      button('initialize','Opprett og velg enheter','plus','primary')+button('close','Avbryt','','secondary'));
  }else await finishSetup(result,keep);
}
function disconnect(){
  sheet('disconnect','Glem denne telefonen?',
    '<p>Fjerner tilkoblingen og den lagrede nøkkelen her. Det felles oppsettet og den andre telefonen påvirkes ikke.</p>'+
    note('Slett også nøkkelen i Homey hvis den ikke skal kunne brukes igjen.','key')+
    button('forget','Glem telefonen','unlink','danger')+button('close','Avbryt','','secondary'),'settings');
}
function rename(){
  sheet('rename','Navn på hjemmet','<form id="renameForm">'+input('name','Navn',board.name,24,'required')+submit('Lagre navn')+'</form>','settings');
}
function iconList(current,flow){
  return '<fieldset><legend>Symbol</legend><div class="icons">'+(flow?scenes:deviceIcons).map(name=>
    '<label title="'+symbolNames[name]+'"><input type="radio" name="icon" value="'+name+'" '+(name===current?'checked':'')+' aria-label="'+symbolNames[name]+'"><span>'+i(name,24)+'</span></label>').join('')+'</div></fieldset>';
}
function edit(t){
  const flow=t&&shortcut(t);
  sheet('edit',t?(flow?'Rediger snarvei':'Rediger enhet'):'Ny demobryter',
    '<form id="editForm">'+(!t?note('Denne bryteren finnes bare i demoen. For å legge til en ekte bryter, koble til Homey.'):'')+
    input('name','Navn',t?.name||'',60,'required placeholder="'+(flow?'Navn på snarvei':'For eksempel Leselys')+'"')+
    (flow?'':input('room','Rom',t?.room||room||'',36,'required list="rooms" placeholder="Velg eller skriv et nytt rom"')+
    '<datalist id="rooms">'+rooms().map(r=>opt(r,r,false)).join('')+'</datalist>')+
    iconList(t?.icon||'bulb',flow)+(!t?toggle('dim','Kan dimmes',false):'')+
    (t?.kind!=='sensor'?toggle('confirm','Be om bekreftelse før bruk',!!t?.confirm):'')+
    submit(t?'Lagre endringer':'Legg til bryter')+
    (t?button('remove','Fjern fra oppsettet','bin','deleteLink'):'')+'</form>',t?'manage':'',t?.id||'');
}
function detail(t){
  const controls=t.kind==='switch'&&t.available!==false&&!issue;
  const brightness=controls&&t.dim!==undefined&&t.on===true;
  const level=Math.round((t.dim??.5)*100);
  sheet('detail',t.name,
    '<div class="statusLine">'+symbol(t)+'<span><strong>'+esc(t.room)+'</strong><small>'+esc(status(t))+'</small></span>'+(controls?switchHTML(t,true):'')+'</div>'+
    (brightness?'<form id="dimForm" class="dimmer"><label for="level">Lysstyrke <output id="amount">'+level+' %</output></label><div>'+i('dim',22)+'<input id="level" name="level" type="range" min="1" max="100" value="'+Math.max(1,level)+'">'+i('sun',23)+'</div>'+submit('Sett lysstyrke')+'</form>':'')+
    (controls&&t.on==null?note('Homey rapporterer ingen av/på-status.')+button('setOn','Slå på','power','secondary')+button('setOff','Slå av','power','secondary'):'')+
    (controls&&t.dim!==undefined&&t.on===false?note('Slå på lyset for å justere lysstyrken.','bulb'):'')+
    (t.kind==='switch'&&t.available!==false&&Number.isFinite(t.temp)?'<p>Målt temperatur '+temp(t.temp)+'</p>':'')+
    (isOwner()?button('edit','Rediger enhet','edit','secondary','data-id="'+esc(t.id)+'"'):'')+
    (profile?button('refresh','Oppdater status','reload','secondary'):''),
    '',t.id);
}
function manage(){
  order=[...board.tiles];
  sheet('manage','Rediger oppsett','<p class="explain">Velg et kort for å endre eller fjerne det. Bruk knappene til høyre for å flytte kortet.</p>'+
    '<div id="ordered"></div><div class="stickyActions">'+button('order','Lagre rekkefølge','done','primary')+'</div>');
  renderOrder();
}
function renderOrder(){
  const group=(title,tiles)=>tiles.length?'<h3>'+title+'</h3><div class="menugroup">'+tiles.map((t,k)=>{
    const id='data-id="'+esc(t.id)+'"';
    return '<div class="orderRow"><button data-do="edit" '+id+'>'+i(t.icon,22)+'<span>'+esc(t.name)+'<small>'+esc(t.room||(t.kind==='advancedflow'?'Advanced Flow':'Flow'))+'</small></span></button>'+
      round('up','Flytt '+t.name+' opp','up','bare',id+(k===0?' disabled':''))+
      round('down','Flytt '+t.name+' ned','down','bare',id+(k===tiles.length-1?' disabled':''))+'</div>';
  }).join('')+'</div>':'';
  $('#ordered').innerHTML=group('Snarveier',order.filter(shortcut))+group('Enheter',order.filter(t=>!shortcut(t)))||'<p>Her er det tomt. Legg til din første enhet med plussknappen.</p>';
  $('[data-do="order"]').disabled=order.every((t,n)=>board.tiles[n]?.id===t.id);
}
async function add(){
  check(isOwner(),'Bare administrator kan legge til enheter.');
  if(!profile){sheet('add','Legg til','<div class="menugroup">'+menuButton('connect','link','Koble til Homey','Hent enheter og Flows fra hjemmet ditt')+menuButton('new','plus','Ny demobryter','Prøv et eget navn, rom og symbol')+'</div>');return}
  sheet('list','Legg til fra Homey','<p class="waiting">Henter enheter og Flows …</p>');
  const revision=board.rev;
  const result=await homey.catalog(profile);
  if(screen!=='list')return;
  picker={...result,type:'device'};chosen=new Set();
  sheet('list','Legg til fra Homey',
    '<div class="segments"><button data-do="tab" data-id="device" aria-pressed="true">Enheter</button><button data-do="tab" data-id="flow" aria-pressed="false">Flows</button></div>'+
    '<label class="search">'+i('search',20)+'<input type="search" id="search" placeholder="Søk etter navn eller rom" aria-label="Søk etter navn eller rom"></label>'+
    '<div id="options"></div><div class="stickyActions">'+button('import','Legg til','','primary','disabled')+'</div>');
  formRev=revision;renderPicker();
}
function renderPicker(){
  const isFlow=picker.type==='flow';
  const q=$('#search').value.trim().toLowerCase();
  const list=picker.items.filter(t=>shortcut(t)===isFlow&&(t.name+' '+t.room).toLowerCase().includes(q));
  const message=isFlow&&picker.noFlows?note('Se Flows kreves for å hente snarveier. Kontroller nøkkelen i Homey.') :
    !isFlow&&picker.noZones?note('Romnavn mangler. Velg «Se soner» i Homey, eller rediger rommet etterpå.'):'';
  $('#options').innerHTML=message+(isFlow?'<p class="hint listHint">Velg Flows som kan startes manuelt. Du blir bedt om å bekrefte før de starter.</p>':'')+
    (list.length?'<div class="menugroup">'+list.map(t=>{
      const exists=!!byId(t.id);
      return '<label class="pickrow">'+i(t.icon,22)+'<span>'+esc(t.name)+'<small>'+esc((t.room||(t.kind==='advancedflow'?'Advanced Flow':'Flow'))+(t.available===false?' · Frakoblet':'')+(exists?' · Lagt til':''))+'</small></span><input type="checkbox" data-choice="'+t.id+'" '+(exists?'disabled checked':chosen.has(t.id)?'checked':'')+'></label>';
    }).join('')+'</div>':'<p class="center">'+(q?'Ingen treff.':isFlow?'Fant ingen tilgjengelige Flows.':'Fant ingen støttede brytere eller temperatursensorer.')+'</p>');
  countPicked();
}
function countPicked(){
  const b=$('[data-do="import"]');
  b.disabled=chosen.size===0;
  b.textContent=chosen.size?'Legg til valgte ('+chosen.size+')':'Velg kort';
}
async function saveEdit(data){
  const original=target?byId(target):null;
  check(!target||original,'Enheten finnes ikke lenger.');
  const t=original?{...original}:{id:'test_'+crypto.randomUUID(),kind:'switch',on:false,...(data.has('dim')?{dim:.7}:{})};
  t.name=data.get('name').trim();t.room=shortcut(t)?'':data.get('room').trim();t.icon=data.get('icon');t.confirm=data.has('confirm');
  check(t.name&&(shortcut(t)||t.room)&&Object.hasOwn(symbolNames,t.icon),'Fyll ut alle feltene.');
  const tiles=original?board.tiles.map(item=>item.id===t.id?t:item):[...board.tiles,t];
  if(room&&t.room!==room)room='';
  await saveBoard({...board,tiles});
  close();toast(original?'Endringer lagret':'Bryter lagt til');
}
async function submitForm(form){
  const data=new FormData(form);
  switch(form.id){
    case 'connectForm':return tryConnection(data,form.dataset.role==='owner');
    case 'editForm':return saveEdit(data);
    case 'renameForm':{
      const name=data.get('name').trim();check(name,'Skriv inn et navn.');
      await saveBoard({...board,name});close();toast('Navn lagret');return;
    }
    case 'dimForm':return runAction(byId(target),Number(data.get('level'))/100);
  }
}
async function dispatch(action,id,element){
  switch(action){
    case 'close':return close();
    case 'settings':return settings();
    case 'install':return install();
    case 'sharing':return share();
    case 'connection':return connection();
    case 'connect':return connectForm();
    case 'role':return setRole(id==='owner');
    case 'initialize':{
      const state=await homey.initialize(pending.c);
      return finishSetup(state,pending.keep);
    }
    case 'disconnect':return disconnect();
    case 'forget':{
      await forget();profile=null;issue='';room='';saved=false;board=getDemo();close();render();toast('Telefonen er koblet fra');return;
    }
    case 'copy':
    case 'share':{
      const url=new URL('./',location.href).href;
      if(action==='share'&&navigator.share){await navigator.share({url,title:'Huset'});return}
      if(navigator.clipboard){
        try{await navigator.clipboard.writeText(url);toast('Adressen er kopiert');return}catch{}
      }
      sheet('copy','Kopier adressen',input('url','Appadresse',url,500,'readonly'),'sharing');
      $('input[name=url]').select();return;
    }
    case 'reset':return sheet('reset','Nullstill demo?', '<p>Dine lokale demoendringer fjernes. Ingen enheter på Homey endres.</p>'+button('restore','Nullstill demo','reload','danger')+button('close','Avbryt','','secondary'),'settings');
    case 'restore':board=demo();storeDemo(board);room='';close();render();toast('Demo nullstilt');return;
    case 'rename':return rename();
    case 'manage':return manage();
    case 'edit':return edit(byId(id));
    case 'add':return add();
    case 'new':return edit();
    case 'detail':return detail(byId(id));
    case 'tab':{
      picker.type=id;
      dialog.querySelectorAll('[data-do="tab"]').forEach(b=>b.setAttribute('aria-pressed',String(id===b.dataset.id)));
      $('#search').value='';return renderPicker();
    }
    case 'import':{
      const added=picker.items.filter(x=>chosen.has(x.id)&&!byId(x.id));
      check(added.length>0,'Velg en ny enhet eller Flow.');
      room='';
      await saveBoard({...board,tiles:[...board.tiles,...added]});
      close();toast(added.length+' lagt til i felles oppsett');return;
    }
    case 'up':
    case 'down':{
      const n=order.findIndex(t=>t.id===id),step=action==='up'?-1:1;
      let m=n+step;
      while(order[m]&&shortcut(order[m])!==shortcut(order[n]))m+=step;
      if(order[m]){
        [order[n],order[m]]=[order[m],order[n]];renderOrder();
        dialog.querySelector('[data-do="edit"][data-id="'+id+'"]')?.scrollIntoView({block:'nearest'});
      }return;
    }
    case 'order':{
      await saveBoard({...board,tiles:order});close();toast('Rekkefølge lagret');return;
    }
    case 'remove':{
      const item=byId(target);check(item,'Kortet er fjernet.');
      return sheet('remove','Fjern '+item.name+'?','<p>Kortet forsvinner fra oppsettet. Det blir ikke slettet i Homey.</p>'+button('removeNow','Fjern kort','bin','danger')+button('close','Avbryt','','secondary'),'',target);
    }
    case 'removeNow':{
      await saveBoard({...board,tiles:board.tiles.filter(x=>x.id!==target)});close();toast('Kort fjernet');return;
    }
    case 'room':{
      room=element.dataset.room;render();
      $('.chip[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});return;
    }
    case 'run':return runAction(byId(id));
    case 'toggle':return runAction(byId(id),!byId(id).on);
    case 'setOn':case 'setOff':return runAction(byId(target),action==='setOn');
    case 'confirm':{
      check(confirmAction?.rev===board.rev,'Oppsettet ble endret. Åpne kortet igjen.');
      return runAction(byId(confirmAction.id),confirmAction.value,true);
    }
    case 'refresh':await refresh(true);if(!issue)toast('Oppdatert');return;
  }
}
async function perform(action){
  if(busy)return;
  if($('#formError'))$('#formError').hidden=true;
  seq++;reading=false;setBusy(true);
  try{await action()}
  catch(e){if(e.name!=='AbortError')error(e.message||'Noe gikk galt. Prøv igjen.')}
  finally{setBusy(false)}
}
document.addEventListener('click',event=>{
  const b=event.target.closest('button[data-do]');
  if(!b||b.disabled)return;
  event.preventDefault();
  perform(()=>dispatch(b.dataset.do,b.dataset.id,b));
});
dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)close()});
dialog.addEventListener('click',e=>{
  if(e.target!==dialog||busy)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
});
dialog.addEventListener('submit',e=>{e.preventDefault();perform(()=>submitForm(e.target))});
dialog.addEventListener('input',e=>{
  if(e.target.id==='level')$('#amount').textContent=e.target.value+' %';
  if(e.target.id==='search')renderPicker();
  if(e.target.dataset.choice){
    const id=e.target.dataset.choice;if(e.target.checked)chosen.add(id);else chosen.delete(id);
    countPicked();
  }
});
async function start(){
  if(window.self!==window.top){
    document.body.textContent='Åpne Huset i et eget vindu.';return;
  }
  try{
    profile=await recall();saved=!!profile;
  }catch(e){toast(e.message)}
  if(profile){
    board={name:'Huset',schema:1,rev:0,tiles:[]};
    renderHeader();
    await refresh(true);
  }else render();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){renderHeader();refresh()}});
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  window.addEventListener('online',()=>refresh());
  window.addEventListener('offline',()=>{if(profile){seq++;reading=false;issue='Ingen nettforbindelse. Styring er satt på pause.';render();if(screen==='detail')close()}});
  setInterval(()=>refresh(),8000);
  setInterval(()=>{if(!document.hidden)renderHeader()},60000);
}
start();
