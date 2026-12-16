from pathlib import Path
import base64,re,html,sys
d=Path('dist')
a=d/'assets'
licenses=[Path('node_modules/three/LICENSE').read_text(),Path('node_modules/@astrologer/ephemera/LICENSE').read_text(),Path('assets/LICENSE-world-atlas').read_text()]
for font in ['IM Fell English','IM Fell English SC','Noto Sans Symbols']:
 name=font.lower().replace(' ','-')
 licenses.append(font+'\n'+(Path('assets')/('LICENSE-'+name)).read_text())
if '--pages' in sys.argv:
 (d/'.nojekyll').touch()
 (d/'licenses.txt').write_text('\n\n'.join(licenses),encoding='utf-8')
 sys.exit(0)
doc=(d/'index.html').read_text()
script=next(a.glob('*.js')).read_text()
def enc(file): return base64.b64encode(file.read_bytes()).decode()
wasm=next(a.glob('*.wasm'))
old='new URL(`'+wasm.name+'`,import.meta.url).href'
assert old in script
script=script.replace(old,'"data:application/wasm;base64,'+enc(wasm)+'"')
style=next(a.glob('*.css')).read_text()
for file in a.glob('*.woff2'):
 style=style.replace('./'+file.name,'data:font/woff2;base64,'+enc(file))
assert '.woff2' not in style
doc=re.sub(r' *<link .*?/>\n| *<link .*?>\n| *<script .*?</script>\n','',doc)
doc=doc.replace('</head>', '<style>'+style+'</style></head>').replace('</body>','<template id="licenses">'+html.escape('\n\n'.join(licenses))+'</template><script type="module">'+script.replace('</script','<\\/script')+'</script></body>')
Path('Astrolabe-Gallery.html').write_text(doc)
