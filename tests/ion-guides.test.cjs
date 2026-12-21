const test = require('node:test');
const assert = require('node:assert/strict');
const {segmentsFor,needsSliceClip} = require('../ion-guides.js');
for (const [grid, edges, faceDs, sliced] of [[0,12,12,1],[1,33,40,2],[2,54,72,4]]) {
  test('grid '+grid+': unique guides and genuine section cells',()=>{
    assert.equal(segmentsFor(grid,0,false,'NaCl').length,0);
    const frame=segmentsFor(grid,1,true,'ZnS');
    assert.equal(frame.length,edges);
    assert.ok(frame.every(s=>s.role==='frame'));
    const faces=segmentsFor(grid,2,false,'NaCl');
    assert.equal(faces.length,edges+faceDs);
    const key = s=>[s.a.join(','),s.b.join(',')].sort().join('|');
    const base = new Set(faces.map(key));
    for(const type of ['NaCl','CsCl','ZnS']){
      const cut=segmentsFor(grid,2,true,type);
      assert.equal(new Set(cut.map(key)).size,cut.length);
      const extra=cut.filter(s=>!base.has(key(s)));
      assert.equal(extra.length,sliced*(type==='ZnS'?6:2));
      assert.ok(extra.every(s=>s.a[0]===s.a[2] && s.b[0]===s.b[2]));
    }
    if(grid)assert.ok(faces.some(s=>s.role==='diagonal' && s.normals.some(n=>s.normals.some(m=>n.every((v,i)=>v===-m[i])))));
  });
}

test('head-on face and section tubes retain color while cut-away geometry is clipped',()=>{
  const ordinaryFace={a:[0,0,1],b:[1,1,1]};
  const onSlice={a:[0,0,0],b:[1,1,1]};
  const awayFromSlice={a:[1,0,0],b:[1,1,0]};
  const cuttingPlane={};
  assert.equal(needsSliceClip(ordinaryFace,null),false);
  assert.equal(needsSliceClip(onSlice,cuttingPlane),false);
  assert.equal(needsSliceClip(ordinaryFace,cuttingPlane),true);
  assert.equal(needsSliceClip(awayFromSlice,cuttingPlane),true);
});
