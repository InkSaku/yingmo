from pathlib import Path
import json,base64,os,re
root=Path(__file__).resolve().parent
os.chdir(root)
src=root.parents[2]/'node_modules/pdfjs-dist'
def enc(f): return base64.b64encode(f.read_bytes()).decode()
def read(f):return Path(f).read_text() if Path(f).exists() else ''
defs={}
licenses=''
for path in [src/'standard_fonts', src/'cmaps',src/'wasm']:
 for p in sorted(path.iterdir()):
  if 'LICENSE' in p.name: licenses+=p.name+'\n'+p.read_text()+'\n'
  elif p.suffix in ('.bcmap','.ttf','.pfb','.wasm') and 'quickjs' not in p.name:defs[p.name]=enc(p)
licenses+=read(src/'LICENSE')
js=read('engine.js')+'\n'+read('app.js')
html=read('page.html') or '<!doctype html><html><meta charset=utf-8><body><input id=file type=file>'
base=Path('../../first/index.html').read_text()
brand=base[base.index('<svg viewBox="164'):base.index('</svg>')+6]
html=html.replace('$$LOGO$$',brand)
style=base[base.index(':root {'):base.index('.site-header {')]+read('style.css')
if Path('page.html').exists():
 fonts=base[base.index('<!--'):base.index(':root {')]
 html=html.replace('<style>',fonts+style)
html+='\n<!-- Bundled PDF.js '+json.loads(read(src/'package.json'))['version']+' and bundled resources\n'+licenses.replace('--','——')+'-->\n'
html+='<script>\n'+r'''
const $=id=>document.getElementById(id)
const bytes=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0))
const makeURL=src=>URL.createObjectURL(new Blob([bytes(src)],{type:'text/javascript'}))
const libReady=import(makeURL('''+json.dumps(enc(src/'build/pdf.min.mjs'))+''')).then(lib=>{
 lib.GlobalWorkerOptions.workerSrc=makeURL('''+json.dumps(enc(src/'build/pdf.worker.min.mjs'))+''')
 return lib
})
const bins='''+json.dumps(defs)+'''
class BinaryDataFactory {
 async fetch({filename}){
  if (!Object.hasOwn(bins,filename)) throw Error('资源不可用')
  return bytes(bins[filename])
 }
}
async function openPDF(data){
 const lib=await libReady
 const task=lib.getDocument({data,BinaryDataFactory,useWorkerFetch:false,disableWorkerRendering:true,enableXfa:false, useSystemFonts:false})
 task.onPassword=()=>{task.destroy()}
 return task.promise
}
const demoData='''+json.dumps(enc(Path('demo.pdf')) if Path('demo.pdf').is_file() else '')+''';
'''+js+'\n</script></body></html>'
Path('../index.html').write_text(html)
print('HTML',len(html))

