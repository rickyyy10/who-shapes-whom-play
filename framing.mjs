// Frame the complete roadside interaction area, even in a narrow window.
export function frameScene(camera,aspect) {
  const halfHeight=Math.max(5.25,6.8/aspect);
  camera.left=-halfHeight*aspect;camera.right=halfHeight*aspect;
  camera.top=halfHeight;camera.bottom=-halfHeight;
  camera.position.set(4.8,7.8,12.5);camera.lookAt(0,.35,2);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
}

// A short orthographic boom keeps nearby foreground trees behind the viewer.
export function aimAroundMonkey(camera, character, azimuth, elevation) {
  const radius=7.4, horizontal=radius*Math.cos(elevation);
  const {x,z}=character;
  const eye=(character.y??0)+.85;
  camera.position.set(x+horizontal*Math.sin(azimuth),eye+radius*Math.sin(elevation),
    z+horizontal*Math.cos(azimuth));
  camera.lookAt(x,eye,z);
  camera.updateMatrixWorld();
}
