'use strict';
const SIZES=[16,32,48,128];
const MODES=['auto','light','dark'];
const menuId=mode=>'icon_'+mode;
let queue=Promise.resolve();
function run(fn) {queue=queue.catch(()=>{}).then(fn);return queue;}
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.error);
async function applyIcon() {
  const {iconPreference='auto',lastDetectedDark=true}=await chrome.storage.local.get(['iconPreference','lastDetectedDark']);
  const background=iconPreference==='auto'?(lastDetectedDark?'dark':'light'):iconPreference;
  await chrome.action.setIcon({path:Object.fromEntries(SIZES.map(size=>[size,`icons/star-${background}-${size}.png`]))});
}
async function ensureMenu() {
  const {iconPreference='auto'}=await chrome.storage.local.get('iconPreference');
  for(const mode of MODES) {
    try {
      await chrome.contextMenus.create({id:menuId(mode),contexts:['action'],type:'radio',
        title:chrome.i18n.getMessage('icon'+mode[0].toUpperCase()+mode.slice(1)),
        checked:mode===iconPreference});
    } catch(error) {
      // Preserve existing entries on extension update, only sync selection.
      if(!String(error).includes('duplicate'))console.warn('Context menu',error);
    }
  }
  await chrome.contextMenus.update(menuId(MODES.includes(iconPreference)?iconPreference:'auto'),{checked:true});
}
chrome.contextMenus.onClicked.addListener(info=>{
  const mode=MODES.find(m=>menuId(m)===info.menuItemId);
  if(mode)run(async()=>{await chrome.storage.local.set({iconPreference:mode});await applyIcon();}).catch(console.error);
});
chrome.runtime.onMessage.addListener(message=>{
  if(message?.type==='colorScheme'&&typeof message.dark==='boolean') {
    run(async()=>{
      const state=await chrome.storage.local.get(['lastDetectedDark','iconPreference']);
      if(state.lastDetectedDark!==message.dark)await chrome.storage.local.set({lastDetectedDark:message.dark});
      if((state.iconPreference||'auto')==='auto')await applyIcon();
    }).catch(console.error);
  }
});
chrome.runtime.onInstalled.addListener(()=>run(async()=>{await ensureMenu();await applyIcon();}).catch(console.error));
chrome.runtime.onStartup.addListener(()=>run(async()=>{await ensureMenu();await applyIcon();}).catch(console.error));
