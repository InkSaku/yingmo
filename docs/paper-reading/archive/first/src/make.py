from pathlib import Path
from fontTools import subset
import io,base64,re
qa=Path(__file__).resolve().parent
repo=qa.parents[4]
target=qa.parent
starter=repo.joinpath('.agents/skills/yingmo-monograph-ui/assets/prototype-starter.html').read_text()
out=starter[:starter.index('.hdr-right')].replace('页面原型 · 映墨 Monograph UI 起手母本','文献精读 · 映墨').replace('  position: fixed;', '  position: sticky;')
out=re.sub('<link .*?\n|/\\* .*?\\*/','',out)
out+= (qa/'style.css').read_text()+'</style></head>\n'
svg=repo.joinpath('web/public/mark.svg').read_text()
svg='<svg viewBox="164 104 768 768" width="27" height="27" aria-hidden="true">'+svg[svg.index('<path'):]
out+=(qa/'page.html').read_text().replace('@@logo@@',svg)
out+='<script>\n'+(qa/'work.js').read_text()+'\n</script>\n</body></html>'
fs=repo.joinpath('web/node_modules/@fontsource')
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
(target/'index.html').write_text(out.replace('<style>','<!--\n'+licenses+'\n-->\n<style>\n'+fonts))
