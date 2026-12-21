import * as T from 'three'
export const link=new URLSearchParams(location.search).get('link')==='1'
export function mark(stage){
 if(!link)return
 document.body.dataset.stage=stage
 if(location.hostname==='127.0.0.1')fetch('./index.html?stage='+encodeURIComponent(stage),{cache:'no-store'}).catch(()=>{})
}
export async function beginLink(session,r,scene,cam,tick,setSpace,onEnd){
 const gl=r.getContext()
 let alive=true,target,frames=0
 session.addEventListener('end',()=>{
  alive=false
  r.setRenderTarget(null);target?.dispose();setSpace(null);onEnd();mark('ended')
 },{once:true})
 mark('compatible')
 if(!gl.getContextAttributes().xrCompatible)await gl.makeXRCompatible()
 if(!alive)return
 mark('layer')
 const layer=new XRWebGLLayer(session,gl,{antialias:false,framebufferScaleFactor:.55})
 session.updateRenderState({baseLayer:layer,depthNear:.045,depthFar:90})
 mark('space')
 const local=await session.requestReferenceSpace('local')
 if(!alive)return
 const space=local.getOffsetReferenceSpace(new XRRigidTransform({y:-1.51}))
 setSpace(space)
 target=new T.WebGLRenderTarget(layer.framebufferWidth,layer.framebufferHeight,{colorSpace:r.outputColorSpace})
 target.isXRRenderTarget=true;target.scissorTest=true
 mark('waiting-pose')
 session.requestAnimationFrame(draw)
 function draw(time,frame){
  if(!alive)return
  try{
   const pose=frame.getViewerPose(space)
   if(pose){
    if(!frames)mark('drawing')
    tick(time,frame)
    r.setRenderTargetFramebuffer(target,layer.framebuffer)
    for(const eye of pose.views){
     const v=layer.getViewport(eye)
     target.viewport.set(v.x,v.y,v.width,v.height)
     target.scissor.copy(target.viewport);r.setRenderTarget(target)
     cam.matrix.fromArray(eye.transform.matrix).decompose(cam.position,cam.quaternion,cam.scale)
     cam.projectionMatrix.fromArray(eye.projectionMatrix)
     cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
     r.render(scene,cam)
    }
    r.setRenderTarget(null)
    if(++frames===1||frames===30)mark('frames-'+frames)
   }
   session.requestAnimationFrame(draw)
  }catch(e){console.error(e);mark('draw-error-'+e.name);session.end()}
 }
}
