// يفك أصول الصور المحفوظة base64 (لأن دفع GitHub عبر الأداة نصي فقط) إلى ملفاتها الأصلية.
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
for(const dir of ['assets','icons']){const d=path.join(root,dir); if(!fs.existsSync(d))continue;
 for(const name of fs.readdirSync(d)){if(!name.endsWith('.b64'))continue;
  const out=path.join(d,name.slice(0,-4));
  if(!fs.existsSync(out)) fs.writeFileSync(out,Buffer.from(fs.readFileSync(path.join(d,name),'utf8').trim(),'base64'));}}
console.log('Musashi manga assets restored');
