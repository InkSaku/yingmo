const show=(n,on)=>{$(n).hidden=!on}
const put=(n,t)=>{$(n).textContent=t}
function node(tag,text,cls){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n}
function btn(text,fn,tip){const n=node('button',text);n.onclick=fn;if(tip)n.title=tip;return n}
const theme=()=>document.documentElement.dataset.theme
document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'
$('theme').onclick=()=>document.documentElement.dataset.theme=theme()==='dark'?'light':'dark'
let pdf,info,url='',num=1,zoom=1,divs=[],clips=[],active=null,hold=null,busy=false,job=0,demo=false,editID=-1,changed=false
const mobile=()=>innerWidth<=820
const tiny=()=>innerWidth<=1160
function drawer(which){
 $('desk').classList.toggle('left',which==='left')
 $('desk').classList.toggle('right',which==='right')
 for(const [n,v] of [['outlineBtn','left'],['sideBtn','right']])$(n).setAttribute('aria-expanded',String(which===v))
 show('bar',false)
}
for(const [n,v] of [['outlineBtn','left'],['sideBtn','right']])$(n).onclick=()=>drawer($('desk').classList.contains(v)?'':v)
const desc=l=>l?(l.num?l.num+'  ':'')+l.label:''
async function loadFile(file){
 if(busy)return
 if(pdf&&(clips.length||active)&&!confirm('换一篇会清空当前摘录，请先下载想保留的稿件。继续？'))return
 busy=true;show('desk',false);show('loading',true);put('loading','打开 PDF…')
 let doc
 try{
   doc=await openPDF(file?new Uint8Array(await file.arrayBuffer()):bytes(demoData))
   const data=await analyse(doc,file?.name||'练习稿',(n,all)=>put('loading','识别目录　'+n+' / '+all))
   if(pdf)pdf.loadingTask.destroy().catch(()=>{})
   pdf=doc;info=data;demo=!file;url='';zoom=1;num=1;clips=[];divs=[];changed=false
   drawer('');reset()
   put('title',info.title);$('title').classList.toggle('long',info.title.length>42);put('docInfo',(demo?'原创练习稿':'PDF · '+pdf.numPages+' 页')+'　/　'+info.titleSource)
   put('outlineInfo',info.headings.length?(info.fromBookmarks?'内置书签':'自动推断，供核对')+' · '+info.headings.length+' 项':'没有识别出目录，可直接翻页。')
   const toc=$('toc');toc.replaceChildren()
   const start=btn('',()=>display(1))
   start.append(node('i',''),node('span','首页'),node('small','1'));toc.append(start)
   for(const l of info.headings){
     const b=btn('',()=>display(l.p,l));b.dataset.depth=Math.min(3,l.level)
     b.append(node('i',l.num),node('span',l.label),node('small',l.p));toc.append(b)
   }
   put('total',pdf.numPages);$('go').max=pdf.numPages
   put('guide',demo?'练习稿已就绪。试试左栏第一句英文，或点上方「选择 PDF」换成你的论文。':'选不准时，可以手动摘录。图表和公式请对照原页。')
   show('loading',false);show('desk',true);$('contents').scrollTop=0
   await display(1)
 }catch(e){
   if(doc&&doc!==pdf)doc.loadingTask.destroy().catch(()=>{})
   const msg='读不到这个文件，请用未加密的 PDF 重试。'
   if(pdf){show('loading',false);show('desk',true);put('status',msg);drawer('right')}
   else put('loading',msg+' 建议使用新版桌面 Chrome。')
 }finally{busy=false}
}
$('choose').onclick=()=>$('file').click()
$('file').onchange=e=>{const f=e.target.files[0];if(f)loadFile(f);e.target.value=''}
$('sample').onclick=()=>loadFile(null)
document.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()}
document.ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();loadFile(e.dataTransfer.files[0])}}
function current(i){
 return info.headings.findLast(l=>l.p<num||l.p===num&&l.i<=i)
}
function markHeading(l){
 const ix=l?info.headings.indexOf(l)+1:0
 ;[...$('toc').children].forEach((b,i)=>b.setAttribute('aria-current',String(ix===i)))
}
function repaint(c){
 if(!CSS.highlights||!window.Highlight)return
 CSS.highlights.delete('clip')
 if(!c?.at||num!==c.page)return
 const [a,b,sa,sb]=c.at
 try{
  const r=document.createRange();r.setStart(divs[a].firstChild,sa);r.setEnd(divs[b].firstChild,sb)
  CSS.highlights.set('clip',new Highlight(r))
 }catch{}
}
async function display(page,l=null,clip=null,anchor=null){
 if(!pdf)return
 const id=++job;delete $('paper').dataset.rendered
 num=Math.min(pdf.numPages,Math.max(1,Math.round(+page)||1))
 $('go').value=num
 $('prev').disabled=num===1;$('next').disabled=num===pdf.numPages
 $('less').disabled=zoom<=.61;$('more').disabled=zoom>=2.99
 put('fit',zoom===1?'适宽':Math.round(100*zoom)+'%')
 const scroll=$('scroll'),paper=$('paper')
 drawer('');hold=null;divs=[];put('status','')
 try{
  const p=await pdf.getPage(num),lib=await libReady
  if(id!==job)return
  const base=p.getViewport({scale:1})
  const w=Math.max(220,scroll.clientWidth-(mobile()?8:18))
  const scale=zoom*w/base.width,vp=p.getViewport({scale})
  const pixel=Math.min(2.5,Math.max(1.8,devicePixelRatio),Math.sqrt(13000000/(vp.width*vp.height)))
  const canvas=node('canvas','');canvas.width=Math.round(vp.width*pixel);canvas.height=Math.round(vp.height*pixel)
  canvas.style.width=vp.width+'px';canvas.style.height=vp.height+'px';canvas.setAttribute('aria-hidden','true')
  const layer=node('div','','textLayer');layer.style.setProperty('--total-scale-factor',scale)
  paper.style.width=vp.width+'px';paper.style.height=vp.height+'px'
  paper.replaceChildren(canvas,layer)
  const content=await p.getTextContent()
  if(id!==job)return
  const textLayer=new lib.TextLayer({container:layer,viewport:vp,textContentSource:content})
  await Promise.all([textLayer.render(),p.render({canvas,viewport:vp,transform:[pixel,0,0,pixel,0,0]}).promise])
  if(id!==job)return
  divs=textLayer.textDivs;divs.forEach((s,i)=>s.dataset.i=i)
  markHeading(l||current(0))
  scroll.scrollTop=anchor!==null?anchor*vp.height:l?l.y/l.H*vp.height-45:0
  scroll.scrollLeft=l?.x?l.x*scale-30:0
  repaint(clip||active)
  if(clip?.at&&divs[clip.at[0]])divs[clip.at[0]].scrollIntoView({block:'center',inline:'nearest'})
  if(info.noText.includes(num))put('status','本页没有足够的可选文字，可能是扫描件。可用「手动摘录」。')
  paper.dataset.rendered=String(num)
 }catch(e){if(id===job){paper.replaceChildren(node('p','这一页未能显示，请试试其他页。'));put('status','本页无法读取。仍可手动摘录。')}}
}
$('prev').onclick=()=>display(num-1)
$('next').onclick=()=>display(num+1)
$('go').onchange=()=>display($('go').value)
$('go').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
function zoomTo(z){const y=$('scroll').scrollTop/Math.max(1,$('paper').offsetHeight);zoom=Math.max(.6,Math.min(3,z));display(num,null,null,y)}
$('fit').onclick=()=>zoomTo(1);$('more').onclick=()=>zoomTo(zoom+.2);$('less').onclick=()=>zoomTo(zoom-.2)
let timer,lastWidth=innerWidth
window.addEventListener('resize',()=>{
 if(!pdf||lastWidth===innerWidth)return
 lastWidth=innerWidth;clearTimeout(timer);timer=setTimeout(()=>zoomTo(zoom),180)
})
function selection(){
 const sel=getSelection()
 if(!divs.length||!sel.rangeCount||sel.isCollapsed)return null
 const r=sel.getRangeAt(0),layer=$('paper').querySelector('.textLayer')
 if(!layer?.contains(r.startContainer)||!layer.contains(r.endContainer))return null
 const a=divs.findIndex(d=>d.firstChild&&d.isConnected&&r.intersectsNode(d))
 const b=divs.findLastIndex(d=>d.firstChild&&d.isConnected&&r.intersectsNode(d))
 if(a<0||b<a)return null
 const sa=r.startContainer===divs[a].firstChild?r.startOffset:0
 const sb=r.endContainer===divs[b].firstChild?r.endOffset:divs[b].textContent.length
 let out='',previous,math=false,split=false,jump=false,joined=[],wide=0
 for(let k=a;k<=b;k++){
  const d=divs[k];if(!d?.textContent)continue
  const str=d.textContent.slice(k===a?sa:0,k===b?sb:undefined)
  const box=d.getBoundingClientRect()
  if(previous&&box.height&&str.trim()){
    const dy=box.top-previous.top
    if(Math.abs(dy)<previous.height*.63&&box.left-previous.right>box.height*1.15)wide++
    if(dy>previous.height*.68||dy< -previous.height*1.2){
      if(dy< -previous.height*1.2||dy>previous.height*2.1)jump=true
      if(/[-‐\u00ad]$/.test(out.trimEnd())&&/^[a-z]/.test(str)){const prefix=out.trimEnd().match(/([A-Za-z]+)[-‐\u00ad]$/)?.[1]
        const suffix=str.match(/^[a-z]+/)?.[0]
        const word=(prefix+suffix).toLowerCase()
        if(prefix && suffix && info.vocabulary.has(word) && !info.vocabulary.has((prefix+'-'+suffix).toLowerCase())){
          joined.push(prefix+suffix);out=out.trimEnd().slice(0,-1)
        }else if(out.trimEnd().endsWith('\u00ad'))out=out.trimEnd().slice(0,-1)
        else {split=true;out=out.trimEnd()}}
      else if(!/[\u3400-\u9fff，。；！？、：]$/.test(out)||!/^[\u3400-\u9fff，。；！？、：]/.test(str))out+=' '
    }else if(box.left-previous.right>box.height*.19&&!/\s$/.test(out))out+=' '
    if(Math.min(box.height,previous.height)<Math.max(box.height,previous.height)*.83)math=true
  }
  out+=str
  if(str.trim())previous=box
 }
 out=out.replace(/[\u2e80-\u2fdf\ufb00-\ufb06]/g,c=>c.normalize('NFKC')).replace(/[ \n\r\t]+/g,' ').trim()
 if(!out)return null
 const warn=math||/[∑√∫∏≠±≈≤≥\u0000-\u0008�]/.test(out)
 return {text:out,comment:'',page:num,where:desc(current(a)),at:[a,b,sa,sb],warn,split,jump,joined,columns:wide>=2}
}
function capture(){
 const c=selection()
 if(!c){show('bar',false);return}
 hold=c
 const r=getSelection().getRangeAt(0),box=r.getBoundingClientRect()
 const y=box.bottom+9
 $('bar').style.top=Math.max(65,y>innerHeight-56?Math.min(innerHeight-55,box.top-52):y)+'px'
 $('bar').style.left=Math.max(8,Math.min(innerWidth-165,box.left))+'px'
 show('bar',true)
}
$('scroll').addEventListener('pointerup',()=>setTimeout(capture,0))
$('scroll').addEventListener('scroll',()=>show('bar',false))
document.addEventListener('selectionchange',()=>{clearTimeout(window.selTick);window.selTick=setTimeout(capture,130)})
$('take').onpointerdown=e=>e.preventDefault()
$('take').onclick=()=>{if(hold)start({...hold})}
$('manual').onclick=()=>start({text:'',comment:'',page:num,where:'',at:null})
function reset(){
 active=null;hold=null;editID=-1
 show('bar',false);show('edit',false);show('manual',true);show('help',!clips.length)
 put('status','');repaint();drawClips()
}
function start(c,i=-1){
 if(active&&($('comment').value!==active.comment||$('quote').value!==active.text||$('where').value!==active.where)&&!confirm('放弃尚未加入稿件的修改？'))return
 active=c;editID=i
 getSelection().removeAllRanges();show('bar',false);drawer('right')
 show('edit',true);show('help',false);show('manual',false)
 put('add',i<0?'加入稿件':'保存修改')
 $('quote').value=c.text;$('comment').value=c.comment;$('where').value=c.where
 put('pnum','PDF 第 '+c.page+' 页')
 put('caution',[c.warn?'公式或上下标可能失真。':'',c.columns?'可能选中了表格，摘录只保留文字，请核对行列。':'',c.joined?.length?'按文中其他用法合并了 '+c.joined.join('、')+'，请核对。':'',c.split?'换行处的连字符已保留，请核对断词。':'',c.jump?'可能跨栏或跨段，请核对选区。':''].join('')||'可以在这里修正断行和错字。')
 put('status','');drawClips();repaint(c);$('notes').scrollTop=0
 $(c.text?'comment':'quote').focus({preventScroll:true})
}
$('edit').onsubmit=e=>{
 e.preventDefault()
 const text=$('quote').value.trim();if(!text){$('quote').focus();return}
 const c={...active,text,where:$('where').value.trim(),comment:$('comment').value.trim()}
 const i=editID
 if(i<0)clips.push(c);else clips[i]=c
 changed=true;reset();put('status',i<0?'已加入稿件。可以继续选文。':'已更新这段摘录。')
}
$('cancel').onclick=reset
function swap(i,k){[clips[i],clips[k]]=[clips[k],clips[i]];changed=true;drawClips()}
function drawClips(){
 const area=$('clips');area.replaceChildren()
 put('count',clips.length);$('download').disabled=!clips.length
 for(const [i,c] of clips.entries()){
   const row=node('section','','snip')
   const location=btn((i+1)+' / 第 '+c.page+' 页　'+(c.where||'回到原页')+' ↗',()=>display(c.page,null,c),'回到原文')
   location.className='loc';row.append(location,node('p',c.text,'original'))
   if(c.comment)row.append(node('p',c.comment))
   const actions=node('div','','row')
   const up=btn('上移',()=>swap(i,i-1)),down=btn('下移',()=>swap(i,i+1))
   up.disabled=i===0||!!active;down.disabled=i===clips.length-1||!!active
   const edit=btn('修改',()=>start({...c},i)),del=btn('移除',()=>{
     if(!confirm('从稿件中移除这条摘录和解读？'))return
     clips.splice(i,1);changed=true;reset()
   })
   del.disabled=!!active;actions.append(edit,up,down,del);row.append(actions)
   area.append(row)
 }
}
$('source').onclick=()=>{$('titleEdit').value=info.title;$('url').value=url;$('sourceDialog').showModal()}
$('infoForm').onsubmit=e=>{
 e.preventDefault()
 info.title=$('titleEdit').value.trim()||info.title;put('title',info.title)
 url=$('url').value.trim();$('sourceDialog').close();if(clips.length)changed=true
}
for(const n of document.querySelectorAll('[data-close]'))n.onclick=()=>n.closest('dialog').close()
function md(){
 const safe=s=>s.replace(/([\\\x60*{}_[\]<>$~|#])/g,'\\$1')
 return clips.map(c=>{
   const cite=[info.title,c.where,'PDF 第 '+c.page+' 页'].filter(Boolean).map(s=>safe(compact(s))).join(' · ')
   const ref=url?'['+cite+']('+url.split('#')[0].replace(/\(/g,'%28').replace(/\)/g,'%29')+'#page='+c.page+')':cite
   const quote=c.text.split(/\r?\n/).map(s=>'> '+safe(s)).join('\n')
   return [ref,quote,c.comment].filter(Boolean).join('\n\n')
 }).join('\n\n')+'\n'
}
$('manuscript').onclick=()=>{
 $('draft').value=clips.length?md():''
 $('draft').placeholder='还没有摘录。拖选原文，写下解读，再点「加入稿件」。'
 $('copy').disabled=$('save').disabled=!clips.length;put('copy','复制全文')
 $('draftDialog').showModal()
}
$('download').onclick=$('save').onclick=()=>{
 if(!clips.length)return
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([md()],{type:'text/markdown;charset=utf-8'}))
 a.download='文献精读-'+info.title.replace(/[^\p{L}\p{N} _-]/gu,'').slice(0,65)+'.md'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);changed=false
}
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(md());put('copy','已复制')}catch{$('draft').select();put('copy','请按 ⌘C 或 Ctrl+C')}
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){show('bar',false);drawer('');return}
 if(e.target.matches('input,textarea,button')||document.querySelector('dialog[open]')||!pdf)return
 if(e.key==='PageDown'&&num<pdf.numPages)display(num+1)
 if(e.key==='PageUp'&&num>1)display(num-1)
})
window.addEventListener('beforeunload',e=>{if(changed||active){e.preventDefault();e.returnValue=true}})
loadFile(null)
