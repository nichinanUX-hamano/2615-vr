import {link,mark,beginLink} from './link-mode.js'
import * as T from 'three'

// The controls and input rays share local-floor coordinates under the same rig.
export async function setupXR({r,scene,cam,animate,rig,originOffset,move,change,loadPlan,restore,select,points}){
 let linkSpace=null
 const space=()=>linkSpace||r.xr.getReferenceSpace()
 const button=document.querySelector('#vr'),hint=document.querySelector('small')
 const status=text=>{hint.textContent=text}
 const help='左トリガーで昼夜　／　右で次の視点　／　グリップでメニュー'
 const fail=text=>{button.hidden=true;status('ドラッグで見回す　｜　'+text)}
 if(!isSecureContext)return fail('VRはHTTPSで開いてください')
 if(!navigator.xr||!await navigator.xr.isSessionSupported('immersive-vr').catch(()=>false))return fail('VRはQuestブラウザまたはLink接続時に利用できます')
 button.hidden=false;status(help)
 if(link){button.textContent='VR内見（Link）';mark('supported')}
 const params=new URLSearchParams(location.search)
 r.xr.setReferenceSpaceType('local-floor')
 r.xr.setFramebufferScaleFactor(params.get('quality')==='low'?.66:.85)
 const cv=document.createElement('canvas');cv.width=1280;cv.height=710
 const ctx=cv.getContext('2d'),map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace
 map.minFilter=T.LinearFilter;map.generateMipmaps=false
 const overlay={depthTest:false,depthWrite:false,transparent:true,toneMapped:false}
 const panel=new T.Mesh(new T.PlaneGeometry(1.12,.62125),new T.MeshBasicMaterial({...overlay,map}))
 rig.add(panel);panel.renderOrder=101;panel.visible=false
 const ray=new T.Raycaster(),origin=new T.Vector3(),dir=new T.Vector3(),q=new T.Quaternion()
 const beam=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3(0,0,-1)]),new T.LineBasicMaterial({...overlay,color:0xffdfbb,opacity:.84}))
 const dot=new T.Mesh(new T.SphereGeometry(.008,10,6),new T.MeshBasicMaterial({...overlay,color:0xffac61}))
 rig.add(beam,dot);beam.renderOrder=102;dot.renderOrder=103
 const labels=Array.from(select.options,o=>o.textContent)
 const items=labels.map((name,i)=>[42+i*242,160,228,118,name])
 items.push([42,305,228,96,'昼'],[284,305,228,96,'夜'],[680,305,256,96,'閉じる'],[951,305,287,96,'VRを終了'])
 let session=null,opening=false,hover=-1,menu=false,anchor=false,first=true,last=0,count=0,fps='',frames=0
 const body=document.body
 const ids=['A','B','C']
 ;['A　ナチュラル','B　インダストリアル','C　和モダン'].forEach((name,i)=>items.push([42+405*i,434,383,103,name]))
 document.addEventListener('planstatus',()=>{if(menu)draw()})
 function draw(){
  ctx.clearRect(0,0,1280,710)
  function fill(x,y,w,h,c){ctx.fillStyle=c;ctx.beginPath();ctx.roundRect(x,y,w,h,28);ctx.fill()}
  function text(str,x,y,size,color,align='center'){
   ctx.fillStyle=color;ctx.font='600 '+size+'px system-ui,sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(str,x,y)
  }
  fill(0,0,1280,710,'rgba(31,29,26,.97)')
  text('LIXIL    /    '+(body.dataset.plan||'')+'   海辺のLDK',48,84,44,'#fff3e4','left')
  text(fps,1224,84,32,'#decbb6','right')
  items.forEach(([x,y,w,h,name],i)=>{
   const on=(i>=9&&ids[i-9]===body.dataset.plan)||i===select.selectedIndex||i===(body.dataset.time==='day'?5:6)
   fill(x,y,w,h,i===hover?'#f5ac65':on?'#fff3e4':'#494640')
   text(name,x+w/2,y+h/2,35,on||i===hover?'#35261b':'#fff')
  })
  text(body.dataset.loading?body.dataset.loading+'案を読み込んでいます…':body.dataset.error?'読み込み失敗　再度選択してください':'トリガーで決定     ・     グリップで閉じる',640,614,32,'#decbb6')
  map.needsUpdate=true
 }
 function toggle(open){
  menu=open;anchor=open;hover=-1
  panel.visible=dot.visible=beam.visible=false
  body.dataset.menu=String(open)
  if(open)draw()
 }
 toggle(false)
 function aim(frame,source){
  if(!source?.targetRaySpace||!panel.visible)return -1
  const pose=frame.getPose(source.targetRaySpace,space())
  if(!pose)return -1
  origin.copy(pose.transform.position);q.copy(pose.transform.orientation)
  dir.set(0,0,-1).applyQuaternion(q)
  panel.updateWorldMatrix(true,false)
  ray.set(origin.clone().applyMatrix4(rig.matrixWorld),dir.clone().transformDirection(rig.matrixWorld))
  const hit=ray.intersectObject(panel,false)[0]
  if(!hit)return -1
  beam.visible=dot.visible=true;beam.position.copy(origin);beam.quaternion.copy(q);beam.scale.z=hit.distance
  dot.position.copy(origin).addScaledVector(dir,hit.distance)
  const x=hit.uv.x*1280,y=(1-hit.uv.y)*710
  return items.findIndex(([a,b,w,h])=>x>=a&&x<=a+w&&y>=b&&y<=b+h)
 }
 function choose(e){
  if(!menu){
   if(e.inputSource.handedness==='left')change(body.dataset.time!=='night')
   else move((select.selectedIndex+1)%points.length)
   return
  }
  const k=aim(e.frame,e.inputSource)
  if(k<0)return
  if(k>=9){loadPlan(ids[k-9]);return}
  if(k<5)move(k)
  else if(k<7)change(k===6)
  else if(k===8)session.end().catch(()=>toggle(true))
  toggle(false)
 }
 function update(t,frame){
  if(!frame||!session||(!linkSpace&&!r.xr.isPresenting))return
  const pose=frame.getViewerPose(space())
  if(!pose)return
  const head=pose.transform.position
  if(first){
   first=false
   // Keep room-scale offsets relative to the point where the tour began.
   originOffset.set(head.x,0,head.z);move(select.selectedIndex)
  }
  if(anchor){
   dir.set(0,0,-1).applyQuaternion(pose.transform.orientation);dir.y=0;dir.normalize()
   panel.position.copy(head).addScaledVector(dir,1.36);panel.position.y-=.262125
   panel.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),dir.negate())
   panel.visible=true;anchor=false
  }
  if(menu){
   beam.visible=dot.visible=false
   let k=-1
   for(const source of session.inputSources){k=aim(frame,source);if(k>=0)break}
   if(k!==hover){hover=k;draw()}
  }
  if(!last)last=t
  count++;frames++
  if(frames===3)body.dataset.stereo=String(pose.views.length)
  if(t-last>=1000){
   fps=Math.round(1000*count/(t-last))+' fps';last=t;count=0
   if(menu)draw()
  }
 }
 function reset(){
  session=null;toggle(false);first=true;frames=count=last=0;fps=''
  button.disabled=false;button.textContent=link?'VR内見（Link）':'VR内見';body.dataset.xr='idle';delete body.dataset.stereo
  restore();if(link)r.setAnimationLoop(animate);status(help)
 }
 r.xr.addEventListener('sessionend',reset)
 body.dataset.xr='idle'
 button.onclick=async()=>{
  if(opening)return
  if(session){await session.end();return}
  opening=true;button.disabled=true;button.textContent='接続中…'
  try{
   mark('request')
   if(link)r.setAnimationLoop(null)
   session=await navigator.xr.requestSession('immersive-vr',link?{}:{requiredFeatures:['local-floor']})
   mark('granted')
   session.addEventListener('select',choose)
   session.addEventListener('squeeze',()=>toggle(!menu))
   if(link)await beginLink(session,r,scene,cam,update,v=>linkSpace=v,reset)
   else await r.xr.setSession(session)
   if(!session)return
   status(help)
   button.disabled=false;button.textContent='VRを終了';body.dataset.xr='active'
  }catch(e){
   if(session)await session.end().catch(()=>{})
   mark("error-"+e.name);reset();status(e.name==='NotAllowedError'?'VRの利用が許可されませんでした。ブラウザの権限を確認してください。':'VRを開始できませんでした（'+e.name+'）。床の設定と接続を確認してください。')
  }finally{opening=false}
 }
 return update
}


