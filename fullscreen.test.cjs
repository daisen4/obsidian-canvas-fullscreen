// 全データは合成値。実額ではない。書き戻さないこと。
const {test,before,after,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const sourcePath=process.env.FULLSCREEN_PLUGIN_MAIN ? path.resolve(process.env.FULLSCREEN_PLUGIN_MAIN) : path.join(__dirname,'main.js');
const source=fs.readFileSync(sourcePath,'utf8');
const stylesheetPath=path.join(path.dirname(sourcePath),'styles.css');
let browser,page;
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined});});
after(async()=>{await browser?.close();});
beforeEach(async()=>{
 await page?.close();page=await browser.newPage({viewport:{width:1100,height:800}});
 await page.setContent('<style>#pane{width:360px;height:400px}.fixture-pane{background:#eee}#pane:fullscreen{width:100%;height:100%}</style><aside id="other">合成の別ペイン</aside><div id="pane" class="fixture-pane"><button id="all">全体</button><button id="selection">選択</button><button id="exit">終了</button></div>');
 await page.addStyleTag({content:fs.readFileSync(stylesheetPath,'utf8')});
 await page.evaluate(src=>{
  const module={exports:{}};new Function('module','require',src)(module,()=>({Plugin:class{async loadData(){return {displayMode:'fullscreen'}}async saveData(data){this.saved=data}addSettingTab(tab){this.settingTab=tab}},Notice:class{constructor(message){window.notices?.push(message)}},PluginSettingTab:class{constructor(app,plugin){this.app=app;this.plugin=plugin;this.containerEl=document.createElement('div')}},Setting:class{constructor(el){this.el=el.appendChild(document.createElement('div'))}setName(name){this.el.setAttribute('aria-label',name);return this}setDesc(){return this}addDropdown(fn){const select=this.el.appendChild(document.createElement('select'));const api={addOption:(value,label)=>{select.add(new Option(label,value));return api},setValue:value=>{select.value=value;return api},onChange:cb=>{select.onchange=()=>cb(select.value);return api}};fn(api);return this}},setIcon:(el,name)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('svg-icon',name);el.replaceChildren(svg);}}));
  window.PluginClass=module.exports;window.notices=[];window.boxes=[{minX:0,minY:0,maxX:400,maxY:300},{minX:600,minY:400,maxX:900,maxY:700}];
  window.canvas={x:23,y:-41,zoom:-.5,selection:new Set(),nodes:new Map(),fits:[],onResize(){this.size=[pane.clientWidth,pane.clientHeight];this.canvasRect={width:pane.clientWidth,height:pane.clientHeight}},zoomToBbox(b){this.fits.push(b);this.x=(b.minX+b.maxX)/2;this.y=(b.minY+b.maxY)/2;this.zoom=-1;},setViewport(x,y,z){Object.assign(this,{x,y,zoom:z})}};
  boxes.forEach((b,i)=>canvas.nodes.set(String(i),{getBBox:()=>b}));canvas.selection.add(canvas.nodes.get('0'));
  window.controller=new module.exports.FullscreenController({canvas,containerEl:pane},m=>notices.push(m));
  all.onclick=()=>controller.enter('all');selection.onclick=()=>controller.enter('selection');exit.onclick=()=>controller.exit();
 },source);
});
const state=()=>page.evaluate(()=>({fullscreen:document.fullscreenElement?.id||null,x:canvas.x,y:canvas.y,zoom:canvas.zoom,fits:canvas.fits,size:canvas.size,notices}));
async function waitFull(){await page.waitForFunction(()=>document.fullscreenElement===pane&&canvas.fits.length>0);}
async function waitExit(){await page.waitForFunction(()=>!document.fullscreenElement&&canvas.x===23&&canvas.y===-41&&canvas.zoom===-.5,null,{timeout:3000});}
test('FR-001 全体の外接矩形を実Fullscreen API後の領域へフィットする',async()=>{await page.click('#all');await waitFull();const s=await state();assert.equal(s.fullscreen,'pane');assert.deepEqual(s.fits,[{minX:0,minY:0,maxX:900,maxY:700}]);assert.ok(s.size[0]>360);assert.deepEqual(await page.evaluate(()=>[...document.body.children].map(e=>e.id)),['other','pane']);});
test('FR-002 単一枠と複数選択の外接矩形を使う',async()=>{await page.click('#selection');await waitFull();assert.deepEqual((await state()).fits[0],{minX:0,minY:0,maxX:400,maxY:300});await page.click('#exit');await waitExit();await page.evaluate(()=>canvas.selection.add(canvas.nodes.get('1')));await page.click('#selection');await page.waitForFunction(()=>canvas.fits.length===2);assert.deepEqual((await state()).fits[1],{minX:0,minY:0,maxX:900,maxY:700});});
test('FR-003 終了ボタンで座標・ズーム・DOM順序を復元する',async()=>{await page.click('#all');await waitFull();await page.click('#exit');await waitExit();assert.equal((await state()).fullscreen,null);assert.deepEqual(await page.evaluate(()=>[...document.body.children].map(e=>e.id)),['other','pane']);});
test('FR-003 OS側の解除イベントでも座標を復元する',async()=>{await page.click('#all');await waitFull();await page.evaluate(()=>document.exitFullscreen());await waitExit();assert.equal((await state()).zoom,-.5);});
test('FR-002・004 未選択と空Canvasは全画面に入らず通知する',async()=>{await page.evaluate(()=>canvas.selection.clear());await page.click('#selection');assert.match((await state()).notices[0],/Select a group or card/);await page.evaluate(()=>canvas.nodes.clear());await page.click('#all');const s=await state();assert.equal(s.fullscreen,null);assert.equal(s.fits.length,0);assert.match(s.notices[1],/empty Canvas/);});
test('FR-004 非有限・逆転した矩形を拒否し、ゼロ幅の境界は安全に扱う',async()=>{for(const b of [{minX:NaN,minY:0,maxX:4,maxY:3},{minX:8,minY:0,maxX:4,maxY:3}]){await page.evaluate(b=>{canvas.selection=new Set([{getBBox:()=>b}])},b);await page.click('#selection');assert.equal((await state()).fullscreen,null);}await page.evaluate(()=>canvas.selection=new Set([{getBBox:()=>({minX:5,minY:5,maxX:5,maxY:5})}]));await page.click('#selection');await waitFull();const b=(await state()).fits[0];assert.ok(b.maxX>b.minX&&b.maxY>b.minY);});
test('FR-004 API非対応と要求拒否でも通常表示を保つ',async()=>{await page.evaluate(()=>pane.requestFullscreen=undefined);await page.click('#all');assert.match((await state()).notices[0],/not supported/);await page.evaluate(()=>pane.requestFullscreen=()=>Promise.reject(new Error('合成の拒否')));await page.click('#all');await page.waitForFunction(()=>notices.length===2);const s=await state();assert.equal(s.fullscreen,null);assert.equal(s.x,23);assert.equal(s.fits.length,0);});
test('FR-004 再入でスナップショットを上書きしない',async()=>{await page.click('#all');await waitFull();await page.click('#selection');assert.equal((await state()).fits.length,1);await page.click('#exit');await waitExit();});
test('FR-004 他要素の全画面は奪わない',async()=>{await page.evaluate(async()=>{other.appendChild(document.createElement('button')).onclick=()=>other.requestFullscreen()});await page.click('#other button');await page.waitForFunction(()=>document.fullscreenElement===other);await page.evaluate(()=>controller.enter('all'));assert.equal(await page.evaluate(()=>document.fullscreenElement.id),'other');assert.equal((await state()).fits.length,0);});
test('FR-004 解除後の再入と破棄で全画面・座標を片付ける',async()=>{await page.click('#all');await waitFull();await page.evaluate(()=>controller.dispose());await waitExit();await page.click('#all');assert.equal((await state()).fullscreen,null);});

test('FR-001・002・004 ボタンは重複せず選択を保持し、アンロードでUIを撤去する',async()=>{
 await page.evaluate(async()=>{
  pane.appendChild(document.createElement('div')).className='canvas-controls';
  const menu=pane.appendChild(document.createElement('div'));menu.className='canvas-menu';menu.innerHTML='<button class="clickable-icon"><svg class="zoom-to-selection"></svg></button>';
  pane.addEventListener('pointerdown',()=>canvas.selection.clear());
  window.plugin=new PluginClass();
  const view={canvas,containerEl:pane};
  plugin.app={workspace:{getLeavesOfType:()=>[{view}],on:()=>null,onLayoutReady:f=>f()}};
  plugin.registerEvent=()=>{};await plugin.onload();plugin.refresh();
 });
 // 同じviewを再走査してもボタン群を重複させない。
 assert.equal(await page.locator('.canvas-fullscreen-trial').count(),1);
 await page.getByRole('button',{name:'Fullscreen selection',exact:true}).click();
 await waitFull();assert.equal(await page.evaluate(()=>canvas.selection.size),1);
 await page.evaluate(()=>plugin.onunload());await waitExit();
 assert.equal(await page.locator('.canvas-fullscreen-trial').count(),0);
});

test('FR-002 小さい選択も100%を超えて画面の大きさに合わせる',async()=>{await page.click('#selection');await waitFull();const s=await state();const expected=Math.log2(Math.min(s.size[0]/440,s.size[1]/330));assert.ok(s.zoom>0);assert.ok(Math.abs(s.zoom-expected)<1e-8);assert.equal(s.x,200);assert.equal(s.y,150);});

test('FR-003・004 解除拒否後に破棄されても後の解除で元の位置へ戻す',async()=>{
 await page.click('#all');await waitFull();
 await page.evaluate(async()=>{window.nativeExit=document.exitFullscreen.bind(document);document.exitFullscreen=()=>Promise.reject(new Error('合成の解除拒否'));await controller.dispose();});
 assert.equal((await state()).fullscreen,'pane');
 await page.evaluate(async()=>{document.exitFullscreen=nativeExit;return nativeExit()});
 await waitExit();assert.equal((await state()).x,23);
});
test('FR-004 フィットAPI例外を捕捉して全画面を解除し元の座標へ戻す',async()=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.evaluate(()=>canvas.zoomToBbox=()=>{throw new Error('合成の内部API例外')});
 await page.click('#all');await waitExit();await page.waitForTimeout(100);
 assert.equal((await state()).fullscreen,null);assert.equal(errors.length,0);assert.ok((await state()).notices.length>0);
});
test('FR-004 復元APIが失敗しても拒否を未処理にせず通知してセッションを解放する',async()=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.click('#all');await waitFull();
 await page.evaluate(()=>canvas.setViewport=()=>{throw new Error('合成の復元API例外')});
 await page.click('#exit');await page.waitForFunction(()=>!document.fullscreenElement);await page.waitForTimeout(150);
 assert.equal(errors.length,0);assert.equal(await page.evaluate(()=>controller.session),null);assert.ok((await state()).notices.some(m=>m.includes('restore')));
});

test('FR-004 layout-ready前に無効化してもUIが復活せず再有効化で重複しない',async()=>{
 const result=await page.evaluate(async()=>{
  pane.appendChild(document.createElement('div')).className='canvas-controls';
  const view={canvas,containerEl:pane};let ready;
  const workspace={getLeavesOfType:()=>[{view}],on:()=>null,onLayoutReady:f=>{ready=f}};
  const make=()=>{const p=new PluginClass();p.app={workspace};p.registerEvent=()=>{};return p};
  const initialStyles=document.head.querySelectorAll('style').length;
  const first=make();await first.onload();first.onunload();ready();
  const afterDisabled={groups:document.querySelectorAll('.canvas-fullscreen-trial').length,entries:first.entries.size,styles:document.head.querySelectorAll('style').length-initialStyles};
  const second=make();await second.onload();ready();
  const afterEnabled={groups:document.querySelectorAll('.canvas-fullscreen-trial').length,entries:second.entries.size};second.onunload();
  return {afterDisabled,afterEnabled};
 });
 assert.deepEqual(result.afterDisabled,{groups:0,entries:0,styles:0});assert.deepEqual(result.afterEnabled,{groups:1,entries:1});
});
test('FR-004 別ペインの全画面スタイルへ干渉せずCanvasだけに適用する',async()=>{
 await page.evaluate(async()=>{
  pane.appendChild(document.createElement('div')).className='canvas-controls';
  const otherPane=document.createElement('div');otherPane.id='otherPane';otherPane.className='workspace-leaf-content fixture-other';
  const b=document.createElement('button');b.id='otherFull';b.textContent='合成の別ペイン';b.onclick=()=>otherPane.requestFullscreen();otherPane.append(b);document.body.append(otherPane);
  const st=document.createElement('style');st.textContent=':root{--background-primary:rgb(220,221,222)} .fixture-other:fullscreen{width:55vw;height:60vh;background:rgb(12,34,56)}';document.head.append(st);
 });
 const dimensions=()=>page.evaluate(async()=>{const s=getComputedStyle(otherPane);return {width:s.width,height:s.height,background:s.backgroundColor}});
 await page.click('#otherFull');await page.waitForFunction(()=>document.fullscreenElement===otherPane);const before=await dimensions();await page.evaluate(()=>document.exitFullscreen());
 await page.evaluate(async()=>{const view={canvas,containerEl:pane};window.plugin=new PluginClass();plugin.app={workspace:{getLeavesOfType:()=>[{view}],on:()=>null,onLayoutReady:f=>f()}};plugin.registerEvent=()=>{};plugin.onload()});
 await page.click('#otherFull');await page.waitForFunction(()=>document.fullscreenElement===otherPane);assert.deepEqual(await dimensions(),before);await page.evaluate(()=>document.exitFullscreen());
 await page.getByRole('button',{name:'Fullscreen canvas',exact:true}).click();await waitFull();assert.ok((await state()).size[0]>360);await page.evaluate(()=>plugin.onunload());await waitExit();
});

test('FR-010 外部CSSだけでボタンを配置しJSはstyleを追加せず無効化でUIとactiveクラスを撤去する',async()=>{
 const before=await page.locator('style').count();
 await page.evaluate(()=>document.documentElement.style.setProperty('--background-primary','rgb(81,82,83)'));
 await page.evaluate(async()=>{
  pane.appendChild(document.createElement('div')).className='canvas-controls';
  const view={canvas,containerEl:pane};window.plugin=new PluginClass();
  plugin.app={workspace:{getLeavesOfType:()=>[{view}],on:()=>null,onLayoutReady:f=>f()}};
  plugin.registerEvent=()=>{};await plugin.onload();
 });
 assert.equal(await page.locator('style').count(),before);
 const layout=await page.locator('.canvas-fullscreen-trial button').evaluate(b=>({standard:b.classList.contains('canvas-control-item'),text:b.textContent,icons:b.querySelectorAll('svg').length}));
 assert.deepEqual(layout,{standard:true,text:'',icons:1});
 await page.getByRole('button',{name:'Fullscreen canvas',exact:true}).click();await waitFull();
 assert.equal(await page.evaluate(()=>pane.classList.contains('canvas-fullscreen-trial-active')),true);
 assert.equal(await page.evaluate(()=>getComputedStyle(pane).backgroundColor),'rgb(81, 82, 83)');
 await page.evaluate(()=>plugin.onunload());await waitExit();
 assert.equal(await page.locator('.canvas-fullscreen-trial').count(),0);
 assert.equal(await page.evaluate(()=>pane.classList.contains('canvas-fullscreen-trial-active')),false);
 assert.equal(await page.locator('style').count(),before);
});

test('FR-010 対象Canvasを閉じると全画面・UI・activeクラスを片付けCSS資産を変更しない',async()=>{
 const before=await page.locator('style').count();
 await page.evaluate(async()=>{
  pane.appendChild(document.createElement('div')).className='canvas-controls';
  const view={canvas,containerEl:pane};window.plugin=new PluginClass();window.liveCanvas=true;
  plugin.app={workspace:{getLeavesOfType:()=>liveCanvas?[{view}]:[],on:()=>null,onLayoutReady:f=>f()}};
  plugin.registerEvent=()=>{};await plugin.onload();
 });
 await page.getByRole('button',{name:'Fullscreen canvas',exact:true}).click();await waitFull();
 await page.evaluate(async()=>{liveCanvas=false;plugin.refresh()});await waitExit();
 assert.equal(await page.locator('.canvas-fullscreen-trial').count(),0);
 assert.equal(await page.evaluate(()=>pane.classList.contains('canvas-fullscreen-trial-active')),false);
 assert.equal(await page.evaluate(()=>plugin.entries.size),0);
 assert.equal(await page.locator('style').count(),before);
 await page.evaluate(()=>plugin.onunload());
});

async function enterNested(){
 await page.evaluate(async()=>{const child=document.createElement('section');child.id='nestedFull';const b=document.createElement('button');b.id='nestedEnter';b.textContent='合成の子要素を全画面';b.onclick=()=>child.requestFullscreen();child.append(b);pane.append(child)});
 await page.click('#all');await waitFull();await page.click('#nestedEnter');await page.waitForFunction(()=>document.fullscreenElement===nestedFull);
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
}
test('FR-003・004・011 子要素全画面で状態を失わず他要素を奪わずCanvas復帰後に終了できる',async()=>{
 await enterNested();assert.equal(await page.evaluate(()=>pane.matches(':fullscreen')),true);
 assert.equal(await page.evaluate(()=>controller.session!==null),true);
 assert.equal(await page.evaluate(()=>controller.exit()),false);assert.equal((await state()).fullscreen,'nestedFull');
 await page.evaluate(()=>document.exitFullscreen());await page.waitForFunction(()=>document.fullscreenElement===pane);
 assert.equal(await page.evaluate(()=>controller.session!==null),true);
 await page.click('#exit');await waitExit();assert.equal(await page.evaluate(()=>controller.session),null);
});
test('FR-004・011 子要素中の破棄は他要素を閉じずCanvasが戻った後に自身だけ解除し復元する',async()=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await enterNested();await page.evaluate(()=>controller.dispose());
 assert.equal((await state()).fullscreen,'nestedFull');assert.equal(await page.evaluate(()=>controller.session!==null),true);
 await page.evaluate(()=>document.exitFullscreen());await waitExit();
 assert.equal(await page.evaluate(()=>controller.session),null);assert.deepEqual(errors,[]);
});
test('FR-003・011 入れ子を含む全解除でも元座標の復元は1回だけ行う',async()=>{
 await page.evaluate(async()=>{window.restoreCount=0;const set=canvas.setViewport;canvas.setViewport=function(x,y,z){if(x===23&&y===-41&&z===-.5)restoreCount++;set.call(this,x,y,z)}});
 await enterNested();
 await page.evaluate(async()=>{while(document.fullscreenElement)await document.exitFullscreen()});await waitExit();
 assert.equal(await page.evaluate(()=>restoreCount),1);assert.equal(await page.evaluate(()=>controller.session),null);
});
test('FR-001 大きい対象も幅高さ1.1倍の余白倍率と中心へ合わせる',async()=>{
 await page.evaluate(async()=>{canvas.nodes.clear();canvas.nodes.set('large',{getBBox:()=>({minX:-1000,minY:-500,maxX:3000,maxY:2500})})});
 await page.click('#all');await waitFull();const s=await state();const expected=Math.log2(Math.min(s.size[0]/4400,s.size[1]/3300));
 assert.ok(expected<0);assert.ok(Math.abs(s.zoom-expected)<1e-8);assert.equal(s.x,1000);assert.equal(s.y,1000);
 await page.click('#exit');await waitExit();
});
test('FR-004 ゼロ・負・非有限の表示領域は通知して安全に解除する',async()=>{
 for(const width of [0,-10,NaN]){
  await page.evaluate(w=>{canvas.onResize=function(){this.size=[pane.clientWidth,pane.clientHeight];this.canvasRect={width:w,height:this.size[1]}}},width);
  const previous=(await state()).notices.length;
  await page.click('#all');
  // Fullscreen要求前の通常状態を、異常終了完了と誤認しない。各入力の新しい通知とセッション解放を待つ。
  await page.waitForFunction(n=>notices.length>n&&!controller.session&&!document.fullscreenElement,previous);
  await waitExit();const s=await state();assert.equal(s.fullscreen,null);assert.equal(s.notices.length,previous+1);assert.match(s.notices[previous],/Canvas display/);
 }
});

test('FR-004・013 内部APIの日本語例外は露出せず英語の互換性通知にする',async()=>{
 await page.evaluate(()=>canvas.selection=new Set([{getBBox(){throw new Error('合成の内部詳細')}}]));
 await page.click('#selection');const s=await state();assert.equal(s.fullscreen,null);assert.deepEqual(s.notices,['The Canvas display API is not supported.']);
});
test('FR-013 公開コードの画面文言は英語でコメントの日本語は許容する',()=>{
 const executable=source.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');assert.doesNotMatch(executable,/[\u3040-\u30ff\u3400-\u9fff]/);
});


// 選択時ツールバーは実アプリと同じbutton＋zoom-to-selection SVGで合成する。
async function setupIconPlugin({menu=true,selected=true}={}){
 await page.evaluate(async({menu,selected})=>{
  pane.appendChild(document.createElement('div')).className='canvas-controls';
  window.renderMenu=()=>{let el=pane.querySelector('.canvas-menu');if(!el){el=document.createElement('div');el.className='canvas-menu';pane.append(el)}el.innerHTML='<button id="nativeZoom" class="clickable-icon" aria-label="Zoom to selection"><svg class="svg-icon zoom-to-selection"></svg></button><button id="nativeOther" class="clickable-icon">Other</button>';el.querySelector('#nativeZoom').onclick=()=>canvas.zoomToBbox({minX:1,minY:2,maxX:3,maxY:4});return el};
  if(menu)renderMenu();if(!selected)canvas.selection.clear();
  pane.addEventListener('pointerdown',()=>canvas.selection.clear());
  const view={canvas,containerEl:pane};window.plugin=new PluginClass();
  plugin.app={workspace:{getLeavesOfType:()=>[{view}],on:()=>null,onLayoutReady:f=>f()}};plugin.registerEvent=()=>{};await plugin.onload();
 },{menu,selected});
}
test('FR-014 固定部は全体アイコンのみで選択は標準ズーム直後、終了UIと表示文字なし',async()=>{
 await setupIconPlugin();
 assert.equal(await page.locator('.canvas-controls button').count(),1);
 assert.equal(await page.locator('.canvas-controls').getByRole('button',{name:'Fullscreen selection',exact:true}).count(),0);
 const allButton=page.getByRole('button',{name:'Fullscreen canvas',exact:true});
 assert.equal(await allButton.textContent(),'');assert.equal(await allButton.locator('svg').count(),1);
 const selectionButton=page.getByRole('button',{name:'Fullscreen selection',exact:true});
 assert.equal(await selectionButton.textContent(),'');assert.equal(await selectionButton.locator('svg').count(),1);
 assert.equal(await allButton.locator('svg.expand').count(),1);
 assert.equal(await selectionButton.locator('svg.expand').count(),1);
 assert.deepEqual(await selectionButton.evaluate(b=>({previous:b.previousElementSibling.id,next:b.nextElementSibling.id,standard:b.classList.contains('clickable-icon')})),{previous:'nativeZoom',next:'nativeOther',standard:true});
 assert.equal(await page.getByRole('button',{name:/Exit fullscreen/}).count(),0);
 await page.click('#nativeZoom');assert.deepEqual((await state()).fits,[{minX:1,minY:2,maxX:3,maxY:4}]);
});
test('FR-002・003・014 選択アイコンは複数選択を保持して実全画面へ入り標準解除で復元する',async()=>{
 await setupIconPlugin();await page.evaluate(()=>canvas.selection.add(canvas.nodes.get('1')));
 await page.getByRole('button',{name:'Fullscreen selection',exact:true}).click();await waitFull();
 assert.equal(await page.evaluate(()=>canvas.selection.size),2);assert.deepEqual((await state()).fits[0],{minX:0,minY:0,maxX:900,maxY:700});
 await page.evaluate(()=>document.exitFullscreen());await waitExit();
});
test('FR-014 遅延生成・標準メニュー再描画・置換で重複せずズームの直後へ再配置する',async()=>{
 await setupIconPlugin({menu:false});assert.equal(await page.getByRole('button',{name:'Fullscreen selection',exact:true}).count(),0);
 for(const replace of [false,false,true]){
  await page.evaluate(replace=>{if(replace)pane.querySelector('.canvas-menu')?.remove();renderMenu()},replace);
  const button=page.getByRole('button',{name:'Fullscreen selection',exact:true});await button.waitFor();
  assert.equal(await button.count(),1);assert.equal(await button.evaluate(b=>b.previousElementSibling.id),'nativeZoom');
 }
});
test('FR-014 選択解除と未知のズームアイコンでは選択アイコンを追加しない',async()=>{
 await setupIconPlugin({selected:false});assert.equal(await page.getByRole('button',{name:'Fullscreen selection',exact:true}).count(),0);
 await page.evaluate(async()=>{canvas.selection.add(canvas.nodes.get('0'));renderMenu()});await page.getByRole('button',{name:'Fullscreen selection',exact:true}).waitFor();
 await page.evaluate(async()=>{canvas.selection.clear();renderMenu()});await page.waitForFunction(()=>!pane.querySelector('.canvas-fullscreen-selection'));
 assert.equal(await page.getByRole('button',{name:'Fullscreen selection',exact:true}).count(),0);
 await page.evaluate(async()=>{canvas.selection.add(canvas.nodes.get('0'));pane.querySelector('.canvas-menu').innerHTML='<button><svg class="unknown-icon"></svg></button>'});
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
 assert.equal(await page.getByRole('button',{name:'Fullscreen selection',exact:true}).count(),0);
});
test('FR-004・014 アンロード後のメニュー再描画ではUIが復活せず既存ボタンを保持する',async()=>{
 await setupIconPlugin();await page.evaluate(()=>plugin.onunload());
 assert.equal(await page.locator('.canvas-fullscreen-trial,.canvas-fullscreen-selection').count(),0);
 await page.evaluate(()=>renderMenu());await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
 assert.equal(await page.getByRole('button',{name:/Fullscreen/}).count(),0);
 assert.equal(await page.locator('#nativeZoom').count(),1);
});
test('FR-014 別Canvasのメニューへ追加せず参照先変更時も古い選択UIを残さない',async()=>{
 await setupIconPlugin();
 await page.evaluate(async()=>{const otherMenu=document.createElement('div');otherMenu.className='canvas-menu';otherMenu.id='otherMenu';otherMenu.innerHTML='<button><svg class="zoom-to-selection"></svg></button>';other.append(otherMenu)});
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
 assert.equal(await page.locator('#otherMenu .canvas-fullscreen-selection').count(),0);
 await page.evaluate(async()=>{pane.querySelector('#nativeZoom').remove()});
 await page.waitForFunction(()=>!pane.querySelector('.canvas-fullscreen-selection'));
 assert.equal(await page.getByRole('button',{name:'Fullscreen selection',exact:true}).count(),0);
});

// 色は合成テーマ。実アプリのCSS全体をコピーせず、標準クラスの使い分けを検証する。
test('FR-014 固定ボタンの色・背景・ホバー・テーマ追随はCanvas標準と一致する',async()=>{
 await page.addStyleTag({content:`:root{--background-primary:rgb(30,31,32);--text-muted:rgb(170,171,172);--text-normal:rgb(220,221,222);--interactive-hover:rgb(60,61,62)}
 .clickable-icon{color:rgb(240,240,240);background:rgb(90,90,90)}
 .clickable-icon svg{opacity:var(--icon-opacity,.85)}
 .clickable-icon:hover svg{opacity:var(--icon-opacity-hover,.8)}
 .canvas-control-item{color:var(--text-muted);background:var(--background-primary);border-radius:0}
 .canvas-control-item:hover{color:var(--text-normal);background:var(--interactive-hover)}
 button:not(.clickable-icon){color:rgb(218,218,218);background:rgb(51,51,51)}`});
 await setupIconPlugin();
 await page.evaluate(async()=>{const b=document.createElement('div');b.id='nativeControl';b.className='canvas-control-item';b.textContent='合成の標準ボタン';b.append(document.createElementNS('http://www.w3.org/2000/svg','svg'));pane.querySelector('.canvas-controls').append(b)});
 const added=page.getByRole('button',{name:'Fullscreen canvas',exact:true});
 const style=locator=>locator.evaluate(b=>{const s=getComputedStyle(b);return {color:s.color,background:s.backgroundColor,radius:s.borderRadius,iconOpacity:getComputedStyle(b.querySelector('svg')).opacity}});
 const native=page.locator('#nativeControl');const normal=await style(native);
 assert.deepEqual(normal,{color:'rgb(170, 171, 172)',background:'rgb(30, 31, 32)',radius:'0px',iconOpacity:'1'});
 assert.deepEqual(await style(added),normal);
 await native.hover();const hover=await style(native);assert.equal(hover.color,'rgb(220, 221, 222)');assert.equal(hover.background,'rgb(60, 61, 62)');
 await added.hover();assert.deepEqual(await style(added),hover);
 await page.mouse.move(1090,790);
 await page.evaluate(async()=>{document.documentElement.style.setProperty('--background-primary','rgb(240,241,242)');document.documentElement.style.setProperty('--text-muted','rgb(70,71,72)')});
 assert.deepEqual(await style(added),await style(native));assert.equal((await style(added)).background,'rgb(240, 241, 242)');
 assert.equal(await added.evaluate(b=>b.classList.contains('clickable-icon')),true);
 assert.equal(await page.getByRole('button',{name:'Fullscreen selection',exact:true}).evaluate(b=>b.classList.contains('clickable-icon')),true);
});


async function setupApp(){
 await page.evaluate(async()=>{
  const host=document.createElement('section');host.className='workspace';host.id='appWorkspace';
  host.style.cssText='position:fixed;left:30px;top:40px;width:800px;height:600px';
  pane.before(host);host.append(pane);
  window.appController=new PluginClass.AppMaximizeController({canvas,containerEl:pane},m=>notices.push(m));
  all.onclick=()=>appController.enter('all');selection.onclick=()=>appController.enter('selection');exit.onclick=()=>appController.exit();
 });
}
async function waitApp(){await page.waitForFunction(()=>appController.session?.fitted&&pane.matches(':popover-open'));}
async function waitAppExit(){await page.waitForFunction(()=>!appController.session&&canvas.x===23&&canvas.y===-41&&canvas.zoom===-.5);}
test('FR-015 個人設定は未保存・不正値でapp、既存fullscreenの値だけを検証して読む',async()=>{
 const result=await page.evaluate(()=>[null,undefined,{},[],true,{displayMode:'invalid'},{displayMode:3},{displayMode:'app'},{displayMode:'fullscreen',privateField:'合成値'}].map(x=>PluginClass.normalizeSettings(x)));
 assert.deepEqual(result,[...Array(8)].map(()=>({displayMode:'app'})).concat([{displayMode:'fullscreen'}]));
});
test('FR-015 設定画面はappを初期表示し変更を保存・次回読込へ反映する',async()=>{
 await page.evaluate(async()=>{
  window.settingsPlugin=new PluginClass();settingsPlugin.app={workspace:{getLeavesOfType:()=>[],on:()=>null,onLayoutReady:f=>f()}};settingsPlugin.registerEvent=()=>{};
  settingsPlugin.loadData=async()=>null;settingsPlugin.savedValues=[];settingsPlugin.saveData=async data=>{settingsPlugin.savedValues.push(data)};
  await settingsPlugin.onload();settingsPlugin.settingTab.display();document.body.append(settingsPlugin.settingTab.containerEl);
 });
 assert.deepEqual(await page.locator('select option').evaluateAll(nodes=>nodes.map(n=>[n.value,n.textContent])),[['app','Maximize in Obsidian'],['fullscreen','Fullscreen']]);
 assert.equal(await page.locator('select').inputValue(),'app');assert.deepEqual(await page.evaluate(()=>settingsPlugin.savedValues),[]);
 await page.selectOption('select','fullscreen');await page.waitForFunction(()=>settingsPlugin.settings.displayMode==='fullscreen');
 assert.deepEqual(await page.evaluate(()=>settingsPlugin.savedValues),[{displayMode:'fullscreen'}]);
 await page.evaluate(async()=>{settingsPlugin.loadData=async()=>settingsPlugin.savedValues[0];await settingsPlugin.loadSettings()});
 assert.equal(await page.evaluate(()=>settingsPlugin.settings.displayMode),'fullscreen');
});
test('FR-015 読込・保存拒否と未知値は詳細を露出せず以前の設定を保持する',async()=>{
 const result=await page.evaluate(async()=>{
  const p=new PluginClass();p.loadData=async()=>{throw new Error('合成の非公開エラー')};await p.loadSettings();p.saveData=async()=>{throw new Error('合成の非公開エラー')};await p.setDisplayMode('fullscreen');await p.setDisplayMode('unknown');return {settings:p.settings,notices};
 });
 assert.deepEqual(result.settings,{displayMode:'app'});assert.ok(result.notices.some(x=>/load/i.test(x)));assert.ok(result.notices.some(x=>/save/i.test(x)));assert.ok(result.notices.every(x=>!x.includes('非公開')));
});
test('FR-015 連続設定保存は直列化し最後の選択を維持する',async()=>{
 const result=await page.evaluate(async()=>{
  const p=new PluginClass();p.loadData=async()=>null;await p.loadSettings();const saved=[];let inFlight=0,max=0;p.saveData=async x=>{max=Math.max(max,++inFlight);await new Promise(r=>setTimeout(r,10));saved.push(x);inFlight--};
  await Promise.all([p.setDisplayMode('fullscreen'),p.setDisplayMode('app')]);return {saved,max,settings:p.settings};
 });
 assert.equal(result.max,1);assert.deepEqual(result.saved,[{displayMode:'fullscreen'},{displayMode:'app'}]);assert.deepEqual(result.settings,{displayMode:'app'});
});
test('FR-015 読込待ちで無効化した場合は遅れて設定画面やUIを追加しない',async()=>{
 const result=await page.evaluate(async()=>{
  const p=new PluginClass();p.app={workspace:{getLeavesOfType:()=>[],on:()=>null,onLayoutReady:()=>{throw Error('遅延再生成')}}};p.registerEvent=()=>{};let finish;p.loadData=()=>new Promise(r=>{finish=r});const loading=p.onload();p.onunload();finish(null);await loading;return {tabs:!!p.settingTab,entries:p.entries.size};
 });assert.deepEqual(result,{tabs:false,entries:0});
});
test('FR-016 アプリ内最大化はOS全画面やDOM順序を変えず作業領域へ全体をフィットする',async()=>{
 await setupApp();const before=await page.evaluate(()=>[...appWorkspace.children]);await page.click('#all');await waitApp();
 assert.equal((await state()).fullscreen,null);
 assert.deepEqual(await page.locator('#pane').evaluate(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),[30,40,800,600]);
 assert.deepEqual((await state()).fits[0],{minX:0,minY:0,maxX:900,maxY:700});
 assert.equal(await page.evaluate(()=>pane.parentElement===appWorkspace),true);
 await page.keyboard.press('Escape');await waitAppExit();assert.equal(await page.evaluate(()=>pane.hasAttribute('popover')),false);
});
test('FR-016・017 選択枠・複数選択と同一アイコン終了、別対象再入拒否',async()=>{
 await setupApp();await page.evaluate(()=>canvas.selection.add(canvas.nodes.get('1')));await page.click('#selection');await waitApp();
 assert.deepEqual((await state()).fits[0],{minX:0,minY:0,maxX:900,maxY:700});
 await page.evaluate(()=>appController.enter('all'));assert.equal(await page.evaluate(()=>!!appController.session),true);
 await page.click('#selection');await waitAppExit();
});
test('FR-016 作業領域変更で寸法と対象倍率を再計算する',async()=>{
 await setupApp();await page.click('#selection');await waitApp();
 await page.evaluate(()=>{appWorkspace.style.width='650px';window.dispatchEvent(new Event('resize'))});
 await page.waitForFunction(()=>Math.abs(pane.getBoundingClientRect().width-650)<1&&Math.abs(canvas.zoom-Math.log2(Math.min(650/440,600/330)))<1e-8);
 const s=await state();assert.ok(Math.abs(s.zoom-Math.log2(Math.min(650/440,600/330)))<1e-8);
});
test('FR-016・017 外部閉鎖と破棄で属性・専用変数・元座標を復元する',async()=>{
 await setupApp();await page.evaluate(()=>pane.style.setProperty('--canvas-fullscreen-app-left','7px','important'));await page.click('#all');await waitApp();
 await page.evaluate(()=>pane.hidePopover());await waitAppExit();
 assert.deepEqual(await page.evaluate(()=>[pane.getAttribute('popover'),pane.style.getPropertyValue('--canvas-fullscreen-app-left'),pane.style.getPropertyPriority('--canvas-fullscreen-app-left')]),[null,'7px','important']);
 await page.click('#all');await waitApp();await page.evaluate(()=>appController.dispose());await waitAppExit();
 assert.equal(await page.locator('.canvas-fullscreen-app-active').count(),0);await page.click('#all');assert.equal(await page.evaluate(()=>appController.session),null);
});
test('FR-016 非対応・表示拒否・ゼロ領域・既存属性を安全に拒否し元表示を維持する',async()=>{
 for(const failure of ['unsupported','reject','zero','existing']){
  await setupApp();await page.evaluate(failure=>{if(failure==='unsupported')pane.showPopover=undefined;if(failure==='reject')pane.showPopover=()=>{throw Error('合成拒否')};if(failure==='zero')appWorkspace.style.width='0';if(failure==='existing')pane.setAttribute('popover','manual')},failure);
  await page.evaluate(()=>appController.enter('all'));await page.waitForFunction(()=>!appController.session);
  assert.equal((await state()).fullscreen,null);assert.equal((await state()).x,23);assert.equal(await page.locator('.canvas-fullscreen-app-active').count(),0);
  await page.evaluate(()=>{pane.removeAttribute('popover');delete pane.showPopover;appWorkspace.style.width='800px';appController.dispose();appWorkspace.before(pane);appWorkspace.remove()});
 }
});
test('FR-017 編集・IME・モーダル・preventDefaultのEscを奪わず通常Escで終了する',async()=>{
 await setupApp();await page.click('#all');await waitApp();
 await page.evaluate(()=>{const input=pane.appendChild(document.createElement('input'));input.id='editing';input.focus()});await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>!!appController.session),true);
 await page.evaluate(()=>{editing.remove();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true,cancelable:true}));const e=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});e.preventDefault();document.dispatchEvent(e)});assert.equal(await page.evaluate(()=>!!appController.session),true);
 await page.evaluate(()=>{const modal=document.body.appendChild(document.createElement('div'));modal.className='modal-container';modal.id='testModal'});await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>!!appController.session),true);
 await page.evaluate(()=>testModal.remove());await page.keyboard.press('Escape');await waitAppExit();
});
test('FR-016・017 他の最大化・OS全画面・モーダルを奪わず開始を拒否する',async()=>{
 await setupApp();await page.click('#all');await waitApp();
 await page.evaluate(async()=>{window.secondApp=new PluginClass.AppMaximizeController({canvas,containerEl:other},m=>notices.push(m));await secondApp.enter('all');await controller.enter('all')});
 assert.equal(await page.evaluate(()=>secondApp.session),null);assert.equal((await state()).fullscreen,null);assert.equal(await page.evaluate(()=>!!appController.session),true);
 await page.evaluate(()=>appController.exit());await waitAppExit();
 await page.evaluate(()=>{const modal=document.body.appendChild(document.createElement('dialog'));modal.id='testDialog';modal.showModal()});await page.evaluate(()=>appController.enter('all'));assert.equal(await page.evaluate(()=>appController.session),null);await page.evaluate(()=>testDialog.remove());
});
test('FR-017 子OS全画面中に破棄しても子を奪わず解除後に元へ戻す',async()=>{
 await setupApp();await page.click('#all');await waitApp();
 await page.evaluate(()=>{const b=pane.appendChild(document.createElement('button'));b.id='childFull';b.textContent='合成子全画面';b.onclick=()=>pane.querySelector('#childFull').requestFullscreen()});await page.click('#childFull');await page.waitForFunction(()=>!!document.fullscreenElement);
 await page.evaluate(()=>appController.dispose());assert.equal(await page.evaluate(()=>document.fullscreenElement?.id),'childFull');
 await page.evaluate(()=>document.exitFullscreen());await waitAppExit();assert.equal(await page.locator('.canvas-fullscreen-app-active').count(),0);
});
test('FR-015・016 初期app設定は既存アイコンから最大化しfullscreen設定へ切替できる',async()=>{
 await setupApp();await page.evaluate(async()=>{pane.appendChild(document.createElement('div')).className='canvas-controls';window.modePlugin=new PluginClass();modePlugin.app={workspace:{getLeavesOfType:()=>[{view:{canvas,containerEl:pane}}],on:()=>null,onLayoutReady:f=>f()}};modePlugin.registerEvent=()=>{};modePlugin.loadData=async()=>null;await modePlugin.onload()});
 await page.getByRole('button',{name:'Maximize canvas in Obsidian',exact:true}).click();await page.waitForFunction(()=>pane.matches(':popover-open'));assert.equal((await state()).fullscreen,null);
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!pane.matches(':popover-open')&&canvas.x===23);
 await page.evaluate(()=>modePlugin.setDisplayMode('fullscreen'));await page.getByRole('button',{name:'Fullscreen canvas',exact:true}).click();await waitFull();await page.evaluate(()=>modePlugin.onunload());await waitExit();
});

test('FR-016 可視タイトルバーと下端ステータスバーを覆わず最大化する',async()=>{
 await setupApp();await page.evaluate(()=>{const top=document.createElement('div');top.className='titlebar';top.style.cssText='position:fixed;left:0;top:0;width:1100px;height:60px';const bottom=document.createElement('div');bottom.className='status-bar';bottom.style.cssText='position:fixed;left:0;top:620px;width:1100px;height:20px';document.body.append(top,bottom);pane.requestFullscreen=()=>{throw Error('app方式でFullscreenは禁止')}});
 await page.evaluate(()=>appController.enter('all'));await waitApp();assert.deepEqual(await page.locator('#pane').evaluate(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),[30,60,800,560]);
 await page.evaluate(()=>appController.dispose());await waitAppExit();
});
test('FR-016 内部fit失敗と最大化中の不正領域でも元へ戻し専用状態を残さない',async()=>{
 await setupApp();await page.evaluate(()=>canvas.zoomToBbox=()=>{throw Error('合成内部失敗')});await page.evaluate(()=>appController.enter('all'));await waitAppExit();assert.equal(await page.evaluate(()=>pane.hasAttribute('popover')),false);assert.ok((await state()).notices.length>0);
 await page.evaluate(()=>{canvas.zoomToBbox=b=>canvas.fits.push(b)});await page.click('#all');await waitApp();await page.evaluate(()=>{appWorkspace.style.height='0';window.dispatchEvent(new Event('resize'))});await waitAppExit();assert.equal(await page.locator('.canvas-fullscreen-app-active').count(),0);
});

test('FR-016 API欠落時は未対応セレクタを評価せず通知する',async()=>{
 await setupApp();const result=await page.evaluate(async()=>{pane.showPopover=undefined;const original=document.querySelector;document.querySelector=function(selector){if(selector.includes(':popover-open'))throw new DOMException('合成の未対応セレクタ','SyntaxError');return original.call(this,selector)};try{await appController.enter('all');return {session:appController.session,notices}}finally{document.querySelector=original}});assert.equal(result.session,null);assert.ok(result.notices.some(x=>/not supported/.test(x)));
});
test('FR-016 beforetoggleで表示が取り消されても属性・座標・排他を復元する',async()=>{
 await setupApp();await page.evaluate(async()=>{const cancel=e=>{if(e.newState==='open')e.preventDefault()};pane.addEventListener('beforetoggle',cancel);const resize=canvas.onResize;canvas.onResize=()=>{canvas.canvasRect={width:360,height:400}};try{await appController.enter('all')}finally{canvas.onResize=resize;pane.removeEventListener('beforetoggle',cancel)}});
 assert.equal(await page.evaluate(()=>appController.session),null);assert.equal(await page.evaluate(()=>pane.hasAttribute('popover')),false);assert.equal((await state()).x,23);
 await page.click('#all');await waitApp();await page.evaluate(()=>appController.exit());await waitAppExit();
});
