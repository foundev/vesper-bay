// Windows that really look outside. Rooms sit under the street, so the view is drawn a second time by a camera
// standing at the same spot relative to the real front door, and the panes show that picture lined up with your eye.
import * as THREE from 'three';
import { camera, lightStreet, renderer, scene } from './gfx';

const cam2 = new THREE.PerspectiveCamera(), M = new THREE.Matrix4(), T = new THREE.Matrix4(), size = new THREE.Vector2(), n = new THREE.Vector3(), pt = new THREE.Vector3(), C = new THREE.Vector4(), q = new THREE.Vector4(), frustum = new THREE.Frustum(), N3 = new THREE.Matrix3();
cam2.matrixAutoUpdate = cam2.matrixWorldAutoUpdate = false;
let rt: THREE.WebGLRenderTarget | null = null, tick = 0;
export const glass = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, vp: { value: new THREE.Matrix4() } },
  vertexShader: 'uniform mat4 vp; varying vec4 p; varying vec3 w; void main(){ vec4 a = modelMatrix*vec4(position,1.); w = position; p = vp*a; gl_Position = projectionMatrix*viewMatrix*a; }',
  fragmentShader: `uniform sampler2D map; varying vec4 p; varying vec3 w; void main(){ vec3 c = texture2D(map, clamp(p.xy/p.w*.5+.5, .001, .999)).rgb; float s = smoothstep(.0,.02,abs(fract((w.x+w.y*.6)*.32)-.5)-.44); gl_FragColor = vec4(c*vec3(.93,.97,.96) + s*.035, 1.);
    #include <colorspace_fragment>
  }` });
/** Indoors there's nothing to see beyond the walls, so the main picture stops there and skips the whole city. */
export function reach(far: number) { if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); } }
export interface View { x: number; y: number; z: number; out: { x: number; y: number; z: number; h: number }; group: THREE.Object3D; panes: THREE.Mesh[] }
/** Draws the street for a room's windows, every other frame and only while a window's in sight. */
export function drawStreet(v: View, fresh = false) {
  if (!v.panes.length || (!fresh && tick++ % 2)) return; reach(2600); camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); if (!fresh && !v.panes.some(p => frustum.intersectsObject(p))) return;
  renderer.getDrawingBufferSize(size); const w = Math.max(64, Math.round(size.x * 0.7)), h = Math.max(64, Math.round(size.y * 0.7)); if (!rt) { rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 2 }); glass.uniforms.map.value = rt.texture; } else if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
  const o = v.out; M.makeRotationY(o.h - Math.PI).setPosition(o.x, o.y, o.z).multiply(T.makeTranslation(-v.x, -v.y, -v.z)); cam2.matrixWorld.multiplyMatrices(M, camera.matrixWorld); cam2.matrixWorldInverse.copy(cam2.matrixWorld).invert(); cam2.projectionMatrix.copy(camera.projectionMatrix); glass.uniforms.vp.value.multiplyMatrices(cam2.projectionMatrix, cam2.matrixWorldInverse).multiply(M);
  /* start the picture at the shopfront, so the building we're standing in doesn't get in the way */
  n.set(Math.sin(o.h), 0, Math.cos(o.h)); pt.set(o.x, o.y, o.z).addScaledVector(n, -0.25).applyMatrix4(cam2.matrixWorldInverse); n.applyMatrix3(N3.setFromMatrix4(cam2.matrixWorldInverse)).normalize(); C.set(n.x, n.y, n.z, -n.dot(pt));
  if (C.w < 0) { const e = cam2.projectionMatrix.elements; q.set((Math.sign(C.x) + e[8]) / e[0], (Math.sign(C.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); C.multiplyScalar(2 / C.dot(q)); e[2] = C.x; e[6] = C.y; e[10] = C.z + 1; e[14] = C.w; } cam2.projectionMatrixInverse.copy(cam2.projectionMatrix).invert();
  v.group.visible = false; const back = lightStreet(cam2.matrixWorld, o.x, o.y, o.z); renderer.setRenderTarget(rt); renderer.render(scene, cam2); renderer.setRenderTarget(null); back(); v.group.visible = true;
}
