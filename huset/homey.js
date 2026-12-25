// Only the panel definition is shared. Live values and keys are never written to the variable.
export const variableName = 'Huset_Dashboard_v1';
export const symbolNames = {pendant:'Taklys',bulb:'Lyspære',floor:'Gulvlampe',table:'Bordlampe',outdoor:'Utelys',power:'Bryter',plug:'Kontakt',tv:'TV',fan:'Vifte',coffee:'Kaffe',speaker:'Høyttaler',heat:'Varme',thermo:'Temperatur',sunrise:'Morgen',home:'Hjem',away:'Borte',movie:'Film',moon:'Natt',sun:'Dag',play:'Start'};
export const lamp = tile => ['pendant','bulb','floor','table','outdoor'].includes(tile.icon) && tile.kind==='switch';
export const shortcut = tile => ['flow','advancedflow'].includes(tile.kind);
export const scenes = ['sunrise','home','away','movie','moon','sun','play','bulb','coffee','speaker','tv','power'];
export const deviceIcons = Object.keys(symbolNames).slice(0,13);
const variablePath = 'logic/variable';
const validId = /^[a-zA-Z0-9_-]{1,100}$/;
const apiHost = /^[a-f0-9]{24}\.(connect\.athom\.com|homey\.[a-z0-9-]{1,48}\.homeypro\.net)$/;
const localHost = /^(\d{1,3}(?:-\d{1,3}){3})\.homey\.homeylocal\.com$/;
export function check(condition, message='Sjekk feltene og prøv igjen.') {
  if (!condition) throw new Error(message);
}
function localAddress(ip) {
  const [a,b,c,d]=ip.split(/[.-]/).map(Number);
  check([a,b,c,d].every(x=>Number.isInteger(x)&&x>=0&&x<=255) &&
    (a===10||(a===192&&b===168)||(a===172&&b>=16&&b<=31)), 'Oppgi en privat IPv4-adresse på hjemmenettet.');
  return [a,b,c,d].join('-')+'.homey.homeylocal.com';
}
export function address(raw) {
  const value=String(raw).trim().toLowerCase().replace(/^https:\/\//,'').replace(/\/$/,'');
  if (/^[a-f0-9]{24}$/.test(value)) return value+'.connect.athom.com';
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return localAddress(value);
  const local=localHost.exec(value);
  if(local)return localAddress(local[1]);
  check(apiHost.test(value),'Bruk Homey-ID med 24 tegn, en ekstern Homey-adresse eller lokal IP.');
  return value;
}
export function credentials(host, token, owner, nickname='') {
  const key=String(token).trim().replace(/^Bearer\s+/i,'');
  check(/^[\x21-\x7e]{20,2048}$/.test(key),'Kopier hele API-nøkkelen fra Homey.');
  return {host:address(host),token:key,owner:owner===true,nickname:String(nickname).trim().slice(0,18)};
}
async function request(c,path,method='GET',body){
  const host=address(c.host);
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),12000);
  const write=method!=='GET';
  const id=apiHost.test(host)?host.split('.')[0]:null;
  try{
    let res;
    try{
      res=await fetch('https://'+host+'/api/manager/'+path,{
        method,credentials:'omit',cache:'no-store',mode:'cors',redirect:'error',referrerPolicy:'no-referrer',
        signal:abort.signal,headers:{...(id?{'X-Homey-ID':id}:{}),Authorization:'Bearer '+c.token,Accept:'application/json',...(write?{'Content-Type':'application/json'}:{})},
        ...(write?{body:JSON.stringify(body??{})}:{})
      });
    }catch{
      throw new Error(write?'Mangler bekreftelse fra Homey. Kontroller status før du prøver igjen.':
        'Fikk ikke kontakt med Homey. Sjekk nettet og ID-en. Prøv den regionale Homey-adressen eller lokal IP på hjemmenettet.');
    }
    const received=res.headers.get('x-homey-id');
    check(!id||!received||received===id,'Homey-ID stemmer ikke med svaret.');
    if(res.status===401)throw new Error('Homey avviste nøkkelen. Sjekk at den hører til denne Homey-en og fortsatt er aktiv.');
    if(res.status===403){
      const scope=path.startsWith('logic/')?(write?'endre variabler':'lese variabler'):path.startsWith('flow/')?(write?'starte Flows':'lese Flows'):write?'styre enheter':'lese enheter';
      throw new Error('API-nøkkelen mangler tilgang til å '+scope+'.');
    }
    if(res.status===429)throw new Error('Homey er opptatt. Vent litt før du prøver igjen.');
    if(res.status===404)throw new Error('Fant ikke Homey, oppsettet eller enheten. Sjekk adressen og innstillingene.');
    if(!res.ok)throw new Error('Homey svarte med feil '+res.status+'. Sjekk rettighetene og tilkoblingen.');
    if(write)return;
    let result;
    try{result=await res.json()}catch{throw new Error('Kunne ikke lese svaret fra Homey.')}
    check(result&&typeof result==='object'&&!result.error,'Homey ga et uventet svar.');
    return result;
  }finally{clearTimeout(timer)}
}
function itemList(values) {
  return Object.values(values||{}).filter(x=>x&&typeof x.id==='string'&&validId.test(x.id));
}
function guessDevice(name,type){
  const n=name.toLowerCase();
  if(type==='light'||/lys|lampe|light/.test(n)){
    if(n.includes('gulv'))return 'floor';
    if(/bordlampe|natt/.test(n))return 'table';
    if(/tak|pendel|spise/.test(n))return 'pendant';
    if(/ute|hage/.test(n))return 'outdoor';
    return 'bulb';
  }
  if(type==='tv'||/\btv\b/.test(n))return 'tv';
  if(type==='speaker')return 'speaker';
  if(type==='fan'||n.includes('vifte'))return 'fan';
  if(n.includes('kaffe'))return 'coffee';
  if(/varme|ovn/.test(n))return 'heat';
  if(type==='socket')return 'plug';
  return 'power';
}
export function devices(raw,zones){
  const result=[];
  for(const d of itemList(raw)){
    if(['lock','alarm','garagedoor','gate'].includes(d.class))continue;
    const o=d.capabilitiesObj||{},caps=Array.isArray(d.capabilities)?d.capabilities:[];
    const has=k=>!!o[k]||caps.includes(k);
    const toggle=has('onoff')&&o.onoff?.setable!==false;
    if(!toggle&&!has('measure_temperature'))continue;
    const name=String(d.name||'Enhet').slice(0,60);
    const room=String(zones?.[d.zone]?.name||d.zoneName||'Hjem').slice(0,36);
    const tile={id:'d_'+d.id,kind:toggle?'switch':'sensor',name,room,icon:toggle?guessDevice(name,d.virtualClass||d.class):'thermo',available:d.available!==false&&d.ready!==false};
    if(toggle){
      tile.on=typeof o.onoff?.value==='boolean'?o.onoff.value:null;
      if(has('dim')&&o.dim?.setable!==false)tile.dim=Number.isFinite(o.dim?.value)?Math.min(1,Math.max(0,o.dim.value)):null;
    }
    if(Number.isFinite(o.measure_temperature?.value))tile.temp=o.measure_temperature.value;
    result.push(tile);
  }
  return result;
}
function guessScene(name){
  const n=name.toLowerCase();
  return /natt|sov|night/.test(n)?'moon':/film|movie|kino/.test(n)?'movie':/morgen|morning/.test(n)?'sunrise':/borte|dra|away/.test(n)?'away':/hjem|home/.test(n)?'home':'play';
}
function flowItems(data,advanced=false){
  return itemList(data).filter(x=>x.enabled!==false&&x.triggerable!==false&&!x.broken).map(x=>{
    const name=String(x.name||'Flow').slice(0,60);
    return {id:(advanced?'a_':'f_')+x.id,kind:advanced?'advancedflow':'flow',name,icon:guessScene(name),room:'',confirm:true};
  });
}
export async function catalog(c) {
  check(c.owner,'Bare den som redigerer kan legge til enheter.');
  const [raw,zones,flows,advanced]=await Promise.all([
    request(c,'devices/device'),request(c,'zones/zone').catch(()=>null),
    request(c,'flow/flow').catch(()=>null),request(c,'flow/advancedflow').catch(()=>null)
  ]);
  const items=[...devices(raw,zones),...flowItems(flows),...flowItems(advanced,true)];
  items.sort((a,b)=>(a.room+a.name).localeCompare(b.room+b.name,'nb'));
  return {items,noZones:!zones,noFlows:!flows&&!advanced};
}
function str(input,max){
  check(typeof input==='string'&&input.trim().length>=1&&input.trim().length<=max,'Ugyldig navn i oppsettet.');
  return input.trim();
}
// Allowlist the fields explicitly. The panel must not carry credentials, addresses or commands.
export function layout(input){
  check(input?.schema===1&&Array.isArray(input.tiles)&&input.tiles.length<=150&&
    Number.isSafeInteger(input.rev)&&input.rev>0,'Variabelen '+variableName+' har ukjent innhold. Den blir ikke overskrevet.');
  const ids=new Set();
  const tiles=input.tiles.map(t=>{
    check(t&&typeof t.id==='string'&&validId.test(t.id)&&t.id.length>=3&&!ids.has(t.id)&&
      Object.hasOwn(symbolNames,t.icon)&&['switch','sensor','flow','advancedflow'].includes(t.kind)&&
      t.id.startsWith(t.kind==='flow'?'f_':t.kind==='advancedflow'?'a_':'d_'),'Fant et ugyldig kort i oppsettet.');
    ids.add(t.id);
    return {id:t.id,name:str(t.name,60),room:shortcut(t)?'':str(t.room,36),icon:t.icon,kind:t.kind,confirm:t.confirm===true};
  });
  return {schema:1,name:str(input.name,24),rev:input.rev,tiles};
}
function parse(v){
  check(v?.name===variableName&&v.type==='string'&&typeof v.value==='string','Sjekk tekstvariabelen '+variableName+' i Homey.');
  let data;
  try{data=JSON.parse(v.value)}catch{throw new Error(variableName+' har ukjent innhold. Den blir ikke overskrevet.')}
  return layout(data);
}
async function findPanel(c){
  const matches=itemList(await request(c,variablePath)).filter(v=>v.name===variableName);
  check(matches.length<=1,'Flere variabler har samme navn i Homey.');
  return matches[0];
}
export async function connect(c){
  const [v,raw]=await Promise.all([findPanel(c),request(c,'devices/device')]);
  if(!v){
    check(c.owner,'Det finnes ikke noe felles oppsett ennå. Koble til eierens iPhone først.');
    return {missing:true,total:devices(raw).length};
  }
  const board=parse(v);
  return {profile:{...c,variable:v.id},board:mergeLive(board,raw)};
}
export async function initialize(c){
  check(c.owner,'Du trenger redigeringstilgang.');
  const existing=await findPanel(c);
  if(!existing){
    const value=JSON.stringify({schema:1,rev:1,name:'Huset',tiles:[]});
    await request(c,variablePath,'POST',{name:variableName,type:'string',value});
  }
  const state=await connect(c);
  check(!state.missing,'Kunne ikke bekrefte at Homey opprettet variabelen.');
  return state;
}
async function readLayout(c){
  check(typeof c.variable==='string'&&validId.test(c.variable),'Koble til Homey på nytt.');
  return parse(await request(c,variablePath+'/'+c.variable));
}
function mergeLive(board,raw){
  const live=new Map(devices(raw).map(d=>[d.id,d]));
  return {...board,tiles:board.tiles.map(t=>{
    if(shortcut(t))return t;
    const d=live.get(t.id);
    return !d||d.kind!==t.kind?{...t,available:false}:{...d,...t};
  })};
}
export async function read(c){
  const [board,raw]=await Promise.all([readLayout(c),request(c,'devices/device')]);
  return mergeLive(board,raw);
}
export async function save(c,board){
  check(c.owner,'Du kan styre enhetene, men oppsettet administreres av eieren.');
  const current=await readLayout(c);
  check(current.rev===board.rev,'Oppsettet ble endret på en annen telefon. Oppdater og prøv på nytt.');
  const updated=layout({...board,rev:current.rev+1});
  const value=JSON.stringify(updated);
  await request(c,variablePath+'/'+c.variable,'PUT',{value});
  const result=await readLayout(c);
  check(JSON.stringify(result)===value,'Oppsettet kunne ikke bekreftes. Last det inn igjen.');
  return result;
}
export async function control(c,tile,value){
  check(validId.test(tile.id)&&tile.available!==false,'Enheten er ikke tilgjengelig.');
  const id=tile.id.slice(2);
  if(shortcut(tile)){
    await request(c,'flow/'+tile.kind+'/'+id+'/trigger','POST',{});
    return;
  }
  check(tile.kind==='switch'&&(typeof value==='boolean'||(tile.dim!==undefined&&Number.isFinite(value)&&value>=0&&value<=1)));
  const cap=typeof value==='boolean'?'onoff':'dim';
  await request(c,'devices/device/'+id+'/capability/'+cap,'PUT',{value});
}

