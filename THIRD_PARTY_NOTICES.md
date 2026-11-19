# Third party notices

This prototype bundles MediaPipe Tasks Vision 1.0.1 and the MediaPipe Pose Landmarker Full and Lite models.

- MediaPipe: https://github.com/google-ai-edge/mediapipe
- Package: https://www.npmjs.com/package/@mediapipe/tasks-vision
- License: Apache License 2.0
- Pose Landmarker model: https://developers.google.com/mediapipe/solutions/vision/pose_landmarker
- Full model (float16, version 1): https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task
- Hand Landmarker (float16, version 1), bundled locally: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
- Hand task documentation: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/web_js



## Three.js

Three.js 0.169.0 is bundled locally in vendor/three.module.js.
The matching r169 GLTFLoader.js and BufferGeometryUtils.js addons are also bundled in vendor; only their import paths are adapted for local loading.
Source: https://github.com/mrdoob/three.js/tree/r169
License: MIT. Full license: vendor/THREE-LICENSE.txt.
