from pathlib import Path
from fontTools import subset
import io,base64,re
qa=Path(__file__).resolve().parent
repo=qa.parents[2]
web=repo/'web/node_modules'
starter=(repo/'.agents/skills/yingmo-monograph-ui/assets/prototype-starter.html').read_text()
out=starter[:starter.index('.hdr-right')].replace('页面原型 · 映墨 Monograph UI 起手母本','文献精读 · 映墨').replace('  position: fixed;', '  position: sticky;')
out=re.sub('<link .*?\n|/\\* .*?\\*/','',out)
out+=(qa/'style.css').read_text()+'</style></head>\n'
svg=(repo/'web/public/mark.svg').read_text()
svg='<svg viewBox="164 104 768 768" width="27" height="27" aria-hidden="true">'+svg[svg.index('<path'):]
out+=(qa/'page.html').read_text().replace('@@logo@@',svg)
out+='@@libs@@<script>\n'+(qa/'code.js').read_text()+'\n'+(qa/'actions.js').read_text()+'\n</script>\n</body></html>'
fs=web/'@fontsource'
fonts=''
for weight in [200,300,400]:
    font=subset.load_font(str(fs/'noto-serif-sc/files'/f'noto-serif-sc-chinese-simplified-{weight}-normal.woff'),subset.Options())
    sel=subset.Subsetter()
    sel.populate(text=out)
    sel.subset(font)
    buf=io.BytesIO()
    font.flavor="woff"
    font.save(buf)
    fonts+="@font-face{font-family:'Noto Serif SC';font-weight:%s;src:url(data:font/woff;base64,%s) format('woff');}\n"%(weight,base64.b64encode(buf.getvalue()).decode())
for style in ['normal','italic']:
    data=(fs/'instrument-serif/files'/f'instrument-serif-latin-400-{style}.woff2').read_bytes()
    fonts+="@font-face{font-family:'Instrument Serif';font-style:%s;src:url(data:font/woff2;base64,%s) format('woff2');}\n"%(style,base64.b64encode(data).decode())
licenses='\n'.join((fs/f/'LICENSE').read_text().replace('--','——') for f in ['noto-serif-sc','instrument-serif'])
kt=web/'katex/dist'
mit=qa.parent/'node_modules/markdown-it'
css=(kt/'katex.min.css').read_text()
def font(m):
 return 'src:url(data:font/woff2;base64,'+base64.b64encode((kt/m[1]).read_bytes()).decode()+') format("woff2")'
css=re.sub(r'src:url\((fonts/[^)]*?woff2)\)[^;}]*',font,css)
licenses+='\n'+(kt.parent/'LICENSE').read_text()+'\n'+(mit/'LICENSE').read_text()
libs='\n'.join('<script>\n'+f.read_text().replace('</script','<\\/script')+'\n</script>' for f in [kt/'katex.min.js',mit/'dist/markdown-it.min.js'])
out=out.replace('@@libs@@',libs).replace('<style>','<!--\n'+licenses+'\n-->\n<style>\n'+fonts+css+'\n')
(qa.parent/'index.html').write_text(out)
print(len(out))
