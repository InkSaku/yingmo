{
const dir=join(plan.outDir,'tutorial')
mkdirSync(dir,{recursive:true})
await emulate({w:1400,h:966,reducedMotion:'reduce'},send)
await navigate(plan.url,send,evaluate)
await settle(evaluate)
await evaluate(`(()=>{
 const d=document.createElement('div');d.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:9999'
 d.innerHTML='<div id="guideFocus" style="position:absolute;outline:2px solid #1b1a17;outline-offset:5px;box-shadow:0 0 0 5px #fbfaf6aa;display:none"></div><div id="guideCursor" style="position:absolute;transform:translate(-3px,-3px);width:22px;height:30px;filter:drop-shadow(0 1px 2px #0003)"><svg viewBox="0 0 24 32" width="22" height="30"><path d="M2 2L21 20L13 20L18 29L13 31L8 21L2 27Z" stroke="white" stroke-width="1.65" fill="#121210"/></svg></div><div id="guideLabel" style="position:absolute;inset:auto 0 0;height:74px;display:flex;align-items:center;justify-content:center;font:400 24px/1.5 PingFang SC,system-ui;background:#181815;color:#fbfaf6;letter-spacing:1px"></div>'
 d.id='overlayDemo';document.body.append(d)
})()`)
let index=0,x=700,y=195
const snap=async(count=1)=>{
 const {data}=await send('Page.captureScreenshot',{format:'png'})
 const png=Buffer.from(data,'base64')
 for(let i=0;i<count;i++)writeFileSync(join(dir,String(index++).padStart(4,'0')+'.png'),png)
}
const label=async txt=>evaluate('el("guideLabel").textContent='+JSON.stringify(txt))
const box=async key=>evaluate(`(()=>{
 const key=${JSON.stringify(key)}
 let r
 if(key==="Transformer"){
   const range=document.createRange(),s=work.firstChild,a=s.data.indexOf(key);range.setStart(s,a);range.setEnd(s,a+key.length);r=range.getBoundingClientRect()
 }else r=document.querySelector(key).getBoundingClientRect()
 const h=Math.min(r.height,32), w=r.width
 return {x:r.x+w/2, y:r.y+r.height/2, w,h}
})()`)
const show=async b=>{
 const a=b?{display:'block',left:(b.x-b.w/2)+'px',top:(b.y-b.h/2)+'px',width:b.w+'px',height:b.h+'px'}:{display:'none'}
 await evaluate('(()=>{Object.assign(el("guideFocus").style,'+JSON.stringify(a)+')})()')
}
const move=async(tx,ty,n)=>{
 const sx=x,sy=y
 for(let i=1;i<=n;i++){
  const t=1-(1-i/n)**3
  x=sx+(tx-sx)*t;y=sy+(ty-sy)*t
  await evaluate('(()=>{const s=el("guideCursor").style;s.left='+x+'+"px";s.top='+y+'+"px"})()')
  await snap()
 }
}
const press=async(key,txt,hold=13)=>{
 const b=await box(key)
 console.log(index,key,b)
 if(b.y>880||b.y<5)throw new Error('位置超出录屏')
 await label(txt);await show(b)
 await move(b.x+Math.min(15,b.w/4),b.y+8,8)
 await snap(hold)
 for (const type of ['mousePressed','mouseReleased']) {
   await send('Input.dispatchMouseEvent',{type,x:b.x,y:b.y,button:'left',clickCount:1})
   if(type==='mousePressed')await snap(2)
 }
 await evaluate("(document.querySelector('dialog[open]')||document.body).append(el('overlayDemo'))");await show(null);await settle(evaluate);await snap(5)
}
await press('#load','01　点「导入 Markdown」，准备好一份 .md 文件')
const open=await box('#openFile')
await label('02　选择文件，也可以直接把 Markdown 粘贴进来')
await show(open);await move(open.x,open.y,8);await snap(11)
const {root:{nodeId}}=await send('DOM.getDocument')
const {nodeId:input}=await send('DOM.querySelector',{nodeId,selector:'#file'})
await send('DOM.setFileInputFiles',{files:[join(root,'试写.md')],nodeId:input})
await sleep(220);await show(null)
if(!await evaluate("el('src').value.includes('行宽')"))throw Error('file')
await snap(9)
const own=await box('#own')
await move(own.x,own.y,5)
await evaluate("el('own').focus()")
for(const text of ['每行字','越少，','读得','越快吗？']){await send('Input.insertText',{text});await snap(2)}
await press('#importOK','填好自己的文章标题，点「开始写批注」',9)
if(!await evaluate("book.blocks.length===5 && book.ref==='纸上的距离'"))throw Error('file parse')
const [A,B]=await evaluate("(()=>{const t=selSource(0).querySelector('p').firstChild;function pt(i,right){const r=document.createRange();r.setStart(t,i);r.setEnd(t,i+1);const b=r.getBoundingClientRect();return {x:right?b.right-1:b.left+1,y:b.top+b.height/2}}return [pt(0,false),pt(t.data.indexOf('开头。')+2,true)]})()")
await label('03　按住鼠标拖选，选一个词、半句或整句都可以')
await move(A.x,A.y,8)
await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,buttons:1,...A})
for(let i=1;i<=15;i++){
 x=A.x+(B.x-A.x)*i/15;y=A.y+(B.y-A.y)*i/15
 await evaluate('(()=>{const s=el("guideCursor").style;s.left='+x+'+"px";s.top='+y+'+"px"})()')
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x,y});await snap()
}
await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...B})
await sleep(200)
console.log('选区',A,B,await evaluate("textOf(pending)"))
await snap(6)
await press('#addNote','04　松开鼠标，点浮窗中的「写批注」',9)
await label('给这句话留一条简短的旁注')
for(const text of ['从行尾','移到','下一行','开头，','这个动作','叫「回行」。']){await send('Input.insertText',{text});await snap(2)}
await press('#ok','点「记下」，批注就会出现在原文旁边',8)
await snap(10)
await press('#p-0 .manage button:last-child','05　想展开讲，在同一段下面点「写解读」',10)
await evaluate("el('subtitle').focus()")
await label('写自己的小标题和正文，可以用 Markdown 和公式')
for(const text of ['把窗口','拖窄','试试']){await send('Input.insertText',{text});await snap(3)}
await evaluate("el('entry').focus()")
for(const text of ['把这段话','排成两行，','再排成四行。','每次回行的距离','确实短了，','可你需要回行','几次？','同样一段话，','现在要从行尾','找三次行首。']){await send('Input.insertText',{text});await snap(2)}
await press('#ok','点「放在段下」，解读就接在原段后面',8)
await press('#read','06　点「读成稿」，看看读者会看到什么',10)
if(!await evaluate("document.querySelectorAll('.pair').length===1 && document.querySelector('.note') && document.querySelector('.explain') && !getMD().includes('估算')"))throw Error('export')
await label('原文居中，短批注在旁边，自己的解读在下方')
await move(1160,665,9);await snap(30)
console.log(index)
}
