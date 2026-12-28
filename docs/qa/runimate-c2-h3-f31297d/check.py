import concurrent.futures,subprocess,hashlib,pathlib
def check(p):
 a=subprocess.run(['curl','-sSL','--max-time','20','-D','-','-o','preview'+p.replace('/','_'),'https://candidate-runimate-c2-h3-norx-crafting-movement.norx-craftingmovement.workers.dev'+p],capture_output=True)
 h=[s for s in a.stdout.decode().splitlines() if 'noindex' in s.lower() or s.startswith('HTTP/')]
 f=pathlib.Path('preview'+p.replace('/','_')).read_bytes()
 print(p,h,'noindex' in f.lower().decode(errors='ignore'),f==pathlib.Path('web'+p+('index.html' if p.endswith('/') else '')).read_bytes())
with concurrent.futures.ThreadPoolExecutor(4) as e:list(e.map(check,['/','/events/','/community/','/story/','/home-terrain/','/woven-stride/','/help/','/cart/','/assets/editorial/v9-header.js','/assets/editorial/v9-header.css','/assets/editorial/norx-ds.css']))
