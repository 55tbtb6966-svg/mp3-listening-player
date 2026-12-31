from pathlib import Path
import re
p=Path(__file__).resolve().parent/'index.html'
s=p.read_text(encoding='utf8')
patterns=[r'<!-- PIP_ADDON_CSS_START -->.*?<!-- PIP_ADDON_CSS_END -->',r'<!-- PIP_ADDON_SCRIPT_START -->.*?<!-- PIP_ADDON_SCRIPT_END -->',r'/\* PIP_ADDON_BRIDGE_START:.*?/\* PIP_ADDON_BRIDGE_END \*/',r'/\* PIP_ADDON_MEDIA_START \*/.*?/\* PIP_ADDON_MEDIA_END \*/']
for pat in patterns:
 s,n=re.subn(pat,'',s,flags=re.S)
 if n!=1:raise RuntimeError('Expected exactly one PiP module section; stopped without saving: '+pat)
q=p.with_name('index_without_pip.html');q.write_text(s,encoding='utf8')
print('Created:',q,'(original index.html unchanged; localStorage unchanged)')
