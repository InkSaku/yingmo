function partFor(n){return (n.nodeType===1?n:n.parentElement)?.closest('.source')}
function offset(root,n,off,after){
 const math=(n.nodeType===1?n:n.parentElement)?.closest('.math')
 const r=document.createRange();r.selectNodeContents(root)
 if(math)after?r.setEndAfter(math):r.setEndBefore(math)
 else r.setEnd(n,off)
 return sourceText(r.cloneContents()).length
}
function capture(){
 if(!writing||document.querySelector('dialog[open]'))return
 const sel=getSelection();visible('bubble',false)
 if(sel.isCollapsed||!sel.rangeCount)return
 const r=sel.getRangeAt(0),a=partFor(r.startContainer),b=partFor(r.endContainer)
 if(!a||!b)return
 const ranges=[]
 for(let k=+a.dataset.block;k<=+b.dataset.block;k++){
  const root=selSource(k),s=sourceText(root)
  let from=root===a?offset(root,r.startContainer,r.startOffset,false):0
  let to=root===b?offset(root,r.endContainer,r.endOffset,true):s.length
  while(from<to&&/\s/.test(s[from]))from++
  while(to>from&&/\s/.test(s[to-1]))to--
  if(from<to)ranges.push({k,from,to})
 }
 if(!ranges.length)return
 pending=ranges
 const rect=r.getBoundingClientRect()
 visible('bubble',true)
 const w=el('bubble').offsetWidth
 el('bubble').style.top=Math.min(innerHeight-55,Math.max(58,rect.top>124?rect.top-55:rect.bottom+10))+'px'
 el('bubble').style.left=Math.max(8,Math.min(innerWidth-w-8,rect.left+rect.width/2-w/2))+'px'
}
let tick,drag=false
document.addEventListener('pointerdown',e=>{
 if(e.target.closest('#bubble'))return
 drag=true;visible('bubble',false)
})
document.addEventListener('pointerup',e=>{drag=false;if(!e.target.closest('#bubble'))setTimeout(capture,0)})
document.addEventListener('pointercancel',()=>drag=false)
document.addEventListener('selectionchange',()=>{if(!drag){clearTimeout(tick);tick=setTimeout(capture,140)}})
document.addEventListener('scroll',()=>visible('bubble',false))
el('bubble').onpointerdown=e=>e.preventDefault()
function textOf(ranges){return ranges.map(m=>wordFor(selSource(m.k),m)).join('\n')}
function relatedText(id){
 return book.blocks.flatMap((b,k)=>b.marks.filter(m=>m.id===id).map(m=>({...m,k})))
}
function editMark(id){
 const spans=relatedText(id)
 if(spans.length)compose(spans,false,id)
}
function whole(k){return [{k,from:0,to:sourceText(selSource(k)).length}]}
function onWhole(k){compose(whole(k),false)}
function why(k,selection){compose(selection||whole(k),true)}
function compose(spans,explain,id){
 const last=spans.at(-1).k,b=book.blocks[last]
 visible('bubble',false)
 const chosen=textOf(spans)
 const exists=explain?!!b.why:!!id
 editing={spans,id,explain,last}
 txt('type',explain?(exists?'修改解读':'写解读'):id?'修改圈点':'写批注')
 txt('selected',chosen)
 txt('label',explain?'我的解读 · 支持 Markdown 和公式':'页边批注 · 一两句话即可')
 visible('subhead',explain);visible('erase',exists)
 el('subtitle').value=explain?b.subtitle:''
 const t=el('entry');t.value=explain?b.why:spans[0].note||''
 t.placeholder=explain?'哪里值得停下来想一想？试着举个例子。':'这一句里，你注意到了什么？'
 t.rows=explain?6:3
 txt('ok',explain?'放在段下':'记下')
 el('proof').className='prose'
 t.oninput=()=>{el('proof').innerHTML=explain&&t.value.trim()?md.render(t.value):''}
 t.oninput();getSelection().removeAllRanges();el('compose').showModal();t.focus({preventScroll:true})
}
function setMark(spans,note,id){
 const n=id||++sequence
 if(id)eraseMark(id)
 for(const {k,from,to} of spans){
   const b=book.blocks[k];b.included=true
   b.marks.push({id:n,note,from,to})
 }
 spans.forEach(({k})=>related(k).forEach(j=>book.blocks[j].included=true))
}
function eraseMark(id){book.blocks.forEach(b=>b.marks=b.marks.filter(m=>m.id!==id))}
el('composeForm').onsubmit=e=>{
 e.preventDefault()
 const {spans,id,explain,last}=editing
 const value=el('entry').value.trim(),b=book.blocks[last]
 if(!value&&(explain||!id)){el('entry').focus();return}
 if(explain){
   b.subtitle=el('subtitle').value.trim();b.why=value
   spans.forEach(({k})=>related(k).forEach(j=>book.blocks[j].included=true))
 }else setMark(spans,value,id)
 dirty=true;el('compose').close();render(last)
 say(explain?'解读已放在原文下方':'已记下，点划线或批注可修改')
}
el('erase').onclick=()=>{
 const {id,explain,last}=editing
 if(explain){book.blocks[last].why='';book.blocks[last].subtitle=''}
 else eraseMark(id)
 dirty=true;el('compose').close();render(last);say('已移除，原文仍在成稿中')
}
el('under').onclick=()=>{
 if(!pending)return
 const spans=pending,k=spans[0].k
 setMark(spans,'');dirty=true;getSelection().removeAllRanges();render(k);say('已划线。点划线可加批注或移除。')
}
el('addNote').onclick=()=>{if(pending)compose(pending,false)}
el('addWhy').onclick=()=>{if(pending)why(pending.at(-1).k,pending)}
el('entry').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing)el('composeForm').requestSubmit()}
document.addEventListener('keydown',e=>{if(e.key==='Escape')visible('bubble',false)})
document.querySelectorAll('[data-exit]').forEach(n=>n.onclick=()=>n.closest('dialog').close())
let changing=false
function enter(modify){
 changing=modify
 visible('importArea',!modify)
 txt('importTitle',modify?'修改篇名与出处':'导入原文');txt('err','')
 txt('importOK',modify?'确定':'开始写批注')
 el('file').value='';el('src').value=''
 el('own').value=modify?book.title:''
 el('ref').value=modify?book.ref:''
 el('href').value=modify?book.url:''
 el('imports').showModal()
}
el('load').onclick=()=>enter(false)
el('change').onclick=()=>enter(true)
el('openFile').onclick=()=>el('file').click()
el('file').onchange=async()=>{
 const file=el('file').files[0];if(!file)return
 try{el('src').value=await file.text();el('src').dispatchEvent(new Event('input'))}
 catch{txt('err','文件没能打开，请粘贴原文。')}
}
el('src').oninput=()=>{
 const match=el('src').value.match(/^#\s+(.+)$/m)
 el('ref').placeholder=match?.[1]||'请填论文篇名'
}
function replace(next){
 if(dirty&&!confirm('导入后会替换当前页面的内容。尚未保存的批注会丢失，继续吗？'))return
 book=next;sequence=Math.max(0,...book.blocks.flatMap(b=>b.marks.map(m=>m.id)))
 writing=true;plain=false;dirty=false;el('imports').close();render();scrollTo(0,0)
}
el('example').onclick=()=>replace(sample())
el('importForm').onsubmit=e=>{
 e.preventDefault()
 const title=el('own').value.trim(),ref=el('ref').value.trim(),url=el('href').value.trim()
 if(changing){
  book.title=title||book.title;book.ref=ref||book.ref;book.url=url;dirty=true;el('imports').close();render();return
 }
 const doc=parse(el('src').value)
 if(!doc.blocks.length){txt('err','请放入至少一个正文段落。');return}
 const name=ref||doc.ref||'未命名文献'
 replace({ref:name,title:title||'读《'+name+'》',url,blocks:doc.blocks})
}
function getMD(){
 const body=[],seen=new Set()
 for(const b of book.blocks){
  if(!b.included)continue
  const url=citeURL(b)
  const value=[book.ref,b.section,b.page?'第 '+b.page+' 页':''].filter(Boolean).join(' · ').replace(/([\[\]])/g,'\\$1')
  const ref=url?'['+value+']('+url.replace(/\(/g,'%28').replace(/\)/g,'%29')+')':value
  body.push(ref,b.raw.split('\n').map(l=>'> '+l).join('\n'))
  for(const m of b.marks.slice().sort((a,b)=>a.from-b.from)){
   if(seen.has(m.id))continue
   seen.add(m.id)
   const phrase=textOf(relatedText(m.id)).replace(/\s+/g,' ')
   body.push('**'+(m.note?'批注':'划线')+'**　「'+phrase+'」'+(m.note?'　'+m.note:''))
  }
  if(b.why)body.push('## '+(b.subtitle||'我的解读'),b.why)
 }
 return body.join('\n\n')+'\n'
}
function download(data,type,ext){
 const a=tag('a')
 a.href=URL.createObjectURL(new Blob([data],{type:type+';charset=utf-8'}))
 a.download=book.title.replace(/[\\/:*?"<>|]/g,'').slice(0,64)+ext
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4500)
}
el('download').onclick=()=>{
 download(getMD(),'text/markdown','.md')
 say('只导出入稿内容，批注列在引文后。文章标题可在映墨里填写。')
}
el('backup').onclick=()=>{
 const copy=plainCopy.cloneNode(true)
 copy.querySelector('#saved').textContent=JSON.stringify(book).replace(/</g,'\\u003c')
 download('<!doctype html>\n'+copy.outerHTML,'text/html',' · 续写.html')
 dirty=false;say('本机副本含全部原文与批注，打开副本即可继续写')
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}})
render()

