import * as T from '../vendor/three.module.js';
import { stage } from './view.js?v=2';
import { atmosphere } from './atmosphere.js?v=2';
import { box, material, randomStream } from './materials.js?v=2';
import { distantRange, forest, grasses, groundMaterial, ridge, rocks, surface } from './terrain.js?v=2';

const { smoothstep, clamp, lerp } = T.MathUtils;
const start = 16;
const interval = 11.25;
const pathX = z => 5.2 * Math.sin(z * .073) + 2.65 * Math.sin(z * .117 - .51);
const grade = z => (start-z)*.174 + Math.sin(z*.095)*1.36 + Math.sin(z*.231)*.39;

function height(x, z) {
    const away = x-pathX(z);
    const detail = ridge(x*.56,z*.51) - .49;
    const mountain = smoothstep(away,2.35,31) * (12.2 + 26.5 * ridge(x*.06+4,z*.067));
    const valley = -smoothstep(-away,1.58,23) * (12.1 + ridge(x*.135,z*.079+11)*8.6);
    const fartherSlope = smoothstep(Math.abs(away),2,10) * (ridge(x*.177,z*.175)-.5)*6.35;
    return grade(z) + mountain + valley + fartherSlope + detail * (.33 + smoothstep(Math.abs(away),.9,5.4)*1.92);
}

export function mount(scope) {
    const root = scope.body.querySelector('[data-world="trail"]');
    if (root) return stage(scope, root, options=>makeTrail(root, options));
}

function makeTrail(root, { scene, camera, materials, compact }) {
    atmosphere(scene,compact,true);
    const stones = new T.Color('#8f918a');
    const green = new T.Color('#778573');
    const slate = new T.Color('#a4a4a0');
    const banking = (x,z) => height(x,z) - .12 * (1-smoothstep(Math.abs(x-pathX(z)),.7,1.65));
    surface(scene,'Continuous mountain slope',[-81,77,-149,40],compact?[136,191]:[174,239],banking,materials.forest,(c,x,z,y)=>{
        const apart = x-pathX(z);
        c.copy(green).lerp(stones,smoothstep(apart,1.4,11));
        c.lerp(slate,smoothstep(ridge(x*.23+2,z*.21),.51,.77)*.69);
        c.multiplyScalar(.82 + smoothstep(y,-10,26)*.24);
    },2.8,materials.granite.map);
    distantRange(scene,{offsetX:-59,offsetZ:-184,width:276,scale:1.84,seed:64,angle:.35,color:'#68787b'});
    distantRange(scene,{offsetX:-139,offsetZ:-77,width:239,scale:1.29,seed:35,angle:.65,color:'#566968'});
    distantRange(scene,{offsetX:-37,offsetZ:-211,width:260,scale:1.84,seed:16,color:'#5e7376'});
    const towards = (x,z) => Math.hypot(1,(pathX(z+.1)-pathX(z-.1))/.2)*(x-pathX(z));
    addFootpath(scene,materials.gravel);
    const forestDetail = placeTerrainDetails(scene,materials,compact,towards);

    const stops = [...root.querySelectorAll('.trail-stop')];
    const stationZ = stops.map((_, i) => start - i*interval);
    stops.forEach((item,i) => sign(scene, materials, item, stationZ[i], i));
    const begin = start + 17.2;
    const distancePerStop = stationZ.map(z => z + 5.85);
    const range = [begin,...distancePerStop,stationZ.at(-1)-2.3];
    const focus = root.querySelector('.trail-focus');
    const stageLabel = focus.querySelector('.trail-stage');
    const stageTitle = focus.querySelector('h2');
    const stageDescription = focus.querySelector('.trail-description');
    root.dataset.waymarks=String(stops.length);
    let px = [];
    let focused = -1;

    function readLayout() {
        const section = root.getBoundingClientRect();
        const viewport = root.querySelector('[data-world-host]').clientHeight;
        const total = Math.max(1, root.offsetHeight-viewport);
        px = [0, ...stops.map(stop => {
            const { top, height } = stop.getBoundingClientRect();
            return clamp((top-section.top + height*.55 - viewport*.42)/total,.002,.986);
        }),1];
    }
    return {
        resize: readLayout,
        move(progress) {
            if (!px.length) readLayout();
            root.toggleAttribute('data-trail-moving', progress > .09);
            const which = Math.min(px.length-2, Math.max(0, px.findIndex(stop => stop > progress) - 1));
            const index = progress === 1 ? px.length-2 : which;
            const ratio = clamp((progress-px[index])/Math.max(.0001,px[index+1]-px[index]),0,1);
            const z = lerp(range[index],range[index+1],ratio);
            const x = pathX(z) - .06 + .11*Math.sin(z*.42);
            const upcomingZ = z - 9.75;
            const preview = pathX(upcomingZ) + .76;
            const near = stationZ.findIndex(sign => z >= sign-.24 && z <= sign+7.9);
            const emphasis = near < 0 ? 0 : .25 * smoothstep(z-stationZ[near],1.6,4.6);
            const lookX = near < 0 ? preview : lerp(preview,pathX(stationZ[near])+2.66,emphasis);
            const y = height(x,z)+1.71;
            camera.position.set(x,y,z);
            camera.fov = camera.aspect < .83 ? 65 : 51;
            camera.updateProjectionMatrix();
            camera.lookAt(lookX, grade(upcomingZ)+1.38, upcomingZ);
            forestDetail(camera);
            if (focused !== near) {
                focused=near;
                root.dataset.nearStage = String(near+1);
                focus.hidden = near < 0;
                if (near >= 0) {
                    const stop = stops[near];
                    stageLabel.textContent = stop.querySelector('.trail-stage').textContent;
                    stageTitle.textContent = stop.querySelector('h2').textContent;
                    stageDescription.textContent = stop.querySelector('p').textContent;
                    focus.classList.toggle('current', stop.classList.contains('current'));
                }
            }
        },
    };
}

function addFootpath(scene, source) {
    const points = [];
    const uvs = [];
    const indexes = [];
    const bank = [];
    const slices = 370;
    const lateral = 8;
    for(let i=0;i<=slices;i++){
        const z=36.5-i*.488;
        const center=pathX(z);
        const width=.98 + .19*Math.sin(z*.5) + .19*ridge(z*.165,6);
        for(let j=0;j<=lateral;j++){
            const x=center+(j/lateral-.5)*2.0*width;
            points.push(x,height(x,z)+.076,z);
            uvs.push(x/1.85,z/1.85);
            bank.push(j/lateral*2-1);
            if(i<slices && j<lateral){
                const a=i*(lateral+1)+j;
                const b=a+lateral+1;
                indexes.push(a,a+1,b,a+1,b+1,b);
            }
        }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    g.setAttribute('bank',new T.Float32BufferAttribute(bank,1));
    g.setIndex(indexes);
    g.computeVertexNormals();
    const mat=groundMaterial(source.clone());
    mat.side=T.DoubleSide;
    mat.transparent=true;
    mat.depthWrite=false;
    const grain = mat.onBeforeCompile;
    mat.customProgramCacheKey = () => 'gravel-path';
    mat.onBeforeCompile = (shader, renderer) => {
        grain(shader, renderer);
        shader.vertexShader = 'attribute float bank; varying float edge;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n edge = bank;');
        shader.fragmentShader = 'varying float edge;\n' + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
            float pebble = sin(vMapUv.x*94. + sin(vMapUv.y*59.))*sin(vMapUv.y*73.);
            diffuseColor.a *= 1. - smoothstep(.64, 1., abs(edge) + pebble *.065);
            #include <alphatest_fragment>
        `);
    };
    const path=new T.Mesh(g,mat);
    path.name='Gravel footpath fitted to mountain terrain';
    path.receiveShadow=true;
    scene.add(path);
}

function placeTerrainDetails(scene, m, compact, widthFromPath) {
    const rand=randomStream(18491);
    const stones=[];
    const tufts=[];
    const trees=[];
    const count=compact?260:640;
    for(let i=0;i<count;i++){
        const z=37-rand()*173;
        const side=rand()>.47?-1:1;
        const x=pathX(z)+side*(.98+rand()**2.45*40);
        const y=height(x,z);
        const scale= .098+rand()**2.67 * (side<0?1.92:3.18);
        if(Math.abs(widthFromPath(x,z)) < scale + 1.11 && scale>.33) continue;
        stones.push([x,y-.164*scale,z,scale*(.72+rand()*.78),scale*(.64+rand()*.42),scale,rand()*6.28,.64+rand()*.32]);
    }
    for(const [x,z,s] of [[5.8,26.3,2.7],[2.6,22.45,.68],[7.1,11.74,2.5],[12.5,3,3.1],[-5.4,-36.8,1.4],[1,-69,2.68],[-8.1,-119,1.88]]){
        const offset = Math.max(pathX(z)+2.33+s,x);
        stones.push([offset,height(offset,z)-.18*s,z,s,s*1.06,s*.825,rand()*6.28,.82]);
    }
    for(let i=0;i<(compact?640:1700);i++){
        const z=39-rand()*171;
        const x=pathX(z)+(rand()-.48)*23;
        if(Math.abs(x-pathX(z))<.98+rand()*.42)continue;
        tufts.push([x,height(x,z),z,.57+rand()*1.57,rand()*6.28]);
    }
    for(let i=0;i<(compact?170:420);i++){
        const z=45-rand()*189;
        const side=rand()<.62?-1:1;
        const x=pathX(z)+side*(3.9+(side===1?3.3:0)+rand()*42);
        if(side>0 && z<-72 && rand()<.53)continue;
        trees.push([x,height(x,z)-.095,z,.52+rand()**1.45*(side === 1 ? 1.45 : 2.15),rand()*6.28,rand()]);
    }
    rocks(scene,stones,m.granite);
    grasses(scene,tufts,0xa0a181);
    return forest(scene,trees,compact,m);
}

function sign(scene, materials, item, z, index) {
    const completed=item.classList.contains('complete');
    const current=item.classList.contains('current');
    const title=item.querySelector('h2').textContent.trim();
    const badge=item.querySelector('.trail-stage span').textContent.trim();
    const holder=new T.Group();
    const x=pathX(z)+2.19+(index%2)*.23;
    holder.position.set(x,height(x,z)-.025,z);
    holder.rotation.y= -.26 + Math.atan2(pathX(z+.65)-pathX(z-.65),1.3)*.31;
    holder.name='Milestone '+(index+1)+': '+title;
    scene.add(holder);
    box(holder,'Squared cedar signpost',[.135,1.75,.145],[0,.86,0],materials.cedar);
    box(holder,'Weathered oak waymark',[1.61,.56,.115],[0,1.55,.05],materials.oak);
    const stones=material(0x53564f,.94);
    box(holder,'Anchor stone',[.36,.23,.30],[0,.088,0],stones);
    const face=document.createElement('canvas');face.width=640;face.height=224;
    const ctx=face.getContext('2d');
    ctx.fillStyle=current?'#c7ad78':completed?'#9da487':'#969f9c';
    ctx.fillRect(0,0,640,224);
    const random=randomStream(77+index);
    for(let i=0;i<460;i++){
        const y=random()*224;
        ctx.fillStyle=i%2?'rgba(48,33,24,.045)':'rgba(255,247,219,.09)';
        ctx.fillRect(random()*627,y,4+random()*112,1+random());
    }
    ctx.strokeStyle='#524f3b';ctx.lineWidth=2;
    ctx.strokeRect(12,12,616,200);
    ctx.fillStyle='#20241f';
    ctx.font='500 28px Arial, sans-serif';
    ctx.fillText('Stage '+String(index+1).padStart(2,'0')+' · '+badge,35,62);
    ctx.font= (title.length>19?'38':'45')+'px Georgia, serif';
    ctx.fillText(title,35,147,569);
    const map=new T.CanvasTexture(face);map.colorSpace=T.SRGBColorSpace;map.anisotropy=5;
    const board=new T.Mesh(new T.PlaneGeometry(1.545,.515),new T.MeshStandardMaterial({
        map, roughness:.9, emissive:0x292519, emissiveIntensity:.13,
    }));
    board.position.set(0,1.55,.112);
    holder.add(board);
}
