// Local-only Events worker harness. Run the static build first with Node 24.
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFile, mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {dashboard} from '../src/event-admin-worker.mjs';

const host = '127.0.0.1:8764';
const origin = 'http://' + host;
const password = process.env.NORX_LOCAL_OWNER_PASSWORD;
if (!password || password.length < 16) throw Error('Set NORX_LOCAL_OWNER_PASSWORD to a unique local password of at least 16 characters.');
const digest = value => createHash('sha256').update(value).digest();
const expected = digest('Basic ' + Buffer.from('owner:'+password).toString('base64'));
const directory = await mkdtemp(join(tmpdir(),'norx-events-demo-'));
const db = new DatabaseSync(join(directory,'demo.sqlite'));
db.exec("CREATE TABLE next_run (id INTEGER PRIMARY KEY CHECK(id=1), title TEXT, start TEXT, place TEXT, status TEXT, closed INTEGER)");
const dist = fileURLToPath(new URL('../dist/',import.meta.url));
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const admin = '/admin/events/';
const server = createServer(async (req,res) => {
  res.setHeader('Cache-Control','no-store');
  const end = (code,data='') => {res.statusCode=code;res.end(data);};
  try {
    if (req.headers.host !== host) return end(403);
    const path = new URL(req.url,origin).pathname;
    if (path.startsWith('/admin/')) {
      if (!timingSafeEqual(expected,digest(req.headers.authorization || ''))) {
        res.setHeader('WWW-Authenticate','Basic realm="Local synthetic Events"');
        return end(401);
      }
      if (path===admin && req.method==='GET') {
        const page = dashboard(true,true,true);
        for (const [k,v] of page.headers) res.setHeader(k,v);
        return end(200,await page.text());
      }
      if (path!==admin+'next-run') return end(404);
    }
    if (path===admin+'next-run' || path==='/api/events/next-run') {
      res.setHeader('Content-Type','application/json');
      if (req.method==='GET') {
        const query = 'SELECT title,start,place,status,closed FROM next_run';
        const rows = db.prepare(path.startsWith(admin)?query:query+" WHERE status='published'").all();
        return end(200,JSON.stringify(rows.map(row=>({...row,closed:Boolean(row.closed),organizer:'NORX'}))));
      }
      if (path!==admin+'next-run' || req.method!=='POST') return end(405);
      if (req.headers.origin!==origin || req.headers['content-type']!=='application/json') return end(403);
      let size=0; const chunks=[];
      for await (const chunk of req) {size+=chunk.length;if(size>4096)return end(413);chunks.push(chunk);}
      let row;try {row=JSON.parse(Buffer.concat(chunks));} catch {return end(400);}
      if (!row || typeof row.title!=='string' || !row.title.trim() || row.title.length>80 ||
        typeof row.place!=='string' || !row.place.trim() || row.place.length>120 ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(row.start) || !Number.isFinite(Date.parse(row.start+':00+07:00')) ||
        typeof row.closed!=='boolean' || !['draft','published','cancelled'].includes(row.status)) return end(400);
      db.prepare('INSERT OR REPLACE INTO next_run VALUES (1,?,?,?,?,?)').run(row.title.trim(),row.start,row.place.trim(),row.status,Number(row.closed));
      return end(200,'{"saved":true}');
    }
    if (req.method!=='GET' || !(/^\/assets\//.test(path) || ['/','/events/','/events/move-kids-2026/','/shop.js'].includes(path))) return end(404);
    const file = resolve(dist,'.'+path+(path.endsWith('/')?'index.html':''));
    if (!file.startsWith(resolve(dist)+sep)) return end(404);
    const content=await readFile(file);
    res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');
    end(200,content);
  } catch(error) {end(error.code==='ENOENT'?404:503);}
});
server.listen(8764,'127.0.0.1',()=>console.log(origin+admin));
