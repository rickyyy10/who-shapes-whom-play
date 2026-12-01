// MediaPipe's WASM loader uses importScripts, so this is a classic worker.
const moduleReady=import('./pose-tracking.mjs?v=53');
let model;
self.onmessage=async({data})=>{
  try {
    if(data.type==='init') {
      const {loadPoseModel}=await moduleReady;
      model=await loadPoseModel();
      self.postMessage({type:'ready',name:model.name});
    } else if(data.type==='frame') {
      const {landmarks,worldLandmarks}=model.detectForVideo(data.image,data.now);
      self.postMessage({type:'result',result:{landmarks,worldLandmarks}});
    }
  } catch(error) {self.postMessage({type:'error',message:String(error)});}
  finally {data.image?.close();}
};
