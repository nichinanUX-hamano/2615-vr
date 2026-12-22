import {link,mark,beginLink} from './link-mode.js'
import {setupXR} from './xr.js'
import {sewing} from './sewing.js'
import * as T from 'three'
import {planManager,finishMaterial} from './plans.js'
const $=id=>document.getElementById(id), select=document.querySelector('select')
const r=new T.WebGLRenderer({antialias:!link}), scene=new T.Scene(),cam=new T.PerspectiveCamera(55,1,.025,90),rig=new T.Group()
r.xr.enabled=!link
const originOffset=new T.Vector3()
document.body.prepend(r.domElement)
scene.add(rig);rig.add(cam)
function resize(){
 if(r.xr.isPresenting)return
 r.setPixelRatio(link?Math.min(1,1280/innerWidth):Math.min(devicePixelRatio,1.5));r.setSize(innerWidth,innerHeight)
 cam.aspect=innerWidth/innerHeight;cam.fov=Math.max(54,Math.min(82,2*Math.atan(.957/cam.aspect)*180/Math.PI));cam.updateProjectionMatrix()
}
resize();addEventListener('resize',resize)
let yaw=0,pitch=0,night=false,view=0
const points=[[0,0,0],[-.56,-3.21,.98],[1.16,-2.18,-.68],[-.54,-5.85,Math.PI],[1.63,-2.794,1.21]]
function move(i){
 view=select.selectedIndex=i
 const [x,z,a]=points[i];rig.position.set(x,0,z);rig.rotation.y=a;rig.position.sub(originOffset.clone().applyQuaternion(rig.quaternion))
 yaw=0;pitch=i===0?-.031:i===4?-.48:-.11;if(!r.xr.isPresenting)look()
}
function look(){cam.position.set(0,1.246,0);cam.rotation.set(pitch,yaw,0,'YXZ')}
addEventListener('keydown',e=>{
 if(e.key.toLowerCase()==='h')document.querySelectorAll('header,footer').forEach(el=>el.style.visibility=el.style.visibility==='hidden'?'':'hidden')
})
move(0);select.onchange=()=>move(select.selectedIndex)
const canvas=r.domElement
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId)
canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){yaw+=e.movementX*.004;pitch=T.MathUtils.clamp(pitch+e.movementY*.004,-1.45,1.45);look()}}
async function start(){
 const loader=new T.TextureLoader()
 const [sky,bay]=await Promise.all(['sea.jpg','bay.png'].map(url=>loader.loadAsync(url)))
 let active='',maps=[],surfaces=[]
 sky.colorSpace=T.SRGBColorSpace
 const dome=new T.Mesh(new T.SphereGeometry(55,64,32),new T.MeshBasicMaterial({map:sky,side:T.BackSide}))
 dome.scale.x=-1;dome.rotation.y=.76;scene.add(dome)
 // Same curved plate, framing and UVs as the Cycles camera.
 const vista=new T.PlaneGeometry(1,1,96,1)
 const pos=vista.attributes.position,uv=vista.attributes.uv
 for(let i=0;i<pos.count;i++){
 const a=(uv.getX(i)-.436)*1.79
 pos.setXYZ(i,42*Math.sin(a),5.92+36*(uv.getY(i)-.5),-4-40*Math.cos(a))
 }
 bay.colorSpace=T.SRGBColorSpace;bay.repeat.y=.484
 scene.add(new T.Mesh(vista,new T.MeshBasicMaterial({map:bay,side:T.DoubleSide})))
 const tv=bay.clone();tv.repeat.set(.47,.27);tv.offset.set(.48,.32)
 const light={value:1}
 const strip=document.createElement('canvas');strip.width=512;strip.height=256
 const metal=strip.getContext('2d'),grad=metal.createLinearGradient(0,0,0,256)
 ;['#bfa58c','#423d39','#ffe8ca','#bda68f','#392f28','#251e1a','#ede5dc','#796d63','#302927'].forEach((c,i)=>grad.addColorStop(i/8,c))
 metal.fillStyle=grad;metal.fillRect(0,0,512,256)
 for(const x of [26,145,262,395]){
 metal.fillStyle='#e8f5ff';metal.fillRect(x,52,61,85)
 metal.fillStyle='#25221e';metal.fillRect(x+31,52,4,85)
 }
 const env=new T.CanvasTexture(strip);env.colorSpace=T.SRGBColorSpace;env.mapping=T.EquirectangularReflectionMapping
 function polish(mat,floor){
 mat.customProgramCacheKey=()=>floor?'oakGloss':'glassRim'
 mat.onBeforeCompile=shader=>{
 shader.uniforms.sunlight=light
 shader.vertexShader='varying vec3 worldP;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nworldP=(modelMatrix*vec4(transformed,1.)).xyz;')
 shader.fragmentShader='varying vec3 worldP; uniform float sunlight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',(floor?
 `vec3 ray=worldP-cameraPosition;
 float t=(-6.47-worldP.z)/min(-.001,ray.z);
 vec2 atWindow=worldP.xy+t*ray.xy*vec2(1.,-1.);
 float w=(1.-smoothstep(2.82,3.68,abs(atWindow.x)))*smoothstep(.05,.48,abs(atWindow.x-.23))*(1.-smoothstep(1.98,2.7,atWindow.y))*smoothstep(.0,.48,t)*step(ray.z,0.);
 float fres=pow(max(0.,1.-abs(normalize(ray).y)),1.85);
 // Filter the window reflection across the brushed oak finish.
 float stray=exp(-.97*abs(atWindow.x+.52))*smoothstep(0.,.5,t)*step(ray.z,0.);
 outgoingLight+=stray*sunlight*fres*vec3(.22,.26,.34);
 float rough=clamp(.76+diffuseColor.g*.67,.62,1.04);
 float x=atWindow.x+.12*(rough-.78);
 float bar=min(min(abs(x+.68),abs(x-1.26)),min(abs(x+2.64),abs(x-2.5)));
 float frame=.58+.42*smoothstep(.015,.18,bar);
 float sky=smoothstep(.62,1.97,atWindow.y);
 float shimmer=.92+.08*sin(33.*worldP.x+diffuseColor.r*9.);
 float visibility=smoothstep(.013,.19,outgoingLight.g);
 vec3 ambient=mix(vec3(.34,.45,.59),vec3(.83,.92,1.08),sky);
 outgoingLight+=w*fres*sunlight*ambient*rough*frame*shimmer*(.41+.66*visibility);
 // Project the principal mullions along the daylight direction.
 float sx=worldP.x-(6.47+worldP.z)*.354;
 float edgeDist=min(abs(sx+.68),min(abs(sx+2.64),abs(sx-1.26)));
 float sunPatch=smoothstep(.025,.095,edgeDist)*smoothstep(.19,.32,abs(sx-.23))*(1.-smoothstep(2.62,3.17,abs(sx)));
 float reach=smoothstep(-4.59,-3.65,-worldP.z-6.47);
 outgoingLight+=vec3(.155,.141,.119)*sunPatch*reach*visibility*sunlight*sunlight;
 float highlight=exp(-2.8*pow(abs(x+1.41),2.))*w;
 outgoingLight+=highlight*fres*vec3(1.,.83,.58)*sunlight*visibility*.41;
 outgoingLight+=vec3(.92,.59,.32)*.062*exp(-6.*abs(x+1.91))*w*frame;
`:
 `vec3 normalG=normalize(cross(dFdx(worldP),dFdy(worldP)));
 float rim=pow(1.-abs(dot(normalG,normalize(worldP-cameraPosition))),2.);
 diffuseColor.a=.055+.62*rim;
 outgoingLight+=rim*vec3(.74,.64,.47);`)+'\n#include <opaque_fragment>')
 }
 }

 // A small repeatable weave, mipmapped for oblique VR views.
 const side=512,pixels=new Uint8Array(side*side*4)
 let seed=344
 function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296-.5}
 const warp=Array.from({length:128},rand),weft=Array.from({length:128},rand)
 const yarn=Array.from({length:16384},rand)
 for(let j=0;j<side;j++)for(let i=0;i<side;i++){
 const a=i>>2,b=j>>2,cross=(a+b)%2===0
 const curve=Math.sin((.5+(cross?i:j)%4)*Math.PI/4)
 const tone=(cross?warp[a]:weft[b])*43+yarn[a+128*b]*105
 const v=Math.min(255,Math.max(44,135+61*curve+.63*tone+rand()*39))
 pixels.set([v,v*.988,v*.976,255],(j*side+i)*4)
 }
 const fabric=new T.DataTexture(pixels,side,side)
 fabric.wrapS=fabric.wrapT=T.RepeatWrapping;fabric.repeat.set(7.25,7.25);fabric.anisotropy=4
 fabric.generateMipmaps=true;fabric.minFilter=T.LinearMipmapLinearFilter;fabric.magFilter=T.LinearFilter;fabric.needsUpdate=true
 function prepare({id,model,textures,surfaces}){
 model.scene.traverse(o=>{
 if(!o.isMesh)return
 const old=o.material,n=old.name,group=o.parent.name
 const mat=o.material=new T.MeshBasicMaterial({color:old.color,map:old.map,side:T.DoubleSide})
 if(old.map){textures.add(old.map);old.map.anisotropy=4}
 old.dispose()
 finishMaterial(n,mat,light)
 if(n==='Bronze'&&id==='B'){
  mat.envMap=env;mat.combine=T.AddOperation;mat.reflectivity=.19
  mat.color.set(0x201c19)
 }
 if(n==='Nickel'&&id==='B')mat.color.set(0x44403b)
 if(['Linen','Wool','Taupe'].includes(n)){mat.map=fabric
 const geo=o.geometry,uv=geo.attributes.uv,cols=[]
 for(let i=0;i<uv.count;i++){
 const id=Math.floor(uv.getX(i)),seams=sewing[id]
 let f=1
 if(seams){
 const a=(uv.getX(i)-id)*2/.75-1,b=(1-uv.getY(i))*2/.75-1
 let shade=0
 seams.forEach(([c,slope,len,r],j)=>{
 const t=[1-a,1+a,1-b,1+b][j%4],q=j%4<2?b:a
 const g=(q-c-t*slope-.026*Math.sin(12*t+j))/(r*(1+t))
 shade+=Math.exp(-g*g-(t*t)/(len*len))*(1-1.65*g*g-.55*g)
 })
 f=Math.max(.47,Math.min(1.28,1-shade*(id>=44?.34:.18)))
 f*=1-.2*Math.exp(-35*(1-Math.max(Math.abs(a),Math.abs(b))))
 // Restore real-world thread scale after reading the pattern coordinates.
 uv.setXY(i,a*(id>=44?.104:.19),b*(id>=32?.1:.18))
 }
 cols.push(f,f,f)
 }
 geo.setAttribute('color',new T.Float32BufferAttribute(cols,3));mat.vertexColors=true
 mat.color.multiplyScalar(n==='Linen'?1.87:1.58)}
 if(n==='Leaves'||n==='Sage'){
 const geo=o.geometry,normal=geo.attributes.normal,xyz=geo.attributes.position,cols=[]
 for(let i=0;i<normal.count;i++){
 const v=.22+.73*Math.abs(normal.getY(i))+.28*Math.sin(xyz.getX(i)*34+xyz.getZ(i)*12)
 cols.push(v,v*1.08,v*.82)
 }
 geo.setAttribute('color',new T.Float32BufferAttribute(cols,3));mat.vertexColors=true
 }
 if(n==='Floor')polish(mat,true)
 if(['Linen','Taupe','Wool','Quartz','Oak','Plaster'].includes(n)){
 mat.customProgramCacheKey=()=>n
 mat.onBeforeCompile=shader=>{
 shader.uniforms.sunlight=light
 shader.vertexShader='varying vec3 wp; varying vec3 normW;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nwp=(modelMatrix*vec4(transformed,1.)).xyz; normW=normalize(mat3(modelMatrix)*normal);')
 const kind=['Linen','Taupe','Wool'].includes(n)?'cloth':n==='Plaster'?'wall':'hard'
 const code=n==='Wool'?`
 vec2 fibre=wp.xz*365.;
 float grain=fract(52.982*fract(dot(floor(fibre),vec2(.06711,.00583))))-.5;
 float blend=1.-smoothstep(1.8,4.8,length(fwidth(fibre)));
 outgoingLight*=1.17+.94*grain*blend;
 outgoingLight+=vec3(.068,.052,.04)*sunlight;
 `:kind==='cloth'?`
 float edge=pow(1.-abs(dot(N,V)),3.);
 float sunSide=clamp(-N.z+.32,0.,1.);
 float drape=step(5.88,-wp.z)*step(2.84,abs(wp.x));
 float grazing=pow(max(0.,dot(N,normalize(vec3(-.5,.62,-.84)))),1.55);
 float mass=clamp(.53+grazing*.75,.56,1.20);
 outgoingLight*=mix(.82+mass*.25,mass,.54*sunlight);
 outgoingLight+=diffuseColor.rgb*(.022+.22*edge+.097*sunSide+.29*drape+.11*grazing)*(.34+.66*sunlight);
 `:kind==='wall'?`
 outgoingLight+=vec3(.12,.108,.096)*sunlight*smoothstep(2.3,2.68,wp.y);
 `:`
 vec3 R=reflect(-V,N);
 float gloss=pow(max(0.,-R.z),6.)*smoothstep(.0,.18,R.y);
 float cone=pow(max(0.,dot(R,normalize(vec3(-1.91,1.6,-3.86)-wp))),16.);
 outgoingLight+=vec3(.92,.86,.77)*(.078*gloss*sunlight+.055*cone);
 `
 shader.fragmentShader='varying vec3 wp; varying vec3 normW; uniform float sunlight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>','vec3 N=normalize(normW); vec3 V=normalize(cameraPosition-wp);\n'+code+'\n#include <opaque_fragment>')
 }
 }
 if(n==='Glass'){polish(mat,false);mat.transparent=true;mat.opacity=.17;mat.depthWrite=false}
 if(n==='Glow')mat.color.set(0xffe1a6)
 if(n==='Nickel'){mat.envMap=env;mat.reflectivity=.89;mat.combine=T.MixOperation;mat.color.set(0x5a5041)}
 if(n==='Screen'){const geo=o.geometry,p=geo.attributes.position;geo.computeBoundingBox();const min=geo.boundingBox.min,max=geo.boundingBox.max;for(let k=0;k<p.count;k++)geo.attributes.uv.setXY(k,(p.getZ(k)-min.z)/(max.z-min.z),(p.getY(k)-min.y)/(max.y-min.y));mat.map=tv;mat.color.set(0x91919d)}
 surfaces.push({mat,group,n,color:mat.color.clone()})
 })
 }
 // Small additive lamp halos, depth-tested against the interior.
 const spriteCanvas=document.createElement('canvas');spriteCanvas.width=spriteCanvas.height=96
 const brush=spriteCanvas.getContext('2d'),halo=brush.createRadialGradient(48,48,0,48,48,48)
 halo.addColorStop(0,'rgba(255,195,124,.88)');halo.addColorStop(.23,'rgba(255,157,63,.31)');halo.addColorStop(1,'rgba(244,143,53,0)')
 brush.fillStyle=halo;brush.fillRect(0,0,96,96)
 const haze=new T.SpriteMaterial({map:new T.CanvasTexture(spriteCanvas),blending:T.AdditiveBlending,depthWrite:false,transparent:true})
 const lamps=[]
 for(const [x,y,z,w] of [[-1.91,1.59,-3.12,.53],[-1.91,1.59,-3.86,.53],[-1.91,1.59,-4.6,.53],[3.526,.67,-5.09,.84]]){
 const lamp=new T.Sprite(haze);lamp.position.set(x,y,z);lamp.scale.setScalar(w);scene.add(lamp);lamps.push(lamp)
 }
 function change(value){
 haze.opacity=value?.91:.53
 lamps[3].position.set(...(active==='C'?[3.081,.353,-5.257]:[3.526,.67,-5.09]))
 for(let i=0;i<3;i++)lamps[i].visible=active!=='B' 
 night=value;light.value=night?.22:1;tv.offset.y=night?.064:.564
 $('day').setAttribute('aria-pressed',!night);$('night').setAttribute('aria-pressed',night)
 bay.offset.y=night?.006:.506;dome.material.color.set(night?0x405786:0xffffff)
 for(const {mat,group,n,color} of surfaces){
 if(n==='Lattice'){mat.color.set(night?0xffc474:0xffe4ac);continue}
 if(n==='Bronze'&&active==='B')mat.reflectivity=night?.11:.22
 if(group!=='Details'){
 if(n==='Oak')mat.color.setRGB(...(active==='B'?[.49,.49,.52]:active==='C'?[1.17,1.22,1.12]:[1.08,1.24,1.39]))
 if(n==='Floor')mat.color.setRGB(...(active==='B'?[.69,.91,1.17]:active==='C'?[1.06,1.21,1.26]:[1.03,1.29,1.58]))
 mat.lightMap=maps[(group==='Room'?0:2)+Number(night)]
 mat.lightMapIntensity=night?3.35:5.08
 if(n==='Oak')mat.lightMapIntensity*=active==='C'?.99:.85
 if(n==='Leather')mat.lightMapIntensity*=night?1.46:1.18
 if(n==='Concrete')mat.lightMapIntensity*=night?1.34:1.16
 if(n==='Quartz')mat.lightMapIntensity*=1.31
 }else if(n==='Nickel')mat.reflectivity=active==='B'?(night?.29:.48):(night?.53:.92);else if(n!=='Glow')mat.color.copy(color).multiplyScalar(night?.38:1)
 }
 document.body.dataset.time=night?'night':'day'
 }
 const loadPlan=planManager(scene,prepare,bundle=>{
  active=bundle.id;maps=bundle.maps;surfaces=bundle.surfaces;change(night)
 })
 const initial=new URLSearchParams(location.search).get('plan')?.toUpperCase()
 await loadPlan(['B','C'].includes(initial)?initial:'A')
 $('day').onclick=()=>change(false);$('night').onclick=()=>change(true)
 if(active)$('info').hidden=true
 let tick
 function animate(time,frame){tick?.(time,frame);r.render(scene,cam)}
 r.setAnimationLoop(animate)
 mark('ready')
 tick=await setupXR({r,scene,cam,animate,rig,originOffset,move,change,loadPlan,select,points,restore:()=>{originOffset.set(0,0,0);move(view);resize()}})
}
start().catch(e=>{$('info').textContent='読み込みに失敗しました。'+e.message;console.error(e)})



