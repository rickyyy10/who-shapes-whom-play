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

Three.js 0.169.0 is bundled locally in dist/vendor/three.module.js.
The matching r169 GLTFLoader.js and BufferGeometryUtils.js addons are also bundled in dist/vendor; only their import paths are adapted for local loading.
Source: https://github.com/mrdoob/three.js/tree/r169
License: MIT. Full license: dist/vendor/THREE-LICENSE.txt.

## Visitor voice recordings

The three MP3 files in dist/audio are synthetic speech generated for the project's original dialogue using Microsoft Edge neural voices (zh-CN-YunxiNeural and zh-CN-XiaoxiaoNeural) via edge-tts 7.3.1. The user selected the male first line and female second and third lines. The third line is the approved r5 connected take. Source-take identifiers and SHA-256 hashes are retained in dist/audio/selection.json; no speech service is called during gameplay.

## Original character assets

dist/models/macaque_ink_v2.glb is generated from the local editable Blender source in ../output/macaque_ink_v2. Its continuous painted coat texture was created with built-in OpenAI image generation following the user's requested picture-book brushwork; no purchased monkey model or third-party character texture is bundled. The reference image itself is not shipped with the game.


## Visitor shot

The back of the visitor's head, ears and neck in dist/models/visitor-cabin.glb are adapted from the MakeHuman community hm08 base mesh, released under CC0. The cabin, phone, grip and clothing were modeled for this project. [Original mesh](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj) · [Asset license](https://www.makehumancommunity.org/about/license.html).

## Woodland paintings

The following environment textures were generated for this project with built-in OpenAI ImageGen. The prompts are recorded with the shipped files.

- [Mountain horizon](dist/textures/mountain-light.webp) — 四面山林边，群山与阔叶林在雾中逐层退远。宽幅横向油画全景背景，灰绿、赭土和暖灰天空，左侧柔和的午后斜光。天空占上半部，低矮远山的天际线略低于画面中心，底部为远处连续林冠。可见松散的横向笔触与细微画布纹理。画面仅有自然风景，无近景树干、道路、建筑、人物、动物或文字。
- [Forest floor](dist/textures/earth-and-grass.webp) — 可无缝平铺的正俯视油画游戏地表贴图。整幅铺满山林路肩的草甸、裸露的褐色泥土与枯草，干燥的灰橄榄草色、暖灰赭土，色彩温和低饱和。细碎有方向的油画笔触自然成簇，一些浅色小叶片和零星浅灰小砾石，松紧有别，柔和均匀漫射光。约三米见方的地面，无地平线、道路、强阴影、大石、树木、人物、文字或边框，正方形材质贴图。
- [Woodland tree](dist/textures/woodland-oak.webp) — 独立的宽冠山地阔叶树油画素材，完整一株，从根部到树尖，四周留透明空隙，真正透明背景。略弯的灰褐色主干分出能看清的三四根枝干，树冠自然不对称分簇，团块间可透光，底部空透，左上光照，叶片迎光面淡鼠尾草绿和浅赭金，背光面深橄榄灰。用清楚的短油画笔触概括成群的树叶，边缘有细碎叶片，沉静低饱和自然色，十九世纪写生油画的空间与笔触。严禁卡通描边、平涂矢量风，无地面、投影、天空、文字。
