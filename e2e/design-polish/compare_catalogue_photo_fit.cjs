const fs=require('node:fs');const assert=require('node:assert/strict');
const before=JSON.parse(fs.readFileSync('before/measurements.json'));
const after=JSON.parse(fs.readFileSync('after/measurements.json'));
const report={checked:0,failures:[]};
for(const original of before){
 const next=after.find(r=>r.name===original.name);
 try{
  assert.equal(original.status,'PASS');assert.equal(next?.status,'PASS');
  if(original.kind==='hero'){
   const a=original.measurements,b=next.measurements;
   assert.equal(a.source,b.source);assert.equal(a.text,b.text);
   for(const key of Object.keys(a.geometry)){
    if(a.geometry[key]===null){assert.equal(b.geometry[key],null);continue;}
    for(const dim of ['x','y','width','height'])assert.ok(Math.abs(a.geometry[key][dim]-b.geometry[key][dim])<=2,key+'.'+dim+' changed');
   }
  }else if(original.kind==='catalogue'){
   assert.deepEqual(original.measurements.map(x=>[x.id,x.original]),next.measurements.map(x=>[x.id,x.original]));
   if(process.env.MOBILE_FULL_PHOTO==='1' && original.width<=767){
    for(let i=0;i<original.measurements.length;i++){
     const a=original.measurements[i],b=next.measurements[i];
     assert.equal(b.fit,'cover','phone window is filled by the photo itself');
     assert.ok(!b.ambient&&b.transform==='none','no blurred matte or extra zoom');
     assert.ok(b.content.replace(/\s+/g,' ').trim().startsWith(a.content.replace(/\s+/g,' ').trim()),'all prior listing text retained; actual seller may follow');
     // Fixed-frame contract: every card on a phone has the identical photo frame.
     assert.equal(b.fixed,'true','phone card uses the fixed frame');
     assert.ok(Math.abs(b.holder.width-next.measurements[0].holder.width)<=1&&Math.abs(b.holder.height-next.measurements[0].holder.height)<=1,'frame differs between cards');
     assert.ok(b.image.width<=b.holder.width+1&&b.image.height<=b.holder.height+1,'photo exceeds its frame');
     assert.ok(Math.abs(a.card.width-b.card.width)<=2,'card width changed');
     assert.ok(b.actionRects.every(r=>r.height>=43),'action touch targets retained');
     assert.ok(b.contentGap<=6,'no unnecessary whitespace in metadata');
     assert.ok(b.card.height<=Math.max(a.card.height,b.holder.height+18)+2,'no density regression relative to previous mobile card');
    }
   }
   if(process.env.MOBILE_HOME_POLISH==='1' && original.width>=768){
    for(let i=0;i<original.measurements.length;i++){
     const a=original.measurements[i],b=next.measurements[i];
     for(const region of ['card','holder','image','info','actions']){
      for(const dim of ['width','height'])assert.ok(Math.abs(a[region][dim]-b[region][dim])<=2,region+'.'+dim+' changed on desktop/tablet');
     }
    }
   }
  }
  report.checked++;
 }catch(e){report.failures.push({name:original.name,error:String(e)});}
}
if(before.length!==after.length)report.failures.push({error:'incomplete before/after matrix'});
fs.writeFileSync('catalogue-photo-comparison.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));assert.equal(report.failures.length,0);
