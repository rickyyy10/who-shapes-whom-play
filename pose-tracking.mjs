export async function loadPoseModel() {
  const {FilesetResolver,PoseLandmarker}=await import('./vendor/mediapipe/vision_bundle.mjs');
  const wasm=new URL('./vendor/mediapipe/wasm',import.meta.url);
  const files=await FilesetResolver.forVisionTasks(wasm.href);
  for(const name of ['full','lite']) {
    try {
      const modelAssetPath=new URL('./models/pose_landmarker_'+name+'.task',import.meta.url).href;
      const detector=await PoseLandmarker.createFromOptions(files,{
        baseOptions:{modelAssetPath,delegate:'CPU'},runningMode:'VIDEO',numPoses:1,
        minPoseDetectionConfidence:.55,minPosePresenceConfidence:.55,minTrackingConfidence:.55,
      });
      return {name,detectForVideo:(image,now)=>detector.detectForVideo(image,now),close:()=>detector.close()};
    } catch(error) {
      if(name==='lite')throw error;
      console.warn('Full pose model unavailable, using local lite model.',error);
    }
  }
}

// The caller allows only one frame in flight. Drop intervening video frames
// instead of building a queue of poses that no longer match the player.
async function openPoseWorker() {
  const worker=new Worker(new URL('./pose-worker.js?v=53',import.meta.url));
  let pending=null,closed=false,failure=null;
  function fail(error) {
    failure=error;pending?.reject(error);pending=null;
  }
  function close() {
    closed=true;worker.terminate();fail(new Error('Pose worker closed'));
  }
  worker.onerror=event=>fail(new Error(event.message||'Pose worker failed'));
  worker.onmessageerror=()=>fail(new Error('Unreadable pose result'));
  worker.onmessage=({data})=>{
    if(!pending)return;
    if(data.type==='error')pending.reject(new Error(data.message));
    else pending.resolve(data);
    pending=null;
  };
  function request(message,transfer=[]) {
    return new Promise((resolve,reject)=>{
      if(failure){reject(failure);return;}
      pending={resolve,reject};
      try {worker.postMessage(message,transfer);}
      catch(error){fail(error);}
    });
  }
  const timer=setTimeout(()=>fail(new Error('Pose model initialization timed out')),20000);
  try {
    const {name}=await request({type:'init'});
    return {name,close,async detectForVideo(video,now) {
      const image=await createImageBitmap(video);
      try {
        if(closed)throw failure;
        const {result}=await request({type:'frame',image,now},[image]);
        return result;
      } finally {image.close();}
    }};
  } catch(error) {close();throw error;}
  finally {clearTimeout(timer);}
}

export async function createPoseTracker() {
  if(typeof Worker==='undefined'||typeof createImageBitmap==='undefined')return loadPoseModel();
  let worker;
  try {worker=await openPoseWorker();}
  catch(error){console.warn('Pose worker unavailable, using local inference.',error);return loadPoseModel();}
  let closed=false,local=null;
  return {
    get name(){return local?.name??worker.name;},
    async detectForVideo(video,now) {
      if(local)return local.detectForVideo(video,now);
      try {return await worker.detectForVideo(video,now);}
      catch(error) {
        if(closed)throw error;
        worker.close();
        console.warn('Pose worker stopped, switching to local inference.',error);
        const detector=await loadPoseModel();
        if(closed){detector.close();throw error;}
        local=detector;
        // The video may have advanced while the fallback model was loading.
        return {landmarks:[],worldLandmarks:[]};
      }
    },
    close(){closed=true;worker.close();local?.close();},
  };
}
