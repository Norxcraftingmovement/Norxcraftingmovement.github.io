import json,glob,pathlib
from pathlib import Path
s=sorted(glob.glob('*_.json'))
print(len(s),'pages')
for f in s:
 d=json.load(open(f));w=int(f.split('_')[0]);m=w<800
 bad=[k for k in ['over','curves','words','arrows','errors','noindex','axe'] if d.get(k) and (k!='words' or any('จัดส่ง' not in l for l in d[k]))]
 if d['status']!=200:bad.append('HTTP')
 if 'ตะกร้า' not in d['ax'] or '2' not in d['ax'] or (m and 'เมนู' not in d['ax']):bad.append('AX')
 if len(d['icons'])!=1+m or not all(i[1:3]==[44,44] and i[-1] for i in d['icons']):bad.append('icons')
 if m:
  if not d['closed'] or not all(d[k][1] and d[k][2] and d[k][4]==(k!='esc') for k in ['enter','wrap','esc']):bad.append('focus')
 else:
  if not all(t[1] and t[2] for t in d['tabs']):bad.append('desktop')
 import re
 def lum(rgb):
  vs=[int(v)/255 for v in re.findall(r'\d+',rgb)[:3]]
  return sum(weight*(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for weight,x in zip([.2126,.7152,.0722],vs))
 ratios=[]
 for label,inside,fg,px,style,bg,kb,index,hit,offset,rect,key in d.get('menu',[]):
  a,b=sorted([lum(fg),lum(bg)])
  ratios.append((b+.05)/(a+.05))
  if not(inside and kb and hit and offset=='3px' and px=='2px' and style=='solid' and ratios[-1]>=3):bad.append('menu-'+(label or 'logo'))
 if m and (not ratios or d['menu'][-1][0]!='ปิด'):bad.append('loop')
 if m:
  for direction in ['Tab','Shift+Tab']:
   ids=[x[7] for x in d['menu'] if x[-1]==direction]
   if len(ids)!=18 or set(ids)!=set(range(18)) or ids[-1]!=1:bad.append(direction)
  if d['menu'][18][7]!=0:bad.append('logo')
 t=sum('/assets/track.js' in x for x in d['requests'])
 expected=int('help_' not in f)
 if t!=expected or d['track']!=[expected,expected]:bad.append('track')
 if not expected and any(('/api/' in x or 'shop.js' in x) for x in d['requests']):bad.append('help')
 print(f,bad or 'ok','track',t,'tab stops',len(ratios),'min contrast',round(min(ratios),2) if m else '-',d.get('words'),d.get('story'))
