const compact=s=>s.normalize('NFKC').replace(/\s+/g,' ').trim()
const key=s=>compact(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
function pageLines(page,tc){
 const viewport=page.getViewport({scale:1}), {width:W,height:H}=viewport,lines=[]
 tc.items.forEach((item,i)=>{
   const str=item.str?.trim()
   if(!str || item.dir==='ttb')return
   const [a,b,,,u,v]=item.transform
   const [x,y]=viewport.convertToViewportPoint(u,v)
   const [x2,y2]=viewport.convertToViewportPoint(u+a,v+b)
   const h=Math.hypot(x2-x,y2-y)
   if(Math.abs(y2-y)>h*.22 || h<3)return
   const last=lines.at(-1),f=item.fontName,right=x+item.width
   const gap=x-(last?.right||0)
   if(last && Math.abs(last.y-y)<.32*Math.min(last.h,h) && gap> -h && gap<1.9*h && !(last.right<W*.5 && x>W*.5 && gap>1.2*h)){
     if(!last.pad)last.pad=x
     const space=gap>h*.16 || last.trailing || /^\s/.test(item.str)
     last.text+=(space?' ':'')+str
     last.right=right;last.trailing=/\s$/.test(item.str);last.end=i
     if(f!==last.f)last.mixed=true
   }else lines.push({x,y,h,f,i,end:i,right,text:str,trailing:/\s$/.test(item.str),p:page.pageNumber,W,H})
 })
 for(const l of lines)l.text=compact(l.text)
 return lines
}
const joinPart=(a,b)=>a+(/[\u3400-\u9fff]$/.test(a)&&/^[\u3400-\u9fff]/.test(b)||a.endsWith('-')?'':' ')+b
function guessTitle(lines,meta,name){
 const possible=lines.filter(l=>l.y<l.H*.49 && l.text.length>3 && l.x>l.W*.028 && !/^https?:|^arxiv:|^doi:|^\d+$/i.test(l.text))
 const biggest=possible.slice().sort((a,b)=>b.h-a.h||a.y-b.y)[0]
 let t=''
 if(biggest){
  let bottom=biggest.y-biggest.h
  for(const l of possible.filter(l=>Math.abs(l.h-biggest.h)<.45&&l.y>=biggest.y-2).sort((a,b)=>a.y-b.y)){
   if(l.y>bottom+biggest.h*1.85)break
   t=t?joinPart(t,l.text):l.text;bottom=l.y
  }
 }
 const supplied=compact(meta?.info?.Title||'')
 if(supplied && supplied.length>5 && !/^(?:untitled|manuscript|arxiv|microsoft word|anonymous|.*\.pdf$|.*\.docx?$)/i.test(supplied) && (!t||key(supplied)===key(t)||key(possible.map(l=>l.text).join(' ')).includes(key(supplied))))return [supplied,'文件信息']
 if(t)return [t,'首页推断']
 return [name.replace(/\.pdf$/i,''),'文件名']
}
const headingRE=/^((?:[1-9]\d?|[A-Z])(?:\.\d{1,2})*|[IVX]{1,5})[.)]?\s+([\p{L}“‘].{0,134})$/u
function splitHeading(text){
 let m=headingRE.exec(text)
 if(m)return [m[1],m[2]]
 m=/^(第[一二三四五六七八九十百\d]+[章节篇]|[一二三四五六七八九十]+、|[1-9]\d?(?:\.\d+)*\.?)(?=[\u3400-\u9fff])(.{1,68})$/.exec(text.replace(/([章节篇、\d])\s+(?=[\u3400-\u9fff])/g,'$1'))
 return m?[m[1],m[2]]:['',text]
}
function guessHeadings(pages){
 const lines=pages.flat(),hist=new Map(),pos=new Map()
 const metric=l=>l.f+'-'+Math.round(l.h*2)
 const plus=(m,k,n=1)=>m.set(k,(m.get(k)||0)+n)
 for(const l of lines){
   if(l.text.length>14){plus(hist,metric(l),l.text.length);plus(pos,Math.round(l.x))}
 }
 const top=Array.from(hist).sort((a,b)=>b[1]-a[1])[0]?.[0]||'none-20'
 const body=+top.split('-').at(-1)/2
 const candidates=[],freq=new Map()
 for(const rows of pages){
   for(const [idx,l] of rows.entries()){
    if(l.y>l.H*.963||l.y<l.H*.037||l.h<body*.87||l.h>body*2.2)continue
    const [num,first]=splitHeading(l.text)
    const named=/^(abstract|résumé|摘要|摘 要|references|bibliography|参考文献|acknowledg(?:e)?ments?|appendix|附录|引言|结论)$/i.test(l.text)
    if(!named && (/^[A-Z]$/.test(num)&&/^[a-z]/.test(first)||!num||l.f===top.split("-")[0]&&l.h<body*1.04||l.mixed&&l.h<body*1.02||l.text.length>105))continue
    let label=first, after=rows[idx+1]
    if(!named){
     for(let k=1;k<=2&&after;k++){
       if(after.f!==l.f||Math.abs(after.h-l.h)>.4|| Math.min(Math.abs(after.x-(l.pad||l.x)),Math.abs(after.x-l.x))>l.h*.65||after.y-l.y>l.h*1.56*k||after.y-l.y<l.h*.82||splitHeading(after.text)[0])break
       label=joinPart(label,after.text)
       after=rows[idx+1+k]
     }
    }
    if(!named)plus(freq,metric(l))
    const near=[-1,0,1].some(n=>(pos.get(Math.round(l.x)+n)||0)>1)
    candidates.push({...l,num,label,level:num?num.split('.').length:1,named,near})
   }
 }
 return candidates.filter(l=>l.named||l.near&&((freq.get(metric(l))||0)>1||l.h>body*1.04)||l.h>=body*1.13&&l.text.length<82)
}
async function readOutline(d){
 const list=[]
 async function walk(entries,level){
   for(const e of entries||[]){
    try{
     const dest=typeof e.dest==='string'?await d.getDestination(e.dest):e.dest
     if(dest?.length){
       const p=Number.isInteger(dest[0])?dest[0]+1:1+await d.getPageIndex(dest[0])
       if(p>=1&&p<=d.numPages&&e.title?.trim()) {
         const [num,label]=splitHeading(compact(e.title))
         const page=await d.getPage(p),vp=page.getViewport({scale:1})
         const y=dest[1]?.name==='XYZ'&&Number.isFinite(dest[3])?vp.convertToViewportPoint(0,dest[3])[1]:0
         list.push({num,label,p,level,y,H:vp.height,i:0})
       }
     }
    }catch{}
    if(e.items?.length)await walk(e.items,level+1)
   }
 }
 await walk(await d.getOutline().catch(()=>null),1)
 return list
}
async function analyse(d,name,progress=()=>{}){
 const meta=await d.getMetadata().catch(()=>null)
 const outlines=await readOutline(d)
 const pages=[],noText=[]
 for(let n=1;n<=d.numPages;n++){
   progress(n,d.numPages)
   const p=await d.getPage(n)
   const lines=pageLines(p,await p.getTextContent())
   pages.push(lines)
   if(lines.map(l=>l.text).join('').length<12)noText.push(n)
 }
 const [title,titleSource]=guessTitle(pages[0],meta,name)
 const guess=guessHeadings(pages)
 const headings=outlines.length?outlines.map(o=>{
   const match=guess.find(g=>o.p===g.p&&key(o.label)===key(g.label))
   if(match)return {...match,level:o.level,label:o.label}
   const row=pages[o.p-1].find(l=>key(l.text)===key(o.label)||key(splitHeading(l.text)[1])===key(o.label))
   return row?{...o,i:row.i,y:row.y}:o
 }):guess
 const vocabulary=new Set()
 for(const lines of pages)for(const l of lines)for(const m of l.text.toLowerCase().matchAll(/[a-z]+(?:-[a-z]+)*/g))vocabulary.add(m[0])
 return {title,titleSource,vocabulary,headings,fromBookmarks:!!outlines.length,noText,guessed:guess}
}
