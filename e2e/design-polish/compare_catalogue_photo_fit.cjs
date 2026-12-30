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
