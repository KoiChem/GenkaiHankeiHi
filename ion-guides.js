// Coordinates are expressed in cell units. A segment may belong to more than
// one face; retain every facing normal, but never draw the segment twice.
const IonGuides = (() => {
    function segmentsFor(grid, stage, cut, type) {
        if (!stage) return [];
        const nx=grid ? 2:1, ny=grid===2 ? 2:1, nz=nx;
        const segments = new Map();
        function add(a,b,role,n) {
            const key=[a.join(','),b.join(',')].sort().join('|');
            let s=segments.get(key);
            if(!s){s={a,b,role,normals:[]};segments.set(key,s);}
            if(!s.normals.some(v=>v.every((x,i)=>x===n[i])))s.normals.push(n);
        }
        for(let x=0;x<nx;x++) for(let y=0;y<ny;y++) for(let z=0;z<nz;z++){
            const cell=[x,y,z];
            for(let axis=0;axis<3;axis++)for(const side of [0,1]){
                const normal=[0,0,0]; normal[axis]=2*side-1;
                const p=(u,v)=>{const a=cell.slice();a[axis]+=side;a[(axis+1)%3]+=u;a[(axis+2)%3]+=v;return a;};
                const corners=[p(0,0),p(1,0),p(1,1),p(0,1)];
                corners.forEach((a,i)=>add(a,corners[(i+1)%4],'frame',normal));
                if(stage===2){add(corners[0],corners[2],'diagonal',normal);add(corners[1],corners[3],'diagonal',normal);}
            }
            if(cut && stage===2 && x===z){
                const n=[1,0,-1],p=(u,v)=>[x+u,y+v,z+u];
                const section=(u,v,s,t,role='diagonal')=>add(p(u,v),p(s,t),role,n);
                // Reuse existing lines at the perimeter, also facing the cut.
                section(0,0,1,0);section(0,1,1,1);
                section(0,0,0,1,'frame');section(1,0,1,1,'frame');
                section(0,0,1,1);section(0,1,1,0);
                if(type==='ZnS'){
                    section(.5,0,.5,1,'frame');section(0,.5,1,.5,'frame');
                    section(0,.5,.5,0);section(1,.5,.5,0);
                }
            }
        }
        return Array.from(segments.values());
    }
    function needsSliceClip(s, diagonalPlane) {
        // Endpoints are cell-bounded. Only an actual diagonal slice may trim a tube.
        // Clipping a tube through its own axis would erase its front-facing half.
        return !!diagonalPlane && !(s.a[0]===s.a[2] && s.b[0]===s.b[2]);
    }
    // Batch by material and the planes that can see this line. The camera
    // can then hide a whole batch without rebuilding geometry during orbit.
    function populate(THREE,group,segments,a,diagonalPlane,gray){
        const grouped=new Map();
        for(const s of segments){
            const faces=s.normals.map(n=>({n,d:n.reduce((v,c,i)=>v+c*s.a[i],0)}))
                .sort((u,v)=>u.n.join(',').localeCompare(v.n.join(',')));
            const trim=needsSliceClip(s,diagonalPlane);
            const k=s.role+trim+JSON.stringify(faces);
            if(!grouped.has(k))grouped.set(k,{role:s.role,faces,trim,segments:[]});
            grouped.get(k).segments.push(s);
        }
        const tmp=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),p=new THREE.Vector3(),q=new THREE.Vector3();
        for(const g of grouped.values()){
            const batch=new THREE.Group();
            batch.userData.normals=g.faces.map(f=>new THREE.Vector3(...f.n));
            // Any segment midpoint is on all defining planes for this batch.
            batch.userData.center=new THREE.Vector3(...g.segments[0].a).lerp(new THREE.Vector3(...g.segments[0].b),.5).multiplyScalar(a);
            for(const halo of (gray?[false,true]:[false])){
                const radius=g.role==='frame' ? (.0025+(halo?.0018:0))*.75 : .00175+(halo?.0009:0);
                const geo=new THREE.CylinderGeometry(1,1,1,8,1);
                const mat=new THREE.MeshBasicMaterial({color:halo?0xe9ecef:(g.role==='frame'?0x38698a:0x8e3b50),
                    side:halo?THREE.BackSide:THREE.FrontSide,clippingPlanes:g.trim?[diagonalPlane]:[]});
                const mesh=new THREE.InstancedMesh(geo,mat,g.segments.length);
                mesh.frustumCulled=false;
                g.segments.forEach((s,i)=>{
                    p.fromArray(s.a).multiplyScalar(a);q.fromArray(s.b).multiplyScalar(a);
                    tmp.position.copy(p).lerp(q,.5);const length=q.distanceTo(p);
                    tmp.quaternion.setFromUnitVectors(up,q.sub(p).normalize());
                    tmp.scale.set(radius*a,length,radius*a);tmp.updateMatrix();
                    mesh.setMatrixAt(i,tmp.matrix);
                });
                batch.add(mesh);
            }
            group.add(batch);
        }
    }
    return {segmentsFor,needsSliceClip,populate};
})();
if(typeof module!=='undefined')module.exports=IonGuides;
