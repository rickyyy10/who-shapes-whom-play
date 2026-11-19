// Frame the complete roadside interaction area, even in a narrow window.
export function frameScene(camera,aspect) {
  const halfHeight=Math.max(4.4,6.8/aspect);
  camera.left=-halfHeight*aspect;camera.right=halfHeight*aspect;
  camera.top=halfHeight;camera.bottom=-halfHeight;
  camera.position.set(4.8,7.8,12.5);camera.lookAt(0,.35,2);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
}
