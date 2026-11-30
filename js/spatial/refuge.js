import * as T from '../vendor/three.module.js';
import { stage } from './view.js?v=2';
import { atmosphere } from './atmosphere.js?v=2';
import { buildCabin, doorCenter } from './cabin.js?v=2';
import { makeLake } from './water.js?v=2';
import { distantRange, forest, grasses, ridge, rocks, surface } from './terrain.js?v=2';
import { randomStream } from './materials.js?v=2';

const clamp = T.MathUtils.clamp;
const smooth = T.MathUtils.smoothstep;
const v = (x,y,z) => new T.Vector3(x,y,z);

export function mount(scope) {
    const root = scope.body.querySelector('[data-world="refuge"]');
    if (!root) return;
    return stage(scope, root, options => refuge(scope, root, options));
}

function refuge(scope, root, { scene, renderer, camera, materials, compact, onCleanup }) {
    const daylight = atmosphere(scene, compact);
    const forestDetail = terrain(scene, materials, compact);
    const land = buildCabin(scene, materials, scope.body);
    const lake = makeLake(scene, renderer, camera, compact, onCleanup);
    const cameraTrack = new T.CatmullRomCurve3([
        v(-10.8,1.73,39.5), v(-7.54,1.61,30.8), v(-3.3,1.72,22.4),
        v(-.84,2.02,16.72), v(doorCenter,2.12,12.15), v(doorCenter,2.69,6.79),
        v(doorCenter,2.73,3.51), v(-.67,2.73,1.3), v(-.25,2.66,.12),
        v(.69,2.54,-1.02), v(1.66,2.43,-1.06), v(2.02,2.34,-1.08),
    ], false, 'centripetal');
    const targetTrack = new T.CatmullRomCurve3([
        v(-7.2,2.18,-14.8), v(-4.87,2.26,-3.8), v(-1.91,2.23,.5),
        v(-.86,2.29,2.72), v(doorCenter,2.45,2.17), v(doorCenter,2.52,.87),
        v(-.37,2.48,-.73), v(.86,2.49,-1.3), v(2.86,2.38,-1.26),
        v(3.19,2.22,-1.02), v(3.17,2.13,-1.06), v(3.11,2.05,-1.08),
    ], false, 'centripetal');
    const coordinates = [0,.117,.223,.347,.45,.564,.67,.741,.80,.87,.95,1];
    const titles = [...root.querySelectorAll('[data-world-copy]')];
    const heading = scope.body.querySelector('[data-header]');
    const settle = scope.body.querySelector('.writing-desk');
    const draft = scope.body.querySelector('#manuscript-text');
    if (draft) scope.listen(draft, 'input', land.updateNotebook);
    onCleanup(() => heading.classList.remove('world-header-paper'));
    const updateHeader = () => heading.classList.toggle('world-header-paper',
        settle.getBoundingClientRect().top <= heading.offsetHeight * .58);
    scope.listen(window, 'scroll', updateHeader, { passive: true });
    const from = new T.Vector3();
    const look = new T.Vector3();
    let phase = -1;
    let previousDoor = -1;

    function move(progress) {
        let segment = coordinates.findIndex((stop, i) => i > 0 && progress <= stop) - 1;
        if (segment < 0) segment = coordinates.length - 2;
        const weight = clamp((progress - coordinates[segment]) / (coordinates[segment + 1] - coordinates[segment]),0,1);
        const position = (segment + weight) / (coordinates.length - 1);
        cameraTrack.getPoint(position, from);
        targetTrack.getPoint(position, look);
        const mobile = camera.aspect < .83;
        if (mobile) {
            const atSea = 1 - smooth(progress,.11,.3);
            const inside = smooth(progress,.69,.87);
            look.x += 9.9 * atSea;
            look.y -= .59 * atSea;
            look.y -= inside * .09;
            from.x -= .38 * smooth(progress,.84,1);
        }
        camera.position.copy(from);
        camera.fov = mobile ? 64 : 47 - 8 * smooth(progress,.82,1);
        camera.updateProjectionMatrix();
        camera.lookAt(look);
        forestDetail(camera);
        const door = 1 - smooth(camera.position.z, 3.42, 7.62);
        const movingDoor = Math.abs(door - previousDoor) > .007;
        if (movingDoor || door === 1 || door === 0) {
            land.open(door);
            root.dataset.door = door.toFixed(3);
            previousDoor = door;
        }

        const next = progress < .23 ? 0 : progress >= .28 && progress < .42 ? 1
            : progress >= .57 && progress < .72 ? 2 : progress >= .85 ? 3 : -1;
        if (next !== phase) {
            phase = next;
            root.dataset.phase = String(phase);
            titles.forEach((copy, i) => {
                copy.hidden = i !== phase;
            });
        }
        updateHeader();
        return movingDoor;
    }

    // The lake is rendered from the mirrored camera. Only camera movement needs a new reflection.
    return {
        move, prime: lake.prime, animated: true,
        animate(time) { lake.animate(time); daylight.animate(time); },
        beforeRender(moved) { if (moved) lake.reflect(); },
    };
}

function terrain(scene, materials, compact) {
    const edge = (x) => -3.86 + 7.3 * (1 - Math.exp(-((x / 12) ** 2))) * -1 +
        (ridge(x * .115, .6) - .5) * 9;
    function coast(x, z) {
        let shoreline = edge(x);
        if (x > -6 && x < 6) shoreline = 4.25 - Math.abs(x)*.16;
        const inland = shoreline - z;
        const shore = -1.56 + 2.37 * smooth(inland,-4.6,3.8);
        const hills = smooth(inland,5.2,33) * (2.9 + ridge(x*.089,z*.072)*10);
        const fractures = (ridge(x*.74,z*.71)-.53) * (smooth(inland,-2.9,9)*.84+.37);
        // Keep the cabin footprint supported while letting granite break the waterline.
        const foundation = 1 - smooth(Math.max(Math.abs(x) - 4.5, Math.abs(z) - 4.1),0,2.1);
        return T.MathUtils.lerp(shore+hills+fractures,.64,foundation);
    }
    const solid = new T.Color('#9b9b84');
    const wet = new T.Color('#5f6d65');
    const soil = new T.Color('#77806d');
    surface(scene, 'Granite and forested headland', [-75,70,-79,23], compact ? [104,86] : [160,133],
        coast, materials.forest, (color,x,z,y) => {
            const n = ridge(x*.211 + 19,z*.271);
            color.copy(wet).lerp(soil,smooth(y,-.19,1.8)).lerp(solid,smooth(n,.44,.73)*.69);
        }, 3.1, materials.granite.map);

    distantRange(scene,{offsetX:-11,offsetZ:-241,width:455,seed:11,scale:1.48,color:'#425b6b'});
    distantRange(scene,{offsetX:-54,offsetZ:-141,width:280,seed:46,scale:1.02,color:'#3e585f',angle:.105});
    distantRange(scene,{offsetX:-140,offsetZ:-77,width:200,seed:104,scale:.94,color:'#385157',angle:.58});
    distantRange(scene,{offsetX:111,offsetZ:-65,width:188,seed:66,scale:.93,color:'#40565b',angle:-.54});

    distantRange(scene,{offsetX:108,offsetZ:19,width:179,seed:38,scale:1.21,color:'#50656d',angle:-1.55});
    distantRange(scene,{offsetX:158,offsetZ:37,width:241,seed:51,scale:1.47,color:'#566b80',angle:-1.48});

    const rand = randomStream(2177);
    const stone = [];
    const reeds = [];
    const trees = [];
    for (let i = 0; i < (compact ? 175 : 370); i++) {
        const x = (rand() - .5) * 79;
        const z = edge(x) + (rand() - .62) * 12;
        if (Math.abs(x) < 4.65 && z > -4.2) continue;
        const y = coast(x,z);
        const s = .16 + rand() ** 2.7 * 1.24;
        stone.push([x,y-.03,z,s*(1+rand()*.45),s*(.41+rand()*.38),s*(.71+rand()*.65),rand()*6.28,.57+rand()*.41]);
    }
    // A visible rocky point just left of the approach breaks the horizon and gives the boat a sense of scale.
    for (const [x,z,s] of [[-7.7,1.8,1.33],[-5.5,2.7,.93],[-8.8,2.8,.84],[-10.9,5.1,.78],[5.8,-.64,1.6],[7.1,-.86,1.23]]) {
        stone.push([x,Math.max(.05,coast(x,z)),z,s,.63*s,s*.81,rand()*6,.85]);
        for (let i=0; i<7; i++) {
            const px=x+(rand()-.5)*1.8*s, pz=z+(rand()-.5)*1.45*s;
            const y=coast(px,pz), pebble=.06+rand()**2*.27;
            if(y>.03) stone.push([px,y,pz,pebble,pebble*.56,pebble*.73,rand()*6,.84]);
        }
    }
    for (let i=0;i<(compact?230:640);i++){
        const x = (rand()-.5)*66;
        const z = -12 + rand()*14;
        if (Math.abs(x)<4.4 && z>-3.8) continue;
        const y=coast(x,z);
        if(y<.08)continue;
        reeds.push([x,y,z,.55+rand()*1.3,rand()*6.28]);
    }
    for(let i=0;i<(compact?155:415);i++){
        const x=(rand()-.47)*124;
        const shoreline=edge(x);
        const z=shoreline-1.4-rand()**1.75*69;
        if(Math.abs(x)<5.6 && z>-6.3)continue;
        if(coast(x,z)<.28 || (Math.abs(x)<11 && z>-9.8 && rand()<.6))continue;
        trees.push([x,coast(x,z)-.08,z,.51+rand()**1.18*1.64,rand()*6.28,rand()]);
    }
    for(const [x,z,scale] of [[6.4,-2.8,1.42],[10.3,-5.6,1.6],[-7.8,-4.4,1.28],[-11,-8.6,1.33],[5.7,-7.2,1.73]]){
        trees.push([x,coast(x,z),z,scale,rand()*6.28,rand()]);
    }
    const rockMesh = rocks(scene,stone,materials.granite);
    if (rockMesh) rockMesh.castShadow=!compact;
    grasses(scene,reeds);
    return forest(scene,trees,compact,materials);
}
