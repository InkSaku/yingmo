const el=id=>document.getElementById(id)
const plainCopy=document.documentElement.cloneNode(true)
const visible=(id,yes)=>{el(id).hidden=!yes}
const txt=(id,msg)=>{el(id).textContent=msg}
function tag(name,cls,text){const n=document.createElement(name);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
function btn(text,act,cls){const n=tag('button',cls,text);n.type='button';n.onclick=act;return n}
const num=k=>String(k).padStart(2,'0')
let timer
function say(s){clearTimeout(timer);txt('say',s);visible('say',true);timer=setTimeout(()=>visible('say',false),3800)}
const md=window.markdownit({html:false,linkify:false,typographer:false,breaks:false})
const esc=md.utils.escapeHtml
md.renderer.rules.image=(tokens,i)=>'<span class="letter">〔图 · '+esc(tokens[i].content||'原图')+'〕</span>'
md.renderer.rules.link_open=(tokens,i)=>{
 const url=tokens[i].attrGet('href')||''
 return /^https?:\/\//i.test(url)?'<a href="'+esc(url)+'" rel="noreferrer noopener" target="_blank">':'<a>'
}
md.renderer.rules.table_open=()=>'<div class="tablebox"><table>'
md.renderer.rules.table_close=()=>'</table></div>'
function math(src,display){
 let html
 try{html=katex.renderToString(src,{displayMode:display,output:'html',trust:false,throwOnError:true,strict:'ignore',maxExpand:500,maxSize:20})}
 catch{html='<code>'+esc(src)+'</code>'}
 return '<span class="math" role="math" aria-label="'+esc(src)+'" data-display="'+Number(display)+'" data-tex="'+esc(src)+'">'+html+'</span>'
}
md.inline.ruler.before('escape','math',(state,silent)=>{
 const s=state.src,x=state.pos,t=s.slice(x,x+2)
 const left=['$$','\\(','\\['].includes(t)?t:s[x]==='$'?'$':''
 if(!left||left==='$'&&/\s/.test(s[x+1]))return false
 const right=left==='\\('? '\\)':left==='\\['?'\\]':left
 const start=x+left.length
 let end=s.indexOf(right,start)
 while(end>=0&&s[end-1]==='\\')end=s.indexOf(right,end+right.length)
 if(end<=start||left==='$'&&(/\s/.test(s[end-1])||/\d/.test(s[end+1])))return false
 if(!silent){const z=state.push('math','',0);z.content=s.slice(start,end);z.block=left==='$$'||left==='\\['}
 state.pos=end+right.length;return true
})
md.renderer.rules.math=(ts,i)=>math(ts[i].content,ts[i].block)
function parse(mdText){
 const lines=mdText.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n')
 const toks=md.parse(lines.join('\n'),{});const blocks=[]
 let section='',ref=''
 for(let i=0;i<toks.length;i++){
  const t=toks[i];if(t.level!==0||!t.map||t.nesting===-1)continue
  if(t.type==='heading_open'){
   const text=toks[i+1].content.replace(/\*\*|__/g,'')
   if(t.tag==='h1'&&!ref&&!blocks.length)ref=text
   else section=text
  }else if(t.type!=='hr'){
   const raw=lines.slice(...t.map).join('\n').trim()
   if(raw)blocks.push(block(raw,section))
  }
 }
 return {ref,blocks}
}
function block(raw,section,page){return {raw,section,page,included:false,marks:[],subtitle:'',why:''}}
function sample(){
 const first=block('We explicitly reformulate the layers as learning residual functions with reference to the layer inputs, instead of learning unreferenced functions.','摘要',1)
 function note(word,s,id){const from=first.raw.indexOf(word);first.marks.push({from,to:from+word.length,id,note:s})}
 note('residual functions','我第一次读到「残差」，以为作者在说预测错了多少。再往后读几个词。',1)
 note('with reference to the layer inputs','参照物是这组层收到的输入。到了网络中间，它可能已经是一张特征图。',2)
 first.subtitle='从 8 到 10，学什么？'
 first.why='先看特征图里的一个数。输入是 $8$，我们希望输出是 $10$。如果有一条捷径把 $8$ 原样送到出口，另一条路只需补上 $2$。\n\n这个 $2$ 就是残差。用论文里的记号写出来，目标是 $\\mathcal{H}(x)$，输入是 $x$，要学的差值就是 $\\mathcal{F}(x)=\\mathcal{H}(x)-x$。'
 const second=block('$$\ny = \\mathcal{F}(x,\\{W_i\\})+x\n$$','第 3.2 节 · 式（1）',3)
 second.subtitle='如果什么都不用改呢？'
 second.why='再试一次。这回输入是 $8$，希望输出也正好是 $8$。看上面的加号，捷径已经把 $8$ 带过来了，残差分支输出 $0$ 就够了。\n\n这也解释了我为什么喜欢把公式里的 $+x$ 单独圈出来。它让原来的信息有一条直接抵达相加处的路。至于训练时能否轻松学到这个零，还得回到实验里看。'
 first.included=second.included=true
 second.marks.push({from:0,to:1,id:3,note:'这里的 y 是相加的结果。图 2 里的残差块在相加之后还有一次激活。'})
 const third=block('$$\ny = \\mathcal{F}(x,\\{W_i\\})+W_s x\n$$','第 3.2 节 · 式（2）',3)
 return {title:'残差，到底是谁减谁？',ref:'Deep Residual Learning for Image Recognition',url:'https://arxiv.org/pdf/1512.03385',by:'何恺明等，2016',blocks:[first,second,third]}
}
let book=JSON.parse(el('saved').textContent)||sample()
let writing=false,plain=false,dirty=false,editing=null,pending=null,obs,sequence=0
for(const b of book.blocks)for(const m of b.marks)sequence=Math.max(sequence,m.id)
const uid=b=>book.blocks.indexOf(b)
const selSource=k=>el('source-'+k)
const valid=url=>/^https?:\/\//i.test(url)
function citeURL(b){return !valid(book.url)?'':b?.page?book.url.split('#')[0]+'#page='+b.page:book.url}
function link(text,url,cls){
 const a=tag(url?'a':'span',cls,text+(url?' ↗':''))
 if(url){a.href=url;a.target='_blank';a.rel='noopener noreferrer'}
 return a
}
function sourceText(root){
 let s=''
 function walk(n){
  if(n.nodeType===3)s+=n.data
  else if(n.dataset?.tex!=null)s+='\uFFFC'
  else for(const c of n.childNodes)walk(c)
 }
 walk(root);return s
}
function textPieces(root){
 const pieces=[];let pos=0
 function visit(n){
   const object=n.dataset?.tex!=null
   if(n.nodeType===3||object){
    const from=pos;pos+=object?1:n.data.length
    if(pos>from)pieces.push({n,from,to:pos,object})
   }else for(const c of n.childNodes)visit(c)
 }
 visit(root);return pieces
}
function wordFor(root,m){let out=''
 for(const q of textPieces(root)){
  if(q.to<=m.from||q.from>=m.to)continue
  out+=q.object?'$'+q.n.dataset.tex.trim()+'$':q.n.data.slice(Math.max(0,m.from-q.from),m.to-q.from)
 }
 return out.trim()
}
function markGroup(id,on){document.querySelectorAll('[data-key="'+id+'"]').forEach(n=>n.classList.toggle('hot',on))}
function activate(n,id,other){
 n.dataset.key=id;n.setAttribute('role','button');n.tabIndex=0
 n.onfocus=n.onmouseenter=()=>markGroup(id,true)
 n.onblur=n.onmouseleave=()=>markGroup(id,false)
 const click=()=>{
  if(writing){editMark(id);return}
  const peer=document.querySelector(other+'[data-key="'+id+'"]')
  if(!peer)return
  peer.focus({preventScroll:true})
  const r=peer.getBoundingClientRect()
  if(r.top<70||r.bottom>innerHeight-8)peer.scrollIntoView({block:'center'})
 }
 n.onclick=e=>{if(!getSelection().isCollapsed&&e.detail)return;e.preventDefault();e.stopPropagation();click()}
 n.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();click()}}
}
function paint(root,marks,indices){
 for(const m of marks.slice().sort((a,b)=>(b.to-b.from)-(a.to-a.from))){
   const pieces=textPieces(root)
   let last=true
   for(let j=pieces.length-1;j>=0;j--){
     const {n,from,to,object}=pieces[j]
     if(to<=m.from||from>=m.to||!n.parentNode)continue
     const x=tag('span','mark')
     if(object){n.replaceWith(x);x.append(n);if(n.dataset.display==='1')x.classList.add('eqmark')}
     else{
      const end=Math.min(m.to,to)-from,start=Math.max(m.from-from,0)
      if(end<n.length)n.splitText(end)
      const text=start?n.splitText(start):n
      text.replaceWith(x);x.append(text)
     }
     if(last&&m.note&&indices.has(m.id))x.dataset.count=indices.get(m.id)
     if(m.note||writing){
      activate(x,m.id,'.note')
      if(!last)x.tabIndex=-1
      x.setAttribute('aria-label',(writing?'编辑标记':'查看批注')+' '+(indices.get(m.id)||''))
     }else x.classList.add('plain')
     last=false
   }
 }
}
function makeOriginal(b,k,idx){
 const box=tag('section','original')
 const rubric=tag('div','tag')
 const source=b.section||('第 '+(k+1)+' 段')
 rubric.append(tag('b','','原文'),link(source+(b.page?' · 第 '+b.page+' 页':''),citeURL(b)))
 const root=tag('div','source')
 root.id='source-'+k;root.dataset.block=k
 root.innerHTML=md.render(b.raw)
 const han=(b.raw.match(/\p{Script=Han}/gu)||[]).length
 if(han>=Math.min(3,b.raw.length))root.classList.add('cn')
 if(b.raw.length>350)root.classList.add('dense')
 if(!plain)paint(root,b.marks,idx)
 box.append(rubric,root);return box
}
function explain(b,k){
 const box=tag('section','explain')
 const kind=tag('div','kind')
 kind.append(tag('b','','我的解读'))
 if(writing)kind.append(btn('修改',()=>why(k),'link'))
 box.append(kind)
 if(b.subtitle)box.append(tag('h2','',b.subtitle))
 const p=tag('div','prose');p.innerHTML=md.render(b.why);box.append(p)
 return box
}
function render(anchor){
 const orig=anchor!=null?el('p-'+anchor)?.getBoundingClientRect().top:null
 visible('bubble',false);pending=null
 obs?.disconnect()
 document.body.classList.toggle('writing',writing)
 el('read').setAttribute('aria-pressed',String(!writing));el('edit').setAttribute('aria-pressed',String(writing))
 txt('title',book.title);el('title').classList.toggle('long',book.title.length>27)
 el('citation').replaceChildren()
 const title=tag('cite',/\p{Script=Han}/u.test(book.ref)?'cn':'',book.ref)
 const ref=link('',citeURL());ref.prepend(title)
 el('citation').append(ref)
 if(book.by)el('citation').append(tag('span','',book.by))
 visible('how',writing);visible('backup',writing);visible('download',writing)
 visible('plain',!writing);txt('plain',plain?'显示解读':'只看原文')
 txt('railt',writing?'原文目录':'本篇')
 const flow=el('flow'),toc=el('toc')
 flow.replaceChildren();toc.replaceChildren()
 const idx=new Map()
 const included=book.blocks.filter(b=>b.included)
 const shown=writing?book.blocks:included
 el('download').disabled=!included.length
 for(const b of shown)for(const m of b.marks.slice().sort((a,b)=>a.from-b.from)){
  if(m.note&&!idx.has(m.id))idx.set(m.id,idx.size+1)
 }
 const printed=new Set()
 let order=0,lastSection=null
 for(const [j,b] of shown.entries()){
   const k=uid(b),pair=tag('section','pair')
   pair.id='p-'+k
   const heading=writing||plain?(b.section||('第 '+(k+1)+' 段')):b.subtitle||b.section||('摘录 '+(j+1))
   if(!writing||heading!==lastSection){
    const a=tag('a');a.href='#p-'+k;a.append(tag('i','',num(++order)),tag('span','',heading));toc.append(a);lastSection=heading
   }
   pair.append(makeOriginal(b,k,idx))
   const notes=tag('aside','notes')
   if(!plain)for(const m of b.marks.slice().sort((a,b)=>a.from-b.from)){
    if(!m.note||printed.has(m.id))continue
    printed.add(m.id)
    const n=tag('div','note')
    n.append(tag('i','',idx.get(m.id)),tag('span','',m.note));activate(n,m.id,'.mark')
    n.title=writing?'修改批注':'回到原句'
    notes.append(n)
   }
   if(notes.childElementCount){
    notes.prepend(tag('div','noteTitle','批注'));pair.append(notes)
   }
   if(writing){
    const actions=tag('div','manage')
    const include=btn(b.included?'已入稿 · 移出':'选入成稿',()=>{
     const group=related(k),includeNow=!b.included
     group.forEach(n=>book.blocks[n].included=includeNow)
     dirty=true;render(k)
     say(book.blocks[k].included?'已加入成稿':'已移出成稿，原段和批注仍保留在写作页')
    },b.included?'used':'')
    actions.append(include,btn('整段批注',()=>onWhole(k)))
    if(!b.why)actions.append(btn('写解读',()=>why(k),'link'))
    pair.append(actions)
   }
   if(!plain&&b.why)pair.append(explain(b,k))
   flow.append(pair)
 }
 if(!shown.length){
  const box=tag('div','empty');box.append(tag('h2','','这篇文章还没有选入原文。'),btn('回到原文，选一段写批注 →',()=>el('edit').click(),'link'));flow.append(box)
 }
 const links=[...toc.children]
 const track=()=>{
  const active=links.filter(l=>el(l.hash.slice(1))?.getBoundingClientRect().top<innerHeight*.42).at(-1)||links[0]
  links.forEach(l=>l.setAttribute('aria-current',String(l===active)))
 }
 if(links.length){obs=new IntersectionObserver(track,{rootMargin:'0px 0px -58% 0px'});for(const l of links)obs.observe(el(l.hash.slice(1)));track()}
 if(orig!=null&&el('p-'+anchor))scrollBy(0,el('p-'+anchor).getBoundingClientRect().top-orig)
}
function related(k){
 const ids=new Set([k])
 for(const index of ids){
   const marks=book.blocks[index].marks
   book.blocks.forEach((b,n)=>{if(b.marks.some(m=>marks.some(o=>m.id===o.id)))ids.add(n)})
 }
 return ids
}
function mode(on){
 if(writing===on)return
 const current=[...document.querySelectorAll('.pair')].find(n=>n.getBoundingClientRect().bottom>100&&n.getBoundingClientRect().top<innerHeight)
 const k=current?+current.id.slice(2):null
 writing=on;plain=false;render()
 if(scrollY>140&&k!==null&&el('p-'+k))el('p-'+k).scrollIntoView({block:'start'})
 else scrollTo(0,0)
}
el('edit').onclick=()=>mode(true)
el('read').onclick=()=>mode(false)
el('plain').onclick=()=>{plain=!plain;render()}
el('theme').onclick=()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='light'?'dark':'light'
document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'

