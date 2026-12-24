import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const W=1280,H=720;
const r=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
r.setSize(W,H); r.setClearColor(0,0); r.toneMapping=THREE.ACESFilmicToneMapping; r.outputColorSpace=THREE.SRGBColorSpace;
r.shadowMap.enabled=true; r.shadowMap.type=THREE.PCFSoftShadowMap; document.body.appendChild(r.domElement);
const scene=new THREE.Scene(); const pm=new THREE.PMREMGenerator(r);
scene.environment=pm.fromScene(new RoomEnvironment(),0.04).texture; scene.environmentIntensity=0.3;
const cam=new THREE.PerspectiveCamera(26,W/H,0.1,100); cam.position.set(0,2.1,10.2); cam.lookAt(0,0.55,0);
const key=new THREE.DirectionalLight(0xfff6ee,2.4); key.position.set(0.4,9,1.6); key.shadow.bias=-0.0004; key.shadow.normalBias=0.02; key.castShadow=true; key.shadow.mapSize.set(2048,2048);
Object.assign(key.shadow.camera,{left:-4,right:4,top:4,bottom:-4}); key.shadow.radius=8; key.shadow.blurSamples=20; scene.add(key);
const rim=new THREE.DirectionalLight(0xc8d8ff,1.4); rim.position.set(-6,3.5,-5); rim.intensity=1.1; scene.add(rim);
const fill=new THREE.DirectionalLight(0xffffff,0.35); fill.position.set(5,1.5,6); scene.add(fill);
scene.add(new THREE.HemisphereLight(0xffffff,0x222222,0.25));
const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.ShadowMaterial({opacity:0.55})); floor.rotation.x=-Math.PI/2; floor.receiveShadow=true; scene.add(floor);
const c=document.createElement('canvas'); c.width=c.height=256; const g=c.getContext('2d'); const gr=g.createRadialGradient(128,128,0,128,128,128);
gr.addColorStop(0,'rgba(0,0,0,0.85)'); gr.addColorStop(0.55,'rgba(0,0,0,0.45)'); gr.addColorStop(1,'rgba(0,0,0,0)'); g.fillStyle=gr; g.fillRect(0,0,256,256);
const car=new THREE.Group(); scene.add(car);
const blob=new THREE.Mesh(new THREE.PlaneGeometry(5.0,2.4),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));
blob.rotation.x=-Math.PI/2; blob.position.y=0.002; car.add(blob);
const MAT={
 paint:new THREE.MeshPhysicalMaterial({color:0x8f9095,metalness:0.0,roughness:0.5,clearcoat:0.35,clearcoatRoughness:0.25}),
 glass:new THREE.MeshPhysicalMaterial({color:0x07090b,metalness:0.3,roughness:0.12,clearcoat:1,clearcoatRoughness:0.08,envMapIntensity:0.7}),
 black:new THREE.MeshPhysicalMaterial({color:0x111112,metalness:0.2,roughness:0.5,clearcoat:0.3}),
 tyre:new THREE.MeshStandardMaterial({color:0x151516,roughness:0.9}),
 rim:new THREE.MeshStandardMaterial({color:0xeeeeee,metalness:0.2,roughness:0.4}),
 lamp:new THREE.MeshPhysicalMaterial({color:0x2a2e33,metalness:0.6,roughness:0.08,emissive:0xdfe8ff,emissiveIntensity:0.25,clearcoat:1}),
 chrome:new THREE.MeshStandardMaterial({color:0xe8e8ea,metalness:1,roughness:0.12}),
 tail:new THREE.MeshPhysicalMaterial({color:0x7a0508,roughness:0.1,emissive:0xff1a1a,emissiveIntensity:0.5,clearcoat:1}),
 plate:new THREE.MeshStandardMaterial({color:0xe8e8e8,roughness:0.6}),
 grey:new THREE.MeshStandardMaterial({color:0xbbbbbb,roughness:0.5}),
};
new GLTFLoader().load('car.glb',gl=>{
  gl.scene.traverse(o=>{ if(o.isMesh){ o.geometry.computeVertexNormals(); o.material=MAT[o.name.split('_')[0]]||MAT.grey; o.castShadow=true; o.receiveShadow=true; }});
  car.add(gl.scene); window.ready=true;
});
window.render=deg=>{car.rotation.y=THREE.MathUtils.degToRad(deg); r.render(scene,cam); return r.domElement.toDataURL('image/png');};
