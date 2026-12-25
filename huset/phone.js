import {credentials,check} from './homey.js';

const prefix='webapps.huset.';
export const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
// Only keep a persistent credential in the installed iOS app. Other Pages tabs share a browser origin.
export const installed=ios&&(navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches);
export const memorable=installed&&window.isSecureContext&&!!window.crypto?.subtle;
export function getDemo(){
  try{
    const saved=JSON.parse(localStorage.getItem(prefix+'demo'));
    if(saved?.schema===1&&Array.isArray(saved.tiles)&&typeof saved.name==='string'&&saved.tiles.every(t=>t&&typeof t.id==='string'&&typeof t.name==='string'&&typeof t.room==='string'&&/^[a-zA-Z0-9_-]+$/.test(t.id)))return saved;
  }catch{}
  return demo();
}
export function storeDemo(board){
  try{localStorage.setItem(prefix+'demo',JSON.stringify(board))}catch{}
}
function transaction(mode,operation){
  return new Promise((resolve,reject)=>{
    const error=()=>reject(new Error('Telefonen åpnet ikke den lokale lagringen. Kontroller ledig plass og åpne Huset fra hjemskjermen.'));
    const db=indexedDB.open(prefix+'phone',1);
    db.onerror=db.onblocked=error;
    db.onupgradeneeded=()=>db.result.createObjectStore('access');
    db.onsuccess=()=>{
      const handle=db.result;
      try{
        const tx=handle.transaction('access',mode);
        const req=operation(tx.objectStore('access'));
        tx.oncomplete=()=>{handle.close();resolve(req.result)};
        tx.onabort=tx.onerror=()=>{handle.close();error()};
      }catch{handle.close();error()}
    };
  });
}
export async function forget(){
  if(installed)await transaction('readwrite',s=>s.clear());
}
export async function remember(profile){
  check(memorable,'Åpne Huset fra iPhone-hjemskjermen for å huske telefonen.');
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const raw=new TextEncoder().encode(JSON.stringify(profile));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,raw);
  await transaction('readwrite',s=>s.put({key,iv,cipher},'home'));
  const test=await recall();
  check(test?.token===profile.token,'Lagring kunne ikke bekreftes. Prøv igjen.');
  try{await navigator.storage?.persist?.()}catch{}
}
export async function recall(){
  if(!memorable)return null;
  const record=await transaction('readonly',s=>s.get('home'));
  if(!record)return null;
  try{
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv},record.key,record.cipher);
    const c=JSON.parse(new TextDecoder().decode(raw));
    return {...credentials(c.host,c.token,c.owner,c.nickname),variable:c.variable};
  }catch{throw new Error('Kunne ikke åpne den lokale nøkkelen. Koble til på nytt.')}
}
export function demo(){
  return {schema:1,rev:1,name:'Huset',tiles:[
    {id:'morning',name:'Morgen',kind:'flow',icon:'sunrise',room:''},
    {id:'away',name:'Borte',kind:'flow',icon:'away',room:''},
    {id:'movie',name:'Filmkveld',kind:'flow',icon:'movie',room:''},
    {id:'night',name:'God natt',kind:'flow',icon:'moon',room:''},
    {id:'ceiling',name:'Taklys',kind:'switch',room:'Stue',icon:'pendant',on:true,dim:.75},
    {id:'standing',name:'Gulvlampe',kind:'switch',room:'Stue',icon:'floor',on:true,dim:.45},
    {id:'bench',name:'Benkelys',kind:'switch',room:'Kjøkken',icon:'bulb',on:false,dim:.8},
    {id:'dining',name:'Spisebord',kind:'switch',room:'Kjøkken',icon:'pendant',on:true,dim:.6},
    {id:'screen',name:'TV',kind:'switch',room:'Stue',icon:'tv',on:false},
    {id:'bed',name:'Nattlampe',kind:'switch',room:'Soverom',icon:'table',on:false,dim:.3},
    {id:'porch',name:'Utelys',kind:'switch',room:'Ute',icon:'outdoor',on:true},
    {id:'coffee',name:'Kaffetrakter',kind:'switch',room:'Kjøkken',icon:'coffee',on:false},
    {id:'thermostat',name:'Temperatur',kind:'sensor',room:'Stue',icon:'thermo',temp:21.5},
    {id:'fan',name:'Vifte',kind:'switch',room:'Soverom',icon:'fan',on:false},
    {id:'lights',name:'Lyslenke',kind:'switch',room:'Ute',icon:'bulb',on:false},
    {id:'socket',name:'Stikkontakt',kind:'switch',room:'Stue',icon:'plug',on:false}
  ]};
}
export function runDemo(board,id){
  for(const tile of board.tiles){
    if(tile.kind!=='switch')continue;
    if(id==='morning'){tile.on=tile.room==='Kjøkken'||tile.id==='standing';if(tile.dim!=null)tile.dim=.8}
    if(id==='away'||id==='night'){tile.on=tile.id==='porch'||(id==='night'&&tile.id==='bed')}
    if(id==='movie'&&tile.room==='Stue'){tile.on=['screen','standing'].includes(tile.id);if(tile.on&&tile.dim!=null)tile.dim=.15}
  }
}

