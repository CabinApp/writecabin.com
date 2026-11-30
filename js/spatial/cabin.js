import * as T from '../vendor/three.module.js';
import { box, capsule, material, randomStream } from './materials.js?v=2';

export const floorHeight = 1.12;
export const doorCenter = -.66;
export const frontWall = 3.46;
const eave = 4.18;

function batch(group, name, entries, surface, casts = true) {
    const blocks = new T.InstancedMesh(new T.BoxGeometry(), surface, entries.length);
    const instance = new T.Object3D();
    const color = new T.Color();
    entries.forEach(([size, position, rotation = [0,0,0], tone = 1], i) => {
        instance.scale.set(...size);
        instance.position.set(...position);
        instance.rotation.set(...rotation);
        instance.updateMatrix();
        blocks.setMatrixAt(i, instance.matrix);
        blocks.setColorAt(i, color.setRGB(tone,tone,tone));
    });
    blocks.name = name;
    blocks.castShadow = casts;
    blocks.receiveShadow = true;
    group.add(blocks);
    return blocks;
}

function metricWood(source, breadth, length, color = 0xffffff) {
    const wood = source.clone();
    wood.color.set(color);
    const u = breadth.toFixed(3), v = length.toFixed(3);
    wood.customProgramCacheKey = () => 'grain-metres-' + u + '-' + v;
    wood.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
            #include <uv_vertex>
            vec3 sizeInMetres = vec3(1.);
            vec3 worldOffset = vec3(0.);
            #ifdef USE_INSTANCING
                sizeInMetres = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
                worldOffset = instanceMatrix[3].xyz;
            #endif
            vec3 metres = position * sizeInMetres + worldOffset;
            vec2 grain = abs(normal.y)>.5 ? metres.xz : abs(normal.x)>.5 ? metres.zy : metres.xy;
            grain /= vec2(${u},${v});
            #ifdef USE_MAP
                vMapUv = grain;
            #endif
            #ifdef USE_BUMPMAP
                vBumpMapUv = grain;
            #endif
        `);
    };
    return wood;
}

export function buildCabin(scene, m, host) {
    const building = new T.Group();
    building.name = 'Enterable cabin and landing';
    scene.add(building);
    const oxide = material(0x252b29, .49, .62);
    const iron = material(0x232825, .35, .47);
    const brass = material(0x856646, .32, .7);
    const warmWood = metricWood(m.pine, .99, 1.44, 0xc9c4b8);
    const floorWood = metricWood(m.pine, 1.08, 2.8, 0xd4c9b3);
    const deckWood = metricWood(m.oak, 1.8, 1.42, 0xb8a98d);
    const cedar = metricWood(m.cedar, 1.27, 2.58, 0xb7b6ab);
    const panelLine = material(0x4f4738, .95);
    const glass = new T.MeshPhysicalMaterial({
        color: 0xb2c8cd, metalness: .18, roughness: .12, opacity: .155, transparent: true,
        depthWrite: false, envMapIntensity: .85,
    });
    const rand = randomStream(8764);
    const tone = () => .72 + rand() * .28;
    const W = 4.12;
    const Z = 3.46;
    const D = doorCenter;
    const planks = [];
    const floor = [];
    const shells = [];
    const joints = [];
    const lining = [];
    const roof = [];
    const seams = [];
    const foundation = [];

    for (let i = 0; i < 49; i++) {
        const x = -4.13 + i * .17;
        floor.push([[.163,.115,6.87],[x,floorHeight - .06,0],[0,0,0],tone()]);
    }
    for (let i = 0; i < 14; i++) {
        const x = -4.16 + i * .638;
        foundation.push([[.61,.5,.49],[x,.78+rand()*.05,3.41],[0,rand()*.13,0],tone()]);
        foundation.push([[.66,.46,.61],[x-.14,.38,3.44],[0,rand()*.13,0],tone()]);
    }
    for (const x of [-4.03,4.03]) {
        for (let z = -3.2; z < 3.3; z += .64) {
            foundation.push([[.49,.81,.62],[x,.52,z],[0,rand()*.15,0],tone()]);
        }
    }
    batch(building,'Stone foundation',foundation,m.granite);
    batch(building,'Individually laid pine flooring',floor,floorWood);
    box(building,'Continuous subfloor',[8.34,.13,7.02],[0,.994,0],m.cedar);

    function frameSurface(front, side, u1, u2, bottom, top) {
        if (u2 <= u1 || top <= bottom) return;
        const breadth = u2 - u1;
        const height = top - bottom;
        const middle = (u1 + u2) / 2;
        const y = (bottom + top) / 2;
        const point = (u, y, shift = 0) => front ? [u,y,side+Math.sign(side)*shift] : [side+Math.sign(side)*shift,y,u];
        const props = (w,h,d) => front ? [w,h,d] : [d,h,w];
        shells.push([props(breadth,height,.16),point(middle,y,-.035),[0,0,0],tone()]);
        if (bottom < eave - .02) {
            for(let seam = floorHeight+.174; seam < top - .01; seam+=.185) {
                if(seam <= bottom+.01) continue;
                lining.push([props(breadth,.005,.005),point(middle,seam,-.118),[0,0,0],tone()]);
            }
        }
        const count = Math.ceil(breadth / .205);
        for (let i = 0; i < count; i++) {
            const span = breadth / count;
            planks.push([props(span-.009,height,.045),point(u1+(i+.5)*span,y,.066),[0,0,0],tone()]);
        }
    }
    function windowFrame(front, side, u1, u2, bottom, top, split = 3) {
        const orth = u => front ? [u,side] : [side,u];
        const point = (u,y) => { const [x,z] = orth(u); return [x,y,z]; };
        const shape = (w,h,d) => front ? [w,h,d] : [d,h,w];
        for (const y of [bottom,top]) joints.push([shape(u2-u1+.13,.095,.215),point((u1+u2)/2,y)]);
        for (let i=0;i<=split;i++) {
            const u = T.MathUtils.lerp(u1,u2,i/split);
            joints.push([shape(i===0||i===split?.081:.046,top-bottom,.197),point(u,(bottom+top)/2)]);
        }
        box(building,'Deep window sill',shape(u2-u1+.2,.078,.31),point((u1+u2)/2,bottom+.012),m.oak);
        box(building,'Lake-facing glass',shape(u2-u1-.03,top-bottom-.05,.022),point((u1+u2)/2,(bottom+top)/2),glass,false);
    }

    const head = 3.51;
    const doorL = D-1.03;
    const doorR = D+1.03;
    frameSurface(true,Z,-W,doorL,floorHeight,eave);
    frameSurface(true,Z,doorL,doorR,head,eave);
    frameSurface(true,Z,doorR,.9,floorHeight,eave);
    frameSurface(true,Z,.9,3.38,floorHeight,2.07);
    frameSurface(true,Z,.9,3.38,3.54,eave);
    frameSurface(true,Z,3.38,W,floorHeight,eave);
    windowFrame(true,Z,.9,3.38,2.07,3.54);
    frameSurface(true,-Z,-W,-1.13,floorHeight,eave);
    frameSurface(true,-Z,-1.13,2.54,floorHeight,2.21);
    frameSurface(true,-Z,-1.13,2.54,3.57,eave);
    frameSurface(true,-Z,2.54,W,floorHeight,eave);
    windowFrame(true,-Z,-1.13,2.54,2.21,3.57);
    frameSurface(false,-W,-Z,Z,floorHeight,eave);
    frameSurface(false,W,-Z,-2.75,floorHeight,eave);
    frameSurface(false,W,-2.75,1.47,floorHeight,1.92);
    frameSurface(false,W,-2.75,1.47,3.66,eave);
    frameSurface(false,W,1.47,Z,floorHeight,eave);
    windowFrame(false,W,-2.75,1.47,1.92,3.66);
    for (const side of [-W,W]) {
        for (let i=0;i<36;i++) {
            const z = -3.5+i*.2;
            const h = 2.14 * (1-Math.abs(z)/3.66);
            frameSurface(false,side,z,z+.194,eave,eave+Math.max(.095,h));
        }
    }
    const ceiling = warmWood.clone();
    ceiling.side = T.DoubleSide;
    for (const slope of [-1,1]) {
        const angle = Math.atan2(2.22,3.92)*slope;
        const surfaceZ = slope*1.96;
        const midY = 5.26;
        roof.push([[8.84,.116,4.53],[0,midY,surfaceZ],[angle,0,0]]);
        box(building,'Inclined wooden ceiling',[8.3,.1,4.27],[0,midY-.102,surfaceZ],ceiling).rotation.x=angle;
        for (let x = -4.33; x<=4.37; x+=.354) {
            seams.push([[.031,.062,4.57],[x,midY+.084,surfaceZ],[angle,0,0],tone()]);
        }
    }
    batch(building,'Constructed insulated walls',shells,warmWood);
    batch(building,'Vertical tarred cedar cladding',planks,cedar);
    batch(building,'Shadow lines between interior boards',lining,panelLine,false);
    batch(building,'Window and corner joinery',joints,m.cedar);
    batch(building,'Zinc gable roof',roof,m.zinc);
    batch(building,'Standing seams',seams,m.zinc);
    box(building,'Zinc ridge cap',[8.97,.12,.24],[0,6.41,0],m.zinc);
    for (const x of [-4.14,4.14]) for (const z of [-3.47,3.47]) box(building,'Vertical corner trim',[.155,3.13,.15],[x,2.66,z],m.cedar);

    const doors = [];
    for (const direction of [-1,1]) {
        const door = new T.Group();
        door.name = direction < 0 ? 'DoorLeft' : 'DoorRight';
        const width = 1.034;
        const y = (floorHeight + head) / 2;
        door.position.set(D+direction*width*.5,0,Z+.137);
        for (const edge of [-1,1]) {
            box(door,'Door stile',[.065,head-floorHeight,.056],[edge*.48,y,0],m.cedar);
            box(door,'Door rail',[width,.075,.051],[0,y+edge*1.15,0],m.cedar);
        }
        box(door,'Door glazing',[.963,2.28,.023],[0,y,0],glass,false);
        box(door,'Handle backing',[.058,.29,.033],[-direction*.34,2.26,.038],oxide);
        capsule(door,'Sliding brass handle',[-direction*.34,2.12,.08],[-direction*.34,2.4,.08],.018,.018,brass);
        doors.push({object:door,x:door.position.x,direction});
        building.add(door);
    }
    box(building,'Sliding door lintel',[2.35,.12,.173],[D,head+.029,Z+.074],m.cedar);
    box(building,'Door threshold',[2.29,.041,.21],[D,floorHeight-.009,Z+.16],m.oak);

    const deck = [];
    for(let z = 3.68; z < 6.45; z += .244) deck.push([[7.51,.1,.236],[0,floorHeight-.052,z],[0,0,0],tone()]);
    for(let z=6.42;z<17.1;z+=.242) {
        const landing = z>14.65;
        const y = T.MathUtils.lerp(floorHeight,.53,T.MathUtils.smoothstep(z,7.7,15));
        deck.push([[landing?2.72:1.65,.10,.235],[D,y-.049,z],[0,0,0],tone()]);
    }
    batch(building,'Porch and landing boards',deck,deckWood);
    for (const z of [4.47,6.14,8.25,10.9,13.1,15.75,16.85]) {
        const side = z < 6.4 ? 3.33 : z > 14 ? 1.05 : .62;
        const x0 = z < 6.4 ? 0 : D;
        const y = z < 7.7 ? .95 : Math.max(.36,1.02-(z-7.7)*.085);
        for (const x of [x0-side,x0+side]) {
            box(building,'Weathered structural pile',[.21,1.61+y,.23],[x,(y-1.61)/2,z],m.cedar);
            if (z > 13) box(building,'Mooring post',[.184,.69,.186],[x,y+.39,z],m.oak);
        }
        box(building,'Cross beam under boards',[2*side+.33,.17,.23],[x0,y-.069,z],m.cedar);
    }
    for(const [i,x] of [-2.8,2.8].entries()) {
        box(building,'Porch lantern',[.14,.27,.13],[x,.26+floorHeight,4.45],iron);
        const lantern = new T.MeshStandardMaterial({color:0xb4834d,emissive:0xffb971,emissiveIntensity:1.3});
        box(building,'Lamp behind lantern glass',[.097,.145,.019],[x,floorHeight+.27,4.528],lantern,false);
        const spot = new T.PointLight(0xffcf93,1.6,2.6,2);
        spot.position.set(x,1.48,4.63+i*.08);
        scene.add(spot);
    }

    const rug = material(0x57594b,.95);
    box(building,'Woven runner',[1.53,.02,3.83],[-.62,floorHeight+.015,.23],rug);
    const yarn = material(0x767262,.96);
    const threads=[];
    for(let i=0;i<65;i++) {
        const z=-1.64+i*.058;
        threads.push([[1.49,.006,.014],[-.62,floorHeight+.025,z],[0,0,0],.63 + rand() * .37]);
    }
    batch(building,'Runner warp and woven ribs',threads,yarn,false);

    const workbench = new T.Group();
    workbench.position.set(2.99, floorHeight, -1.04);
    workbench.rotation.y = -Math.PI / 2;
    building.add(workbench);
    const updateNotebook = furnish(workbench, m, iron, brass, host, scene, rand);

    const shelf = new T.Group();
    shelf.position.set(-2.72,floorHeight,-2.63);
    building.add(shelf);
    const covers = ['#394747','#546054','#534237','#645345'].map(c=>material(c,.92));
    for (const y of [0.11,.49,.91,1.33,1.78,2.23]) {
        box(shelf,'Shelf board',[1.49,.055,.38],[0,y,0],m.oak);
        if(y > 2) continue;
        let x = -.63;
        for (let i=0;i<11;i++) {
            const width=.064+rand()*.064;
            const h=.17+rand()*.20;
            if(x+width>.67) break;
            const b=box(shelf,'Clothbound books',[width,h,.217],[x+width*.49,y+.029+h*.5,-.014+rand()*.052],covers[i%4]);
            b.rotation.z=(rand()-.5)*.062;
            x+=width+.022;
        }
    }
    for(const x of [-.729,.729]) box(shelf,'Shelf uprights',[.062,2.3,.411],[x,1.13,0],m.oak);
    const needle = new T.TextureLoader().load('/assets/retreat/ridge-960.webp');
    needle.colorSpace = T.SRGBColorSpace;
    const printed = new T.MeshStandardMaterial({ map: needle, roughness: .96, color: '#d2c7a8' });
    box(building,'Framed trail print',[.72,.49,.043],[3.32,2.8,-3.34],m.oak);
    box(building,'Photograph laid in the frame',[.645,.415,.008],[3.32,2.8,-3.311],printed);
    const woven = material(0x777461, .95);
    box(building,'Wool blanket over reading bench',[1.24,.077,.47],[-2.89,1.57,.84],woven);
    box(building,'Low reading bench',[1.58,.091,.45],[-2.91,1.487,.84],m.oak);
    for(const x of [-3.49,-2.32]) for(const z of [.72,.98]) box(building,'Reading bench leg',[.063,.37,.063],[x,1.295,z],m.oak);

    // A warm practical visible through the front window anchors the cabin across the lake.
    const shadeGlow = new T.MeshStandardMaterial({
        color: 0xb89663, roughness: .91, emissive: 0xffaf67, emissiveIntensity: .95,
    });
    const sconce = new T.Mesh(new T.CylinderGeometry(.108, .155, .245, 32, 1, true), shadeGlow);
    sconce.material.side = T.DoubleSide;
    sconce.name = 'Linen standing lamp inside the front window';
    sconce.position.set(3.14, 2.71, 2.22);
    building.add(sconce);
    capsule(building,'Standing lamp stem',[3.14,1.17,2.22],[3.14,2.66,2.22],.017,.013,brass);
    capsule(building,'Standing lamp base',[3.14,1.124,2.22],[3.14,1.163,2.22],.151,.127,iron,26);
    const sconceLight = new T.PointLight(0xffb876, 5.2, 3.8, 2);
    sconceLight.position.set(3.13,2.69,2.22);
    scene.add(sconceLight);
    const roomFill = new T.PointLight(0xffd3a0,19,10,2);
    roomFill.position.set(-1.48,2.7,.16);
    scene.add(roomFill);

    return {
        updateNotebook,
        open(progress) {
            for(const {object,x,direction} of doors) object.position.x = x + direction*1.068*progress;
        },
    };
}

function furnish(desk, m, iron, brass, host, scene, rand) {
    const leg = m.oak;
    box(desk,'Oil-finished oak desk',[2.67,.085,.965],[0,.75,0],m.oak);
    for(const x of [-1.156,1.156]) {
        for(const z of [-.34,.34]) {
            box(desk,'Tapered desk leg',[.071,.72,.073],[x,.365,z],leg).rotation.z=Math.sign(x)*.021;
        }
        box(desk,'Desk side apron',[.072,.152,.68],[x,.65,0],m.oak);
    }
    box(desk,'Desk drawer front',[1.9,.135,.064],[0,.65,.377],m.oak);
    capsule(desk,'Drawer pull',[-.093,.65,.418],[.093,.65,.418],.014,.014,brass);

    const chair=new T.Group();
    chair.position.set(-.16,0,.92);
    chair.rotation.y=-.15;
    desk.add(chair);
    box(chair,'Chair seat',[.49,.055,.47],[0,.46,0],m.oak);
    for(const x of [-.19,.19]) {
        for(const z of [-.17,.17]) {
            capsule(chair,'Peg-jointed chair legs',[x*1.2,.01,z*1.2],[x,.461,z],.024,.033,leg);
        }
        capsule(chair,'Chair back upright',[x,.48,.16],[x,.98,.25],.024,.03,leg);
    }
    for(const y of [.687,.9]) box(chair,'Curved chair back rail',[.427,.1,.04],[0,y,.219+y*.032],m.oak);
    box(chair,'Linen seat pad',[.452,.025,.435],[0,.499,0],material(0x5a5850,.94));

    const book=new T.Group();
    book.name='The visitor’s notebook';
    book.position.set(.006,.799,.118);
    book.rotation.y=.105;
    desk.add(book);
    box(book,'Bookcloth cover',[.562,.024,.386],[0,.01,0],material(0x343d38,.97));
    box(book,'Book page block',[.53,.027,.364],[0,.024,0],m.paper);
    capsule(book,'Round binding spine',[0,.02,-.179],[0,.02,.179],.013,.013,m.paper,12);

    const note=document.createElement('canvas'); note.width=512; note.height=630;
    const map=new T.CanvasTexture(note);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=8;
    const written=m.paper.clone();
    written.map=map;
    function paint() {
        const ctx=note.getContext('2d');
        ctx.fillStyle='#decea8';
        ctx.fillRect(0,0,note.width,note.height);
        const paperRandom=randomStream(742);
        for(let i=0;i<6100;i++){
            ctx.fillStyle=i%2?'#594a3420':'#fffbec7c';
            ctx.fillRect(paperRandom()*512,paperRandom()*630,1+paperRandom()*3,1);
        }
        ctx.strokeStyle='#6f604c2a';
        ctx.lineWidth=2;
        for(let y=124;y<603;y+=44){
            ctx.beginPath();ctx.moveTo(60,y);ctx.lineTo(447,y);ctx.stroke();
        }
        ctx.fillStyle='#282722';
        ctx.textBaseline='top';
        ctx.font='31px Georgia, serif';
        const text=host.querySelector('#manuscript-text')?.value?.trim() || 'The lake was still. I left the page open.';
        let y=88;
        for(const paragraph of text.split('\n').slice(0,12)){
            let line='';
            for(const word of paragraph.split(/\s+/)){
                if(line && ctx.measureText(line+word).width>358){ctx.fillText(line,69,y,358);y+=44;line='';}
                line+=word+' ';
                if(y>590)break;
            }
            ctx.fillText(line,69,y,358);y+=45;
            if(y>590)break;
        }
        map.needsUpdate=true;
    }
    paint();
    for(const side of [-1,1]){
        const g=new T.PlaneGeometry(.269,.361,18,6);
        g.rotateX(-Math.PI/2);
        const p=g.attributes.position;
        for(let i=0;i<p.count;i++){
            const u=(p.getX(i)+.1345)/.269;
            const v=side===1?u:1-u;
            p.setY(i,.045 + .031*Math.sin(v*Math.PI*.79)*(.75+Math.abs(p.getZ(i))*.77));
        }
        g.computeVertexNormals();
        const leaf=new T.Mesh(g,side===1?written:m.paper);
        leaf.name='Curved manuscript leaf';
        leaf.position.x=side*.134;
        leaf.receiveShadow=leaf.castShadow=true;
        book.add(leaf);
    }

    const pencil=material(0x9c7143,.72);
    capsule(desk,'Pencil resting on the desk',[.44,.799,.235],[.616,.799,.179],.006,.006,pencil,6);
    capsule(desk,'Graphite tip',[.617,.799,.178],[.635,.799,.172],.006,.001,material(0x3c372d),6);

    const pottery=material(0xb6ad90,.49);
    const profile=[[0,0],[.056,0],[.066,.015],[.069,.104],[.067,.109],[.063,.109],[.06,.1],[.055,.019],[0,.019]]
        .map(([x,y])=>new T.Vector2(x,y));
    const mug=new T.Mesh(new T.LatheGeometry(profile,36),pottery);
    mug.position.set(-.59,.799,-.17);
    mug.castShadow=mug.receiveShadow=true;
    desk.add(mug);
    const loop=new T.Mesh(new T.TorusGeometry(.032,.008,9,24),pottery);
    loop.position.set(-.662,.861,-.17);
    desk.add(loop);
    const coffee=new T.Mesh(new T.CircleGeometry(.059,30),material(0x2d1b12,.39));
    coffee.rotation.x=-Math.PI/2;
    coffee.position.set(-.59,.884,-.17);
    desk.add(coffee);

    const lampX=.85;
    const lampZ=-.299;
    const baseY=.798;
    capsule(desk,'Cast bronze lamp base',[lampX,baseY,lampZ],[lampX,baseY+.034,lampZ],.105,.098,iron,36);
    const elbow=[1.01,1.26,-.442], shade=[.637,1.496,-.127];
    for(const detail of [-.018,.018]){
        capsule(desk,'Articulated lamp arm',[lampX+detail,.828,lampZ],[elbow[0]+detail,elbow[1],elbow[2]],.011,.01,iron,12);
        capsule(desk,'Articulated upper lamp arm',[elbow[0]+detail,elbow[1],elbow[2]],[shade[0]+detail,shade[1],shade[2]],.011,.01,iron,12);
    }
    const shroudShape=[[.151,0],[.159,.018],[.135,.035],[.097,.117],[.074,.157],[.043,.172],[.029,.208]]
        .map(([r,y])=>new T.Vector2(r,y));
    const shadeMesh=new T.Mesh(new T.LatheGeometry(shroudShape,48),iron);
    shadeMesh.position.set(shade[0],1.298,shade[2]);
    shadeMesh.castShadow=true;
    desk.add(shadeMesh);
    const amber=new T.MeshStandardMaterial({color:0xcaa775,emissive:0xffb85e,emissiveIntensity:3.8});
    const diffuser=new T.Mesh(new T.CircleGeometry(.144,40),amber);
    diffuser.rotation.x=Math.PI/2;
    diffuser.position.set(shade[0],1.31,shade[2]);
    desk.add(diffuser);

    const position = new T.Vector3(shade[0],1.28,shade[2]);
    const target = new T.Vector3(.14,.83,.11);
    desk.updateWorldMatrix(true,false);
    desk.localToWorld(position); desk.localToWorld(target);
    const light = new T.SpotLight(0xffc187,4.9,6,1.10,.64,2);
    light.position.copy(position);
    light.target.position.copy(target);
    light.castShadow=true;
    light.shadow.mapSize.setScalar(512);
    light.shadow.bias=-.0002;
    light.shadow.normalBias=.006;
    scene.add(light,light.target);
    const bounce=new T.PointLight(0xffac64,1.6,4,2);
    bounce.position.copy(position).y-=.29;
    scene.add(bounce);

    for(let i=0;i<4;i++){
        box(desk,'Stack of working notes',[.275-rand()*.014,.009,.194],[.72,.796+i*.009,.117],m.paper)
            .rotation.y=(rand()-.5)*.31;
    }
    return paint;
}
