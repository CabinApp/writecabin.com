import * as T from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { stage } from './view.js?v=2';
import { material } from './materials.js?v=2';

const v = (x,y,z) => new T.Vector3(x,z,-y);

export function mount(scope) {
    const root=scope.body.querySelector('[data-world="maker"]');
    if(root) return stage(scope,root,options=>build(root,options));
}

async function build(root,{scene,camera,materials,compact}){
    scene.background=new T.Color('#a4a395');
    scene.fog=new T.FogExp2('#a4a395',.018);
    const gltf=await new GLTFLoader().loadAsync('/assets/nordic/maker-desk.glb');
    const desk=gltf.scene;
    scene.add(desk);
    const room=new T.Mesh(new T.PlaneGeometry(200,200),material('#8d8879'));
    room.rotation.x=-Math.PI/2;
    room.position.y=-.056;
    room.receiveShadow=true;
    scene.add(room);
    const woodMaterials=new Set();
    desk.traverse(object=>{
        if(!object.isMesh) return;
        object.castShadow=object.receiveShadow=true;
        if(object.material?.name.includes('oak')||/Solid oak|Oak leg|apron/.test(object.name)){
            woodMaterials.add(object.material);
            object.material=materials.oak;
        }
    });
    woodMaterials.forEach(value=>value.dispose());
    scene.add(new T.HemisphereLight(0xe9eee9,0xa08c74,2.06));
    const window=new T.DirectionalLight(0xffedda,2.16);
    window.position.set(-6,10,4);
    window.castShadow=true;
    Object.assign(window.shadow.camera,{left:-7,right:7,top:6,bottom:-6,near:.2,far:25});
    window.shadow.mapSize.setScalar(compact?768:1152);
    window.shadow.bias=-.0003;
    window.shadow.normalBias=.021;
    const lamp=new T.PointLight(0xffd298,73,12,2);
    lamp.position.set(4.6,4,1.8);
    scene.add(window,lamp);
    const surfaces=['NotebookPage','LaptopScreen','TypewriterPage'];
    const roles=[...root.querySelectorAll('.thread-layout article')];
    surfaces.forEach((name,i)=>{
        const face=desk.getObjectByName(name);
        const content=roles[i];
        if(!face||!content)return;
        const map=ink(content,i===1);
        face.material=new T.MeshStandardMaterial({
            color:0xfff8e8,map,roughness:.91,emissive:i===1?0xaacde5:0xffe9c1,
            emissiveMap:map,emissiveIntensity:i===1?.28:.055,side:T.DoubleSide,
        });
    });

    const positions=[v(6,-9,7.4),v(-2.72,-2.63,4.82),v(-.23,-3.41,2.86),v(2.81,-3.79,3.29)];
    const look=[v(-2.03,0,1.28),v(-2.71,-.27,1.61),v(-.11,.75,2.26),v(2.29,.21,2.58)];
    const lens=new T.CatmullRomCurve3(positions);
    const subject=new T.CatmullRomCurve3(look);
    const screen=root.querySelector('[data-world-screen]');
    const titles=roles.map(role=>role.querySelector('h3'));
    let focused=-2;
    return {
        move(progress) {
            const t=T.MathUtils.clamp(progress,0,1);
            lens.getPoint(t,camera.position);
            const target=subject.getPoint(t);
            if(camera.aspect<.87){
                camera.position.z+=.45;
                target.y-=.15;
            }else target.x-=1.26;
            camera.fov=camera.aspect<.87?52:44;
            camera.updateProjectionMatrix();
            camera.lookAt(target);
            const readingY=screen.getBoundingClientRect().top+screen.clientHeight*.58;
            const visible=titles.findIndex(title=> {
                const {top}=title.getBoundingClientRect();
                return top >= readingY-screen.clientHeight*.35 && top <= readingY+screen.clientHeight*.25;
            });
            if (visible!==focused) {
                root.toggleAttribute('data-maker-focus', true);
                roles.forEach((role,i)=>role.toggleAttribute('data-current-thread',i===visible));
                focused=visible;
            }
        },
    };
}

function ink(article,screen){
    const canvas=document.createElement('canvas');
    canvas.width=1024;canvas.height=960;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle=screen?'#efeee4':'#e6d7af';
    ctx.fillRect(0,0,1024,960);
    ctx.fillStyle='#484c43';
    ctx.font='32px Arial, sans-serif';
    ctx.fillText(article.querySelector('.metadata').textContent.trim(),78,125);
    ctx.fillStyle='#292d26';
    ctx.font='53px Georgia, serif';
    ctx.fillText(article.querySelector('h3').textContent.trim(),78,239,865);
    ctx.font='40px Georgia, serif';
    let line='';
    let y=359;
    for(const word of article.querySelector('p:last-child').textContent.trim().split(/\s+/)){
        if(ctx.measureText(line+word).width>854){
            ctx.fillText(line,78,y);
            line='';
            y+=61;
        }
        line+=word+' ';
    }
    ctx.fillText(line,78,y);
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    texture.flipY=false;
    texture.anisotropy=8;
    return texture;
}
