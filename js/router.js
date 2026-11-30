import {PageScope} from './page-scope.js';
import {routeMap} from './routes.js';

const cache=new Map(),scripts=new Map(),scrolls=new Map();
let scope,sequence=0,currentKey=history.state?.cabinKey||crypto.randomUUID();
let currentRoute;
let headerObserver;
history.scrollRestoration='manual';
history.replaceState({...history.state,cabinKey:currentKey},'',location.href);

function observeHeader(){
 headerObserver?.disconnect();
 const header=document.querySelector('[data-header]');
 if(!header)return;
 const measure=()=>document.documentElement.style.setProperty('--site-header-height',`${header.getBoundingClientRect().height}px`);
 measure();headerObserver=new ResizeObserver(measure);headerObserver.observe(header);
}

function clean(input){
 const url=new URL(input,location.href);
 if(url.origin!==location.origin)return url;
 const legacy=url.searchParams.get('page');
 if((url.pathname==='/'||url.pathname==='/index.html')&&['home','about','blog','philosophy','roadmap'].includes(legacy)){
  url.pathname=legacy==='home'?'/':'/'+legacy;url.searchParams.delete('page');
 }
 if(['/blog','/blog/','/blog.html'].includes(url.pathname)&&url.searchParams.has('post')){
  url.pathname='/blog/'+encodeURIComponent(url.searchParams.get('post'));url.searchParams.delete('post');
 }
 if(url.pathname!=='/bouncy-buttons.html')
  url.pathname=url.pathname.replace(/\/index\.html$/,'/').replace(/\.html$/,'');
 if(url.pathname!=='/')url.pathname=url.pathname.replace(/\/+$/,'');
 if(url.pathname==='/bouncy-buttons')url.pathname='/bouncy-buttons.html';
 return url;
}
function resolve(url){return routeMap[url.pathname]||{page:'404',source:'/404.html'};}
async function html(source){
 if(cache.has(source))return cache.get(source);
 const response=await fetch(source,{credentials:'same-origin'});
 if(!response.ok)throw new Error('Page unavailable');
 const text=await response.text();cache.set(source,text);
 if(cache.size>10)cache.delete(cache.keys().next().value);
 return text;
}
function external(src){
 if(scripts.has(src))return scripts.get(src);
 const promise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=src;script.dataset.cabinRuntime='';
  script.onload=resolve;script.onerror=()=>reject(new Error('Script unavailable'));document.head.append(script);
 });
 scripts.set(src,promise);return promise;
}
function preload(doc){
 const links=[...doc.querySelectorAll('link[rel="preload"],link[rel="modulepreload"]')];
 const items=[...doc.querySelector('template[data-page-scripts]')?.content.querySelectorAll('script[src]')||[]];
 for(const item of items){
  const link=document.createElement('link');
  link.rel=item.type==='module'?'modulepreload':'preload';link.as='script';
  link.href=new URL(item.getAttribute('src'),location.origin).href;
  links.push(link);
 }
 // Fetch in parallel; mountScripts still executes dependencies in their declared order.
 for(const link of links){
  const href=new URL(link.getAttribute('href'),location.origin).href;
  if([...document.head.querySelectorAll('link[rel="preload"],link[rel="modulepreload"]')].some(existing=>existing.href===href&&existing.rel===link.rel))continue;
  document.head.append(document.importNode(link,true));
 }
}
async function mountScripts(doc,token){
 const items=[...doc.querySelector('template[data-page-scripts]')?.content.querySelectorAll('script')||[]];
 for(const item of items){
  if(token!==sequence)return;
  const src=new URL(item.getAttribute('src'),location.origin).href;
  try{
   if(item.type==='module'){
    const module=await import(src);
    if(token===sequence&&module.mount)await module.mount(scope);
   }else await external(src);
  }catch(error){
   if(token===sequence&&scope?.active)console.warn('Cabin kept the readable page available.',error.message);
  }
 }
}
async function styles(doc){
 const desired=[...doc.querySelectorAll('link[rel="stylesheet"]')].map(link=>new URL(link.getAttribute('href'),location.origin).href);
 const waits=[];
 for(const href of desired){
  if([...document.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===href))continue;
  waits.push(new Promise(resolve=>{
   const link=document.createElement('link');link.rel='stylesheet';link.href=href;link.dataset.cabinPageStyle='';
   link.onload=resolve;link.onerror=resolve;document.head.append(link);setTimeout(resolve,4000);
  }));
 }
 await Promise.all(waits);
 return ()=>{
  const links=[...document.querySelectorAll('link[rel="stylesheet"]')];
  links.forEach(link=>{if(!desired.includes(link.href))link.remove()});
  // Shared styles must keep the same precedence as a direct page load.
  for(const href of desired){
   const link=links.find(link=>link.href===href);
   if(link)document.head.append(link);
  }
 };
}
function metadata(doc){
 document.title=doc.title;
 document.querySelectorAll('meta[name="description"],meta[name="robots"],meta[property^="og:"],link[rel="canonical"]').forEach(el=>el.remove());
 doc.querySelectorAll('meta[name="description"],meta[name="robots"],meta[property^="og:"],link[rel="canonical"]').forEach(el=>document.head.append(document.importNode(el,true)));
}
function place(url,y=0){
 if(url.hash){
  let id=url.hash.slice(1);
  try{id=decodeURIComponent(id);}catch{}
  const target=document.getElementById(id);
  if(target){target.scrollIntoView({behavior:'instant'});return;}
 }
 window.scrollTo({top:y,left:0,behavior:'instant'});
}
async function navigate(input,{replace=false,pop=false,initial=false}={}){
 const url=clean(input),record=resolve(url),token=++sequence;
 if(!initial&&record.page==='bouncy-buttons'){
  location.assign(url.href);return;
 }
 if(!pop&&!initial)scrolls.set(currentKey,scrollY);
 const nextKey=pop?(history.state?.cabinKey||crypto.randomUUID()):initial?currentKey:crypto.randomUUID();
 const destination=pop?(scrolls.get(nextKey)??0):initial?scrollY:0;
 try{
  const source=initial?null:await html(record.source);
  if(token!==sequence)return;
  const doc=source?new DOMParser().parseFromString(source,'text/html'):document;
  preload(doc);
  const trimStyles=source?await styles(doc):()=>{};
  if(token!==sequence)return;
  scope?.cleanup();scope=null;
  if(source){
   const body=document.importNode(doc.body,true);
   body.querySelectorAll(':scope > script:not([type="application/json"])').forEach(script=>script.remove());
   document.body.replaceWith(body);
   document.documentElement.className='';
   document.documentElement.style.scrollBehavior='';
   trimStyles();metadata(doc);
  }
  if(!pop){
   const method=replace||initial?'replaceState':'pushState';
   history[method]({cabinKey:nextKey},'',url.href);
  }
  currentKey=nextKey;currentRoute=url.pathname+url.search;
  document.body.classList.add('ready');
  observeHeader();
  scope=new PageScope();
  await mountScripts(doc,token);
  if(token!==sequence)return;
  place(url,destination);
  if(!initial){
   const main=document.querySelector('main');main?.setAttribute('tabindex','-1');main?.focus({preventScroll:true});
  }
 }catch{
  if(token===sequence){if(initial)document.body.classList.add('ready');else location.assign(url.href);}
 }
}
window.CabinRouter={navigate,clean};
document.addEventListener('click',event=>{
 const back=event.target.closest?.('[data-router-back]');
 if(back){if(history.length>1)history.back();else navigate('/');return;}
 const link=event.target.closest?.('a[href]');
 if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||link.target==='_blank'||link.hasAttribute('download'))return;
 const url=clean(link.href);
 if(url.origin!==location.origin||/\.(?!html(?:$|\?))[a-z0-9]+$/i.test(url.pathname))return;
 if(url.pathname===location.pathname&&url.search===location.search&&url.hash)return;
 event.preventDefault();
 if(url.href===location.href){place(url);return;}
 navigate(url);
},true);
document.addEventListener('pointerover',event=>{
 const link=event.target.closest?.('a[href]');if(!link||link.target==='_blank')return;
 const url=clean(link.href);if(url.origin!==location.origin)return;
 const route=routeMap[url.pathname];if(route&&route.page!=='bouncy-buttons')html(route.source).catch(()=>{});
},{passive:true});
window.addEventListener('scroll',()=>scrolls.set(currentKey,scrollY),{passive:true});
window.addEventListener('popstate',()=>{
 const url=clean(location.href);
 if(url.pathname+url.search!==currentRoute){navigate(url,{pop:true});return;}
 const stored=history.state?.cabinKey;
 if(stored===currentKey)return;
 if(stored){
  currentKey=stored;
  const saved=scrolls.get(currentKey);
  // Fragment navigation can still be settling when history dispatches popstate.
  requestAnimationFrame(()=>{
   if(currentKey!==stored)return;
   if(saved===undefined)place(url);
   else window.scrollTo({top:saved,left:0,behavior:'instant'});
  });
 }else{
  currentKey=crypto.randomUUID();
  history.replaceState({...history.state,cabinKey:currentKey},'',location.href);
 }
});
const first=clean(location.href);
const firstRecord=resolve(first);
const canonical=document.querySelector('link[rel="canonical"]');
const blogEntryMismatch=firstRecord.page==='blog'&&canonical&&new URL(canonical.href).pathname!==first.pathname;
if(firstRecord.page!==document.body.dataset.page||blogEntryMismatch){
 navigate(first,{replace:true});
}else{
 navigate(first,{replace:true,initial:true});
}
