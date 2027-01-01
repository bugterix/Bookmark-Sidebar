'use strict';
const $ = id => document.getElementById(id);
const tree = $('tree'), menu = $('context-menu'), dialog = $('edit-dialog');
const t = (key, value) => chrome.i18n.getMessage(key, value === undefined ? undefined : [String(value)]) || key;
const media = matchMedia('(prefers-color-scheme: dark)');
const expanded = new Set();
let restoring = true, saveTimer, refreshTimer, menuFocus = null;
let protectedIds = new Set();
const folderSVG = `<svg class="folder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3z"/></svg>`;

function applyAppearance() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  chrome.runtime.sendMessage({type:'colorScheme', dark:media.matches}).catch(()=>{});
}
media.addEventListener('change', applyAppearance);

async function applyPlatform() {
  try {
    const {os} = await chrome.runtime.getPlatformInfo();
    document.documentElement.dataset.platform = ['mac','win','linux','cros'].includes(os) ? os : 'generic';
  } catch { document.documentElement.dataset.platform = 'generic'; }
}
function visibleRows() { return [...tree.querySelectorAll('.item')].filter(row => row.getClientRects().length); }
function moveFocus(row, offset) {
  const rows = visibleRows(), index = rows.indexOf(row);
  rows[Math.max(0, Math.min(rows.length-1, index+offset))]?.focus();
}
function saveState() {
  if (restoring) return Promise.resolve();
  return chrome.storage.local.set({expandedFolders:[...expanded],scrollPosition:window.scrollY})
    .catch(error=>console.warn('Unable to save sidebar state',error));
}
function scheduleSave() {
  if (restoring) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveState, 250);
}
function safeUrl(url) {
  try { const parsed = new URL(url); return ['http:','https:','ftp:','file:','chrome:','chrome-extension:','about:'].includes(parsed.protocol); }
  catch { return false; }
}
function requireUrl(url) {
  if (!safeUrl(url)) throw new Error('This bookmark URL cannot be opened by an extension.');
  return url;
}
async function act(action) {
  try { await action(); }
  catch(error) { console.error(error); alert(t('actionError') + (error.message||String(error))); }
}
function renderNode(node, depth) {
  const wrapper = document.createElement('div');
  const row = document.createElement('div');
  row.className='item'; row.style.setProperty('--depth',depth);
  row.tabIndex=0; row.setAttribute('role','treeitem'); row.dataset.id=node.id;
  const arrow=document.createElement('span'); arrow.className='chevron';row.append(arrow);
  const folder=Array.isArray(node.children);
  let children;
  const toggle = (force) => {
    if (!folder) return;
    const open=force===undefined ? !expanded.has(node.id) : force;
    if (open) expanded.add(node.id); else expanded.delete(node.id);
    children.hidden=!open; arrow.textContent=open?'▾':'▸';
    row.setAttribute('aria-expanded',String(open)); scheduleSave();
  };
  if (folder) {
    const open=expanded.has(node.id);arrow.textContent=open?'▾':'▸';
    row.setAttribute('aria-expanded',String(open));
    row.insertAdjacentHTML('beforeend',folderSVG);
    const name=document.createElement('span');name.className='name';name.textContent=node.title||t('bookmarks');row.append(name);
    children=document.createElement('div');children.className='children';children.setAttribute('role','group');children.hidden=!open;
    for (const child of node.children) children.append(renderNode(child,depth+1));
    wrapper.append(row,children);
    row.addEventListener('click',()=>toggle());
  } else {
    const img=document.createElement('img');img.className='icon';img.alt='';img.loading='lazy';
    img.src=chrome.runtime.getURL('_favicon/?pageUrl='+encodeURIComponent(node.url||'')+'&size=16');
    img.addEventListener('error',()=>{img.style.visibility='hidden';},{once:true});row.append(img);
    const name=document.createElement('span');name.className='name';name.textContent=node.title||node.url||'';
    row.title=node.url||'';row.append(name);wrapper.append(row);
    row.addEventListener('click',()=>act(()=>chrome.tabs.update({url:requireUrl(node.url)})));
  }
  row.addEventListener('keydown',event=>{
    if (event.key==='ArrowDown'||event.key==='ArrowUp') {
      event.preventDefault();moveFocus(row,event.key==='ArrowDown'?1:-1);
    } else if (event.key==='Home'||event.key==='End') {
      event.preventDefault();const rows=visibleRows();rows[event.key==='Home'?0:rows.length-1]?.focus();
    } else if (event.key==='ArrowRight'&&folder) {
      event.preventDefault();if (!expanded.has(node.id))toggle(true);else children.querySelector('.item')?.focus();
    } else if (event.key==='ArrowLeft') {
      event.preventDefault();if (folder&&expanded.has(node.id))toggle(false);
      else row.parentElement?.parentElement?.previousElementSibling?.focus();
    } else if (event.key==='Enter'||event.key===' ') {
      event.preventDefault();if(folder)toggle();else act(()=>chrome.tabs.update({url:requireUrl(node.url)}));
    } else if (event.key==='F10'&&event.shiftKey) {
      event.preventDefault();const r=row.getBoundingClientRect();showContextMenu(r.left+20,r.top+14,node,row);
    }
  });
  row.addEventListener('contextmenu',event=>{
    event.preventDefault();showContextMenu(event.clientX,event.clientY,node,row);
  });
  return wrapper;
}
async function refresh() {
  try {
    const roots=await chrome.bookmarks.getTree();
    protectedIds=new Set();
    const nodes=[];
    for (const root of roots) {
      protectedIds.add(root.id);
      for (const child of root.children||[]) {
        // Chrome's permanent root folders cannot be renamed or removed.
        protectedIds.add(child.id);
        nodes.push(renderNode(child,0));
      }
    }
    if (!nodes.length) {const empty=document.createElement('div');empty.className='empty';empty.textContent=t('empty');nodes.push(empty);}
    const focused=document.activeElement?.dataset?.id;
    tree.replaceChildren(...nodes);
    if (focused) [...tree.querySelectorAll('.item')].find(r=>r.dataset.id===focused)?.focus({preventScroll:true});
  } catch(error) {console.error(error);tree.textContent=t('loadError');}
}
async function initialize() {
  $('edit-cancel').textContent=t('cancel');$('edit-save').textContent=t('save');
  $('edit-name-label').textContent=t('name');tree.setAttribute('aria-label',t('bookmarks'));
  applyAppearance();await applyPlatform();
  let scroll=0;
  try {
    const state=await chrome.storage.local.get(['expandedFolders','scrollPosition']);
    for(const id of state.expandedFolders||[])expanded.add(id);
    scroll=Number(state.scrollPosition)||0;
  } catch(error) {console.warn('Unable to restore sidebar state',error);}
  await refresh();
  requestAnimationFrame(()=>requestAnimationFrame(()=>{window.scrollTo(0,scroll);restoring=false;}));
}
window.addEventListener('scroll',scheduleSave,{passive:true});
window.addEventListener('pagehide',()=>{clearTimeout(saveTimer);void saveState();});
for (const name of ['onCreated','onRemoved','onChanged','onMoved','onChildrenReordered','onImportEnded']) {
  chrome.bookmarks[name]?.addListener(()=>{
    clearTimeout(refreshTimer);
    refreshTimer=setTimeout(async()=>{
      const position=window.scrollY;await refresh();window.scrollTo(0,position);
    },120);
  });
}

function closeMenu(restoreFocus=false) {
  menu.hidden=true;menu.replaceChildren();
  if (restoreFocus&&menuFocus?.isConnected)menuFocus.focus({preventScroll:true});
  menuFocus=null;
}
function menuItem(label,action,disabled=false) {
  const button=document.createElement('button');button.type='button';button.className='menu-entry';
  button.setAttribute('role','menuitem');button.textContent=label;button.disabled=disabled;
  button.addEventListener('click',()=>{closeMenu();act(action);});menu.append(button);
}
function separator() {const div=document.createElement('div');div.className='menu-separator';div.setAttribute('role','separator');menu.append(div);}
async function openAll(node,where) {
  const roots=await chrome.bookmarks.getSubTree(node.id),urls=[];
  function visit(item) {if(item.url){if(safeUrl(item.url))urls.push(item.url);}else for(const child of item.children||[])visit(child);}
  if(roots[0])visit(roots[0]);
  if(!urls.length)return;
  if(where==='window')await chrome.windows.create({url:urls});
  else for(const url of urls)await chrome.tabs.create({url,active:false});
}
function editBookmark(node) {
  const folder=!node.url;
  $('edit-heading').textContent=folder?t('renameFolder'):t('editBookmark');
  $('edit-name').value=node.title||'';$('edit-url').value=node.url||'';
  $('edit-url-label').hidden=folder;$('edit-url').required=!folder;
  dialog.dataset.bookmarkId=node.id;dialog.dataset.isFolder=String(folder);
  dialog.showModal();$('edit-name').focus();$('edit-name').select();
}
$('edit-cancel').addEventListener('click',()=>dialog.close());
$('edit-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const title=$('edit-name').value.trim();if(!title)return;
  const changes={title};
  if(dialog.dataset.isFolder==='false'){
    if(!$('edit-url').reportValidity())return;
    changes.url=$('edit-url').value.trim();
  }
  try {await chrome.bookmarks.update(dialog.dataset.bookmarkId,changes);dialog.close();}
  catch(error){alert(t('saveError')+(error.message||String(error)));}
});
async function removeBookmark(node) {
  const folder=!node.url;
  if(!confirm(folder?t('confirmFolder',node.title):t('confirmBookmark',node.title||node.url)))return;
  if(folder)await chrome.bookmarks.removeTree(node.id);
  else await chrome.bookmarks.remove(node.id);
}
function showContextMenu(x,y,node,row) {
  closeMenu();menuFocus=row;
  const folder=!node.url;
  const locked=protectedIds.has(node.id)||Boolean(node.unmodifiable);
  if(folder){
    menuItem(t('openAllTabs'),()=>openAll(node,'tabs'));
    menuItem(t('openAllWindow'),()=>openAll(node,'window'));
  } else {
    menuItem(t('open'),()=>chrome.tabs.update({url:requireUrl(node.url)}));
    menuItem(t('openTab'),()=>chrome.tabs.create({url:requireUrl(node.url),active:false}));
    menuItem(t('openWindow'),()=>chrome.windows.create({url:requireUrl(node.url)}));
  }
  separator();
  menuItem(folder?t('rename'):t('edit'),()=>editBookmark(node),locked);
  if(!folder)menuItem(t('copyLink'),()=>navigator.clipboard.writeText(node.url));
  separator();menuItem(t('delete'),()=>removeBookmark(node),locked);
  menu.hidden=false;menu.style.left='0px';menu.style.top='0px';
  const rect=menu.getBoundingClientRect();
  menu.style.left=Math.max(6,Math.min(x,innerWidth-rect.width-6))+'px';
  menu.style.top=Math.max(6,Math.min(y,innerHeight-rect.height-6))+'px';
  menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
}
document.addEventListener('pointerdown',event=>{if(!menu.hidden&&!menu.contains(event.target))closeMenu();});
document.addEventListener('keydown',event=>{
  if(menu.hidden)return;
  if(event.key==='Escape'){event.preventDefault();closeMenu(true);return;}
  const buttons=[...menu.querySelectorAll('button:not(:disabled)')];
  const index=buttons.indexOf(document.activeElement);
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
  } else if(event.key==='Home'||event.key==='End') {
    event.preventDefault();buttons[event.key==='Home'?0:buttons.length-1]?.focus();
  }
});
window.addEventListener('blur',()=>closeMenu());
document.addEventListener('scroll',()=>{if(!menu.hidden)closeMenu();},true);
initialize();
