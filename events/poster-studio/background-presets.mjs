// [Luna] Shared preset manifest for the isolated Poster Studio candidates.
// No photo is shown until its thumbnail loads; the asset set is AI illustration.
export const PRESETS=Object.freeze([
 ["road-morning","เมืองยามเช้า","road"],["river","ริมแม่น้ำ","road"],["rice-field","ถนนกลางทุ่งนา","road"],["motion","Motion","road"],
 ["forest","ทางวิ่งในป่า","trail"],["ridge","สันเขาทะเลหมอก","trail"],["tea","ไร่ชาบนดอย","trail"],["red-earth","ทางดินแดง","trail"]
].map(Object.freeze));
export function presetUrl(id,thumb=false){
 if(!PRESETS.some(x=>x[0]===id))return null;
 return new URL("./backgrounds/"+id+(thumb?"-thumb":"")+".webp",import.meta.url).href;
}
export async function presetImage(id){const url=presetUrl(id);if(!url)throw Error("ไม่พบภาพ");const img=new Image();img.src=url;await img.decode();return img}

// Use a small static manifest so the UI never requests non-existent images.
export async function availablePresets(){try{const r=await fetch(new URL("./backgrounds/manifest.json",import.meta.url),{credentials:"same-origin"});if(!r.ok)return [];const m=await r.json();if(m.version!==1||!Array.isArray(m.available))return [];return PRESETS.filter(p=>m.available.includes(p[0]))}catch{return []}}
