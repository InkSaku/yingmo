const $ = s => document.querySelector(s)
const el = id => document.getElementById(id)
const root=document.documentElement
const scheme=matchMedia('(prefers-color-scheme: dark)')
root.dataset.theme=scheme.matches?'dark':'light'
el('theme').onclick=()=>root.dataset.theme=root.dataset.theme==='dark'?'light':'dark'
const sampleText="We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely."
const sample={text:sampleText,source:'Attention Is All You Need · 摘要 · 第 1 页',notes:[],body:''}
const sampleBody=$('.bodytext').innerHTML
const sampleMast=$('.mast').innerHTML
function makeMark(word,note){
 const start=sampleText.indexOf(word)
 sample.notes.push({start,end:start+word.length,note})
}
makeMark('solely','我先把它译成「只」。翻到图 1，每层里都画着前馈网络。这个「只」到底管到哪儿？')
makeMark('entirely','第 3.3 节更有意思。作者又说，前馈网络可以看成两次核宽为 1 的卷积。')
let model=sample, mine=null, writing=false, visible=true, chosen=null, editing=null, anchor=null, cursor=null, active=null
const styleChoice=el("notesToggle")
const work=el('work'), quote=el('quote'), noteForm=el('noteForm'), entry=el('noteInput'), feedback=el('feedback'),bar=el('selectionBar')
const view=(node,show)=>{node.hidden=!show}
const dom=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n}
const clipped=txt=>txt.length>56?txt.slice(0,54)+'…':txt
function actionable(node,fn){
 node.tabIndex=0;node.setAttribute('role','button')
 node.onclick=e=>{if(!getSelection().isCollapsed&&e.detail)return;e.stopPropagation();fn()}
 node.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();fn()}}
}
function light(i){
 document.querySelectorAll('[data-i]').forEach(n=>n.classList.toggle('hot',n.dataset.i===String(i)))
}
function connect(node,i,peer){
 node.dataset.i=i
 node.onmouseenter=()=>light(i)
 node.onmouseleave=()=>light(active)
 node.onfocus=()=>light(i)
 node.onblur=()=>light(active)
 actionable(node,()=>{
   if(writing){begin(model.notes[i]);return}
   const single=styleChoice.value==='click', end=styleChoice.value==='end'
   active=!end&&active===i?null:i;light(active)
   if(single){
     document.querySelectorAll('#notes .note').forEach(n=>view(n,n.dataset.i===String(active)))
     document.querySelectorAll('#quote [data-i]').forEach(n=>n.setAttribute('aria-expanded',String(n.dataset.i===String(active))))
     view(el('notes'),active!==null)
     if(peer==='.mark')$('#quote [data-i="'+i+'"]').focus({preventScroll:true})
   }
   if(active===null)return
   const other=document.querySelector((peer==='.note'?'#notes ':'#quote ')+peer+'[data-i="'+i+'"]')
   if(other){
    if(end)other.focus({preventScroll:true})
    const r=other.getBoundingClientRect()
    if(r.bottom>innerHeight-10 || r.top<62) other.scrollIntoView({block:'center'})
   }
 })
}
function drawText(){
 const passage=writing?work:quote, side=el(writing?'workNotes':'notes')
 passage.replaceChildren(); side.replaceChildren();active=null
 const text=model.text
 passage.lang=/[\u4e00-\u9fff]/.test(text)?'zh-CN':'en'
 let at=0,number=0
 if(writing||visible) model.notes.forEach((m,i)=>{
   const word=text.slice(m.start,m.end)
   const line=dom('span','mark',word)
   if(m.note)line.dataset.num=++number
   if(m.note||writing){
    line.setAttribute('aria-label',word+(m.note?'，批注 '+number:'，修改划线'))
    connect(line,i,'.note')
    const n=dom('div','note')
    const contents=dom('span')
    if(writing)contents.append(dom('span','word',clipped(word)))
    contents.append(document.createTextNode(m.note||'只划线 · 点此补写批注'))
    n.append(dom('span','n',m.note?number:'―'),contents)
    n.setAttribute('aria-label',(writing?'修改标记，':'对应原文，')+word+'，'+m.note)
    connect(n,i,'.mark');side.append(n)
    if(!writing&&styleChoice.value==='click'){
      line.setAttribute('aria-expanded','false');n.hidden=true
    }
   }else{line.style.cursor='text'}
   passage.append(document.createTextNode(text.slice(at,m.start)),line)
   at=m.end
 })
 passage.append(document.createTextNode(text.slice(at)))
 if(!writing){
   const end=styleChoice.value==='end'
   if(end) $('.bodytext').after(side)
   else $('.reading').after(side)
   $('.sheet').classList.toggle('endnotes',end)
   view(side,!!side.childElementCount&&styleChoice.value!=='click')
   view(el('styles'),!!model.notes.length)
 }
}
function resetEdit(){
 chosen=null;editing=null;anchor=null;cursor=null;getSelection().removeAllRanges()
 view(bar,false);view(noteForm,false);view(el('workNotes'),writing)
 feedback.textContent='';entry.value=''
}
function mode(edit,scroll=true){
 writing=edit;visible=true;styleChoice.value='inline';resetEdit()
 $('.sheet').classList.remove('endnotes')
 const custom=model!==sample
 $('.sheet').classList.toggle('custom',custom)
 el('reader').setAttribute('aria-pressed',String(!edit));el('writer').setAttribute('aria-pressed',String(edit))
 for(const s of ['.mast','#where','.reading','#notes','.bodytext','footer'])view($(s),!edit)
 for(const s of ['.author','#draft','#workNotes'])view($(s),edit)
 view(el('pasteForm'),false); view(el('newPassage'),true)
 view(el('sample'),custom||!!mine)
 el('sample').textContent=custom?'回到示例':'回到我的摘录'
 el('draftSource').textContent=model.source||'原文摘录'
 el('newPassage').textContent=custom?'换一段原文':'＋ 粘贴自己的原文'
 view(el('editBody'),edit&&custom)
 el('reflection').value=model.body
 if(!edit){
   if(custom){
     $('.mast').replaceChildren(dom('p','rubric','文献精读'),dom('h1',null,model.source||'我的摘录'))
     $('.bodytext').replaceChildren(dom('p',null,model.body))
     view($('.bodytext'),!!model.body)
     quote.removeAttribute('cite')
   }else{
     $('.mast').innerHTML=sampleMast;$('.bodytext').innerHTML=sampleBody
     quote.setAttribute('cite','https://arxiv.org/pdf/1706.03762#page=1')
   }
   view($('#where a'),!custom)
   view(el('translation'),!custom)
 }
 drawText()
 if(scroll) window.scrollTo(0,0)
}
styleChoice.onchange=()=>{visible=styleChoice.value!=='hide';drawText()}
el('translation').ontoggle=()=>$('#translation summary').textContent=el('translation').open?'收起译文':'看译文'
el('writer').onclick=el('goEdit').onclick=()=>{if(!writing)mode(true)}
el('reader').onclick=el('preview').onclick=()=>{if(writing&&mayLeave())mode(false)}
function mayLeave(){
 if(!noteForm.hidden&&entry.value.trim()!==(editing?.note||''))return confirm('这条批注还没记下。放弃修改？')
 if(!el('pasteForm').hidden&&el('pastebox').value.trim())return confirm('还没开始圈点。放弃这次粘贴？')
 return true
}
el('newPassage').onclick=()=>{
 if(!mayLeave())return
 resetEdit();drawText();view(el('pasteForm'),true);view(el('newPassage'),false)
 el('pastebox').value='';el('citation').value='';el('pastebox').focus()
}
el('cancelPaste').onclick=()=>{view(el('pasteForm'),false);view(el('newPassage'),true);el('newPassage').focus()}
el('pasteForm').onsubmit=e=>{
 e.preventDefault()
 const text=el('pastebox').value.trim()
 if(!text){el('pastebox').focus();return}
 if(mine&& !confirm('替换上次试写的摘录和批注？需要保留时，请先下载稿件。'))return
 mine={text,source:el('citation').value.trim(),notes:[],body:''};model=mine
 mode(true);work.focus()
}
el('sample').onclick=()=>{if(mayLeave()){model=model===sample?mine:sample;mode(true)}}
el('reflection').oninput=e=>model.body=e.target.value
function locate(n,i){
 const r=document.createRange();r.selectNodeContents(work);r.setEnd(n,i)
 return r.toString().length
}
function capture(){
 if(!writing||!noteForm.hidden||!el('pasteForm').hidden)return
 const sel=getSelection()
 if(!sel.rangeCount||sel.isCollapsed||!work.contains(sel.anchorNode)||!work.contains(sel.focusNode))return
 const r=sel.getRangeAt(0)
 let a=locate(r.startContainer,r.startOffset),b=locate(r.endContainer,r.endOffset)
 while(a<b&&/\s/.test(model.text[a]))a++
 while(b>a&&/\s/.test(model.text[b-1]))b--
 if(a>=b)return
 const hit=model.notes.find(m=>m.start<b&&m.end>a)
 if(hit){
   chosen=null;view(bar,false)
   feedback.textContent='这里已有标记。点划线可修改，或另选一段。';return
 }
 chosen={start:a,end:b,note:''}
 feedback.textContent='已选「'+clipped(model.text.slice(a,b))+'」'
 view(bar,true)
}
function tokens(){
 return [...new Intl.Segmenter('zh',{granularity:'word'}).segment(model.text)]
 .filter(w=>w.isWordLike).map(w=>({start:w.index,end:w.index+w.segment.length}))
}
function rangeSelect(start,end){
 const walk=document.createTreeWalker(work,NodeFilter.SHOW_TEXT)
 const r=document.createRange();let p=0,n
 while(n=walk.nextNode()){
  const last=p+n.data.length
  if(start>=p&&start<last)r.setStart(n,start-p)
  if(end>p&&end<=last){r.setEnd(n,end-p);break}
  p=last
 }
 const sel=getSelection();sel.removeAllRanges();sel.addRange(r);capture()
}
document.addEventListener('selectionchange',capture)
work.addEventListener('pointerdown',()=>{
 if(noteForm.hidden){chosen=null;view(bar,false);feedback.textContent='';cursor=null;anchor=null}
})
work.onclick=e=>{
 if(!getSelection().isCollapsed||!noteForm.hidden||!el('pasteForm').hidden||e.target.closest('.mark'))return
 const p=document.caretPositionFromPoint?.(e.clientX,e.clientY)
 const r=!p&&document.caretRangeFromPoint?.(e.clientX,e.clientY)
 const node=p?.offsetNode||r?.startContainer
 if(!node||!work.contains(node))return
 const a=locate(node,p?.offset??r.startOffset)
 const list=tokens()
 const i=list.findIndex(t=>t.start<=a&&t.end>=a)
 if(i===-1)return
 cursor=anchor=i;rangeSelect(list[i].start,list[i].end)
}
work.onkeydown=e=>{
 if(!noteForm.hidden||!el('pasteForm').hidden)return
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  e.preventDefault();const list=tokens();if(!list.length)return
  cursor=cursor===null?0:Math.min(list.length-1,Math.max(0,cursor+(e.key==='ArrowLeft'?-1:1)))
  if(anchor===null||!e.shiftKey)anchor=cursor
  rangeSelect(list[Math.min(cursor,anchor)].start,list[Math.max(cursor,anchor)].end)
 }else if(e.key==='Enter'&&chosen){e.preventDefault();begin(chosen)}
}
function begin(m){
 if(!m||!el('pasteForm').hidden||!noteForm.hidden)return
 editing=model.notes.includes(m)?m:null
 chosen=m;view(bar,false);view(el('workNotes'),false);view(noteForm,true);view(el('drop'),!!editing)
 el('chosen').textContent='“'+clipped(model.text.slice(m.start,m.end))+'”'
 entry.value=m.note;feedback.textContent=''
 if(editing){active=model.notes.indexOf(editing);light(active)}
 else {
   const walk=document.createTreeWalker(work,NodeFilter.SHOW_TEXT)
   let n,p=0
   while(n=walk.nextNode()){
     if(m.start>=p && m.end<=p+n.length){
       const r=document.createRange()
       r.setStart(n,m.start-p);r.setEnd(n,m.end-p)
       r.surroundContents(dom('span','pick'));break
     }
     p+=n.length
   }
 }
 entry.focus({preventScroll:true})
 if(entry.getBoundingClientRect().bottom>innerHeight-60||entry.getBoundingClientRect().top<80)noteForm.scrollIntoView({block:'center'})
}
function done(msg){
 resetEdit();drawText();feedback.textContent=msg
 work.focus({preventScroll:true})
 if(work.getBoundingClientRect().bottom<80)work.scrollIntoView({block:'center'})
}
function saveMark(note){
 if(!chosen)return
 if(editing)editing.note=note
 else model.notes.push({...chosen,note})
 model.notes.sort((a,b)=>a.start-b.start)
 done(note?'批注已记下。':'已划线。')
}
el('annotate').onclick=()=>begin(chosen)
el('underline').onclick=()=>saveMark('')
el('dismiss').onclick=el('cancelNote').onclick=()=>done('')
el('drop').onclick=()=>{model.notes=model.notes.filter(n=>n!==editing);done('标记已移除。')}
noteForm.onsubmit=e=>{e.preventDefault();if(entry.value.trim())saveMark(entry.value.trim());else entry.focus()}
entry.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing)noteForm.requestSubmit()}
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||!writing||e.isComposing)return
 if(!noteForm.hidden||chosen){done('');return}
 if(!el('pasteForm').hidden)el('cancelPaste').click()
})
function markdown(){
 let at=0,out='',num=0
 const notes=[]
 const safe=str=>str.replace(/([\\\x60*_[\]<>$~|])/g,'\\$1')
 for(const m of model.notes){
  out+=safe(model.text.slice(at,m.start))+'*'+safe(model.text.slice(m.start,m.end))+'*'
  if(m.note){
   const key='[^ym'+(model===sample?'':model.text.split('').reduce((acc,c)=>(acc*31+c.charCodeAt(0))>>>0,7).toString(36)+'-')+(++num)+']';out+=key
   notes.push(key+': '+m.note.split('\n').join('\n    '))
  }
  at=m.end
 }
 out+=safe(model.text.slice(at))
 const blocks=[model===sample?'[Attention Is All You Need](https://arxiv.org/pdf/1706.03762#page=1) · Vaswani 等，2017 · 摘要，第 1 页':model.source,out.split('\n').map(line=>'> '+line).join('\n')]
 if(model===sample){
  blocks.push('## 把隔壁那个词换掉')
  const body=dom('div');body.innerHTML=sampleBody
  for(const p of body.querySelectorAll('p:not(.source)'))blocks.push(p.textContent)
  blocks.push('对照原文　[图 1 · 编码器](https://arxiv.org/pdf/1706.03762#page=3)　[§ 3.3 · 前馈网络](https://arxiv.org/pdf/1706.03762#page=5)')
 }else blocks.push(model.body)
 return [...blocks,...notes].filter(Boolean).join('\n\n')+'\n'
}
el('save').onclick=()=>{
 if(!noteForm.hidden){feedback.textContent='请先记下批注或取消修改。';entry.focus();return}
 if(!el('pasteForm').hidden){el('pastebox').focus();return}
 const url=URL.createObjectURL(new Blob([markdown()],{type:'text/markdown;charset=utf-8'}))
 const a=dom('a');a.download='文献精读.md';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
}
mode(false,false)
