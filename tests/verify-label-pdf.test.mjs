import test from "node:test";
import assert from "node:assert/strict";
import {buildPdf} from "../admin-ui/pdf-writer.mjs";
import {verify,parseLabelPdf,grayPng} from "../scripts/verify-label-pdf.mjs";

// A page with a black box `inset` mm from every edge, at the same 300 PPI the Admin exports.
const page=(wMm,hMm,inset)=>{
  const wPx=Math.round(wMm/25.4*300),hPx=Math.round(hMm/25.4*300),gray=new Uint8Array(wPx*hPx).fill(255),d=Math.round(inset/25.4*300);
  for(let y=d;y<hPx-d;y++)for(let x=d;x<wPx-d;x++)gray[y*wPx+x]=0;
  return {wMm,hMm,image:{gray,wPx,hPx}};
};

test("label PDF verifier reads exact page size, 300 PPI and ink margins from the exported bytes",async()=>{
  const buf=Buffer.from(await buildPdf([page(105,148,7),page(210,297,7)]));
  const out=verify(buf);
  assert.equal(out.bytes,buf.length);assert.match(out.sha256_12,/^[0-9a-f]{12}$/);
  assert.deepEqual(out.pages.map(p=>[p.size,p.wMm,p.hMm,p.ppi,p.colorSpace,p.filter,p.clipped]),[["A6",105,148,300,"DeviceGray","FlateDecode",false],["A4",210,297,300,"DeviceGray","FlateDecode",false]]);
  for(const p of out.pages)for(const k of ["left","top","right","bottom"])assert.ok(Math.abs(p.margins[k]-7)<=0.2,k+" "+p.margins[k]);
  assert.deepEqual([...grayPng(parseLabelPdf(buf)[0]).subarray(0,8)],[137,80,78,71,13,10,26,10]);
});

test("label PDF verifier flags clipping, wrong sizes and truncated files",async()=>{
  assert.equal(verify(Buffer.from(await buildPdf([page(105,148,0)]))).pages[0].clipped,true,"ink on the paper edge");
  assert.equal(verify(Buffer.from(await buildPdf([page(100,150,7)]))).pages[0].size,"OTHER");
  const ok=Buffer.from(await buildPdf([page(105,148,7)]));
  assert.throws(()=>verify(ok.subarray(0,ok.length-20)),/truncated|EOF/);
});
