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
     const ratio=b.natural[0]/b.natural[1];
     assert.equal(b.fit,'contain','all original pixels remain visible');
     assert.equal(a.content.replace(/\s+/g,' ').trim(),b.content.replace(/\s+/g,' ').trim(),'all listing text retained');
     if(ratio>=1.65){
      assert.ok(b.holder.width>a.holder.width+2,'wide photo column did not expand');
      if(original.width<=540){
       assert.ok(b.context.width>b.holder.width,'secondary information was not redistributed');
       const rowBottom=Math.max(b.holder.y+b.holder.height,b.info.y+b.info.height);
       assert.ok(b.context.y-rowBottom<=9,'unnecessary space below the top row');
       assert.ok(b.actions.y-b.context.y-b.context.height<=9,'unnecessary space above actions');
      }else{
       assert.equal(b.context,null,'wider phone must keep all details beside the photo');
       assert.ok(b.actions.y-Math.max(b.holder.y+b.holder.height,b.info.y+b.info.height)<=9,'unnecessary space above actions');
      }
     }
     if(ratio<1.15){
      assert.ok(Math.abs(a.holder.height-b.holder.height)<=2,'portrait/square height changed');
      assert.ok(Math.abs(a.holder.width-b.holder.width)<=2,'portrait/square width changed');
     }
     assert.ok(Math.abs(a.card.width-b.card.width)<=2,'card width changed');
     assert.ok(Math.abs(a.actionRects[0].height-b.actionRects[0].height)<=2,'button height changed');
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
