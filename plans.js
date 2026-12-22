import * as T from 'three'
import {GLTFLoader} from './lib/GLTFLoader.js'
import {link} from './link-mode.js'

const labels={A:'ナチュラル',B:'インダストリアル',C:'和モダン'}
export function planManager(scene,prepare,apply){
 const buttons=[...document.querySelectorAll('#plans button')]
 const body=document.body,info=document.getElementById('info')
 let current,busy=false
 function notify(id,error=false){
  body.dataset.loading=error?'':id
  body.dataset.error=error?id:''
  info.hidden=!id
  info.textContent=error?id+'案を読み込めません。もう一度選択してください。':id+'案を読み込んでいます…'
  buttons.forEach(b=>b.disabled=busy)
  document.dispatchEvent(new Event('planstatus'))
 }
 function release(bundle){
  if(!bundle)return
  if(bundle.model){
   scene.remove(bundle.model.scene)
   bundle.model.scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})
  }
  for(const tex of bundle.textures)tex.dispose()
 }
 async function loadPlan(id){
  if(busy||id===current?.id)return
  busy=true;notify(id)
  const dir=id==='A'?'':id+'/',loader=new T.TextureLoader()
  const next={id,textures:new Set(),surfaces:[]}
  try{
   const files=['giRoom1','giRoom2','giFurniture1','giFurniture2']
   const results=await Promise.allSettled([new GLTFLoader().loadAsync(dir+id+'.glb'),...files.map(n=>loader.loadAsync(dir+(link?'link/'+n+'.jpg':n+(id==='A'?'.png':'.webp'))))])
   const [model,...gi]=results.map(r=>r.value)
   next.model=model;next.maps=gi
   gi.forEach(t=>{if(t)next.textures.add(t)})
   const failed=results.find(r=>r.status==='rejected')
   if(failed)throw failed.reason
   for(const m of gi){
    if(!link){
     const c=document.createElement('canvas');c.width=m.image.width;c.height=m.image.height
     const ctx=c.getContext('2d');ctx.filter=c.width===2048?'blur(.85px)':'blur(.66px)'
     ctx.drawImage(m.image,0,0);m.image=c
    }
    m.flipY=false;m.channel=1;m.colorSpace=T.SRGBColorSpace
    await new Promise(resolve=>setTimeout(resolve,0))
   }
   prepare(next)
   scene.add(model.scene)
   apply(next)
   release(current);current=next
   body.dataset.plan=id
   document.getElementById('title').textContent=id+'　'+labels[id]
   buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.id===id))
   busy=false;notify('')
  }catch(e){
   release(next);busy=false;notify(id,true);console.error(e)
  }
 }
 buttons.forEach(b=>b.onclick=()=>loadPlan(b.dataset.id))
 return loadPlan
}

export function finishMaterial(n,mat,light){
 if(n==='Lattice'){mat.color.set(0xffdb96);return}
 if(!['Concrete','Leather','Paper'].includes(n))return
 mat.customProgramCacheKey=()=>n
 mat.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 xyz; varying vec3 wn;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nxyz=position;wn=normal;')
  const code=n==='Concrete'?`
  vec2 xy=abs(wn.y)>.7?xyz.xz:vec2(xyz.z+xyz.x,xyz.y);
  float gr=.0;
  for(int j=0;j<4;j++){
   vec2 p=xy*2.15;vec2 a=floor(p),f=smoothstep(vec2(0.),vec2(1.),fract(p));
   vec4 h=fract(sin(vec4(dot(a,vec2(34.5,57.1)))+vec4(0.,34.5,57.1,91.6))*4675.5);
   gr+=mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y)-.5;xy=xy*3.21+2.14;
  }
  outgoingLight*=.98+.23*gr;
  `:n==='Leather'?`
   vec3 N=normalize(wn),V=normalize(cameraPosition-xyz);
   float rim=pow(max(0.,1.-abs(dot(N,V))),3.);
   float spec=pow(max(0.,dot(reflect(-V,N),normalize(vec3(-.25,.45,-1.)))),9.);
   float grain=fract(sin(dot(floor((xyz.xy+xyz.z)*496.),vec2(9.11,43.3)))*3786.33);
   outgoingLight=outgoingLight*(1.32+.18*grain)+vec3(.98,.91,.8)*(.075*rim+.23*spec)*(.21+.79*sunlight);
  `:'outgoingLight+=vec3(.18,.124,.059)*(.6+.4*sunlight);'
  shader.uniforms.sunlight=light
  shader.fragmentShader='varying vec3 xyz; varying vec3 wn; uniform float sunlight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',code+'\n#include <opaque_fragment>')
 }
}
