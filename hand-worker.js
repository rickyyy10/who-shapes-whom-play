// The bundled MediaPipe WASM loader calls importScripts, so this must remain a
// classic worker. Dynamic import supplies the ES module API inside that worker.
const vision=import('./vendor/mediapipe/vision_bundle.mjs');
let model;
self.onmessage=async({data})=>{
  if(data.type==='init') {
    try {
      const {HandLandmarker,FilesetResolver}=await vision;
      const files=await FilesetResolver.forVisionTasks(new URL('./vendor/mediapipe/wasm',self.location.href).href);
      model=await HandLandmarker.createFromOptions(files,{
        baseOptions:{modelAssetPath:new URL('./models/hand_landmarker.task',self.location.href).href,delegate:'CPU'},
        runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.6,minHandPresenceConfidence:.6,minTrackingConfidence:.6,
      });
      self.postMessage({type:'ready'});
    }catch(error){self.postMessage({type:'error',message:String(error)});}
  } else if(data.type==='frame') {
    try {
      const result=model.detectForVideo(data.image,data.now);
      self.postMessage({type:'result',now:data.now,result});
    }catch(error){self.postMessage({type:'frame-error',message:String(error)});}
    finally{data.image.close();}
  }
};
