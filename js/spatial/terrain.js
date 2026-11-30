import * as T from '../vendor/three.module.js';
import { material, randomStream } from './materials.js?v=2';

const { lerp, smoothstep, clamp } = T.MathUtils;
function hash(x, y) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smoothstep(x - ix, 0, 1);
    const fy = smoothstep(y - iy, 0, 1);
    return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), fx), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx), fy);
}

export function ridge(x, z) {
    return noise(x, z) * .63 + noise(x * 2.03, z * 2.03) * .24 +
        noise(x * 4.09, z * 4.09) * .1 + noise(x * 8.21, z * 8.21) * .03;
}

export function groundMaterial(target, stone) {
    target.customProgramCacheKey = () => stone ? 'terrain-strata' : 'terrain-grain';
    target.onBeforeCompile = shader => {
        if (stone) shader.uniforms.strata = { value: stone };
        shader.vertexShader = 'varying vec3 groundPoint, groundNormal;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            groundPoint = (modelMatrix * vec4(position, 1.)).xyz;
            groundNormal = mat3(modelMatrix) * normal;
        `);
        shader.fragmentShader = 'varying vec3 groundPoint, groundNormal; uniform sampler2D strata;\n' + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
            vec2 field = groundPoint.xz;
            float bands = .5 + .25*sin(dot(field, vec2(.73,.28))) + .25*sin(dot(field, vec2(-.33,.51)));
            vec3 base = texture2D(map, vMapUv).rgb;
            vec2 turned = mat2(.72,-.69,.69,.72) * vMapUv;
            vec3 grain = texture2D(map, turned*.44 + vec2(.27,.51)).rgb;
            vec3 ground = mix(base, grain, .19 + .6*bands);
            ${stone ? `float exposed = smoothstep(.12,.50,1.-normalize(groundNormal).y + bands*.17);
                ground *= mix(vec3(2.1,2.16,1.86),vec3(2.73,2.85,2.38),bands);
                ground = mix(ground, texture2D(strata, vec2(field.x*.32+groundPoint.y*.19,field.y*.31)).rgb, exposed*.7);` : ''}
            diffuseColor.rgb *= ground;
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
            #include <roughnessmap_fragment>
            roughnessFactor = mix(roughnessFactor, texture2D(normalMap, vNormalMapUv).a, .85);
        `);
    };
    return target;
}

export function surface(scene, name, bounds, segments, height, surfaceMaterial, tint, repeat = 3, strata) {
    const [minX, maxX, minZ, maxZ] = bounds;
    const meshGeometry = new T.PlaneGeometry(maxX - minX, maxZ - minZ, segments[0], segments[1]);
    meshGeometry.rotateX(-Math.PI / 2);
    meshGeometry.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    const p = meshGeometry.attributes.position;
    const uv = meshGeometry.attributes.uv;
    const colors = new Float32Array(p.count * 3);
    const color = new T.Color();
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const y = height(x, z);
        p.setY(i, y);
        uv.setXY(i, x / repeat, z / repeat);
        tint(color, x, z, y);
        color.toArray(colors, i * 3);
    }
    meshGeometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    meshGeometry.computeVertexNormals();
    const mapped = groundMaterial(surfaceMaterial.clone(), strata);
    mapped.vertexColors = true;
    const land = new T.Mesh(meshGeometry, mapped);
    land.name = name;
    land.receiveShadow = true;
    scene.add(land);
    return land;
}

export function distantRange(scene, { angle = 0, offsetX = 0, offsetZ = -105, width = 200, seed = 60, scale = 1, color = '#3b5357' } = {}) {
    const mesh = new T.PlaneGeometry(width, 79, 126, 32);
    mesh.rotateX(-Math.PI / 2);
    const points = mesh.attributes.position;
    const colors = new Float32Array(points.count * 3);
    const shadow = new T.Color(color);
    const rock = new T.Color('#a4a497');
    const tint = new T.Color();
    for (let i = 0; i < points.count; i++) {
        const x = points.getX(i);
        const z = points.getZ(i);
        const spine = (ridge(x*.016, seed) - .52)*29;
        const face = z - spine;
        const edge = Math.max(0, 1 - Math.abs(face) / (face > 0 ? 36 : 45));
        const peak = Math.abs(ridge(x*.021+seed, 41.2)-.38);
        const ravine = Math.abs(Math.sin(x*.178 + z*.13 + ridge(x*.07,z*.076)*2.6));
        const detail = ridge(x*.097+seed,z*.143);
        const fold = (9 + 82 * peak + 17 * ridge(x*.008, seed) - 4 * ravine**3 + 9 * detail) * edge**1.24;
        const y = -3 + fold * scale;
        points.setY(i, y);
        tint.copy(shadow).lerp(rock, smoothstep(y,10,41) * (.10 + .40*detail + .24*ravine));
        tint.multiplyScalar(.88+detail*.25);
        tint.toArray(colors,i*3);
    }
    mesh.setAttribute('color', new T.BufferAttribute(colors, 3));
    mesh.computeVertexNormals();
    const slope = material('#f1efe1', .99);
    slope.vertexColors = true;
    const object = new T.Mesh(mesh, slope);
    object.position.set(offsetX, 0, offsetZ);
    object.rotation.y = angle;
    object.name = 'Distant mountain relief';
    scene.add(object);
}

export function rocks(parent, placements, surfaceMaterial) {
    if (!placements.length) return;
    const geometry = new T.IcosahedronGeometry(1, 1);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
        const [x, y, z] = [positions.getX(i), positions.getY(i), positions.getZ(i)];
        const m = .82 + .37 * ridge(x * 2.4 + y * 1.6, z * 2.4 - y * 1.7);
        positions.setXYZ(i, x * m, Math.max(-.72, y * m), z * m);
    }
    geometry.computeVertexNormals();
    const stone = surfaceMaterial.clone();
    stone.normalScale.setScalar(.34);
    stone.color.set('#e0dfd1');
    const batch = new T.InstancedMesh(geometry, stone, placements.length);
    const dummy = new T.Object3D();
    const color = new T.Color();
    placements.forEach(([x, y, z, sx, sy, sz, spin, gray], index) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(.12, spin, -.09);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        batch.setMatrixAt(index, dummy.matrix);
        batch.setColorAt(index, color.setRGB(gray, gray, gray * .98));
    });
    batch.name = 'Weathered granite and scree';
    batch.receiveShadow = true;
    parent.add(batch);
    return batch;
}

function branches(levels, seed) {
    const rand = randomStream(seed);
    const positions = [];
    const uv = [];
    function sprig(at, tip, size, slant) {
        const edge = new T.Vector3().subVectors(tip, at);
        const right = edge.clone().cross(new T.Vector3(0,1,0)).normalize().multiplyScalar(size * 1.16);
        right.y = slant;
        const midpoint = at.clone().lerp(tip, .46);
        const rootL = at.clone().addScaledVector(right, .22);
        const rootR = at.clone().addScaledVector(right, -.22);
        const midL = midpoint.clone().add(right);
        const midR = midpoint.clone().sub(right);
        const topL = tip.clone().addScaledVector(right, .08);
        const topR = tip.clone().addScaledVector(right, -.08);
        for (const [point, u, v] of [[rootL,0,0],[rootR,1,0],[midL,0,.54],[midL,0,.54],[rootR,1,0],[midR,1,.54],
            [midL,0,.54],[midR,1,.54],[topL,0,1],[topL,0,1],[midR,1,.54],[topR,1,1]]) {
            positions.push(point.x, point.y, point.z);
            uv.push(u,v);
        }
    }
    for (let i = 0; i < levels; i++) {
        const h = i / (levels - 1);
        const count = h > .78 || levels < 8 ? 4 : 6;
        const width = (.10 + (1 - h) ** 1.12 * 1.51) * (.75 + rand()*.43);
        for (let j = 0; j < count; j++) {
            const angle = j * Math.PI * 2 / count + i * 2.39 + rand() * .58;
            const span = width * (.62 + rand() * .43);
            const y = .99 + h * 5.91 + (rand() - .5) * .41;
            const at = new T.Vector3(Math.cos(angle) * .095, y, Math.sin(angle) * .095);
            const tip = new T.Vector3(Math.cos(angle) * span, y - .13 + h * .4 + rand() * .4, Math.sin(angle) * span);
            sprig(at, tip, .47 * span + .11, rand() * .32 - .16);
            if (levels >= 8) sprig(at.clone().lerp(tip, .19), tip.clone().add(new T.Vector3(0, span * .24, 0)),
                .25 * span + .06, span * .39);
            if (levels > 10 && h < .83) {
                const direction = angle + (j % 2 ? -.53 : .53);
                const start = at.clone().lerp(tip, .36);
                sprig(start, start.clone().add(new T.Vector3(Math.cos(direction) * span * .61,
                    span * .13, Math.sin(direction) * span * .61)), .29 * span, span * .11);
            }
        }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    return geometry;
}

export function forest(scene, placements, compact, materials) {
    const needle = materials.spruce;
    const bark = materials.cedar.clone();
    bark.color.set('#796957');
    const trunkGeometry = new T.CylinderGeometry(.029, .131, 6.7, 6);
    trunkGeometry.translate(0, 3.35, 0);
    const fullCrown = [branches(compact ? 10 : 13,29), branches(compact ? 11 : 14,68)];
    const profiles = Array.from({ length: 4 }, (_, i) => {
        const geometry = new T.PlaneGeometry(4.25,7.1);
        geometry.translate(0,3.53,0);
        const uv = geometry.attributes.uv;
        for (let j=0; j<uv.count; j++) uv.setX(j, (i + .006 + uv.getX(j)*.988)/4);
        const crossed = geometry.clone().rotateY(Math.PI/2);
        const core = new T.BufferGeometry();
        const vertices = [geometry,crossed].flatMap(card => Array.from(card.attributes.position.array));
        core.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
        core.setAttribute('uv',new T.Float32BufferAttribute([...uv.array,...uv.array],2));
        core.setIndex([0,2,1,2,3,1,4,6,5,6,7,5]);
        core.computeVertexNormals();
        crossed.dispose();
        return { geometry, core };
    });
    const canopy = new T.MeshLambertMaterial({
        map: materials.spruceDistance.map, alphaTest: .43, side: T.DoubleSide,
        color: 0xc9ceb1,
    });
    const dummy = new T.Object3D();
    const color = new T.Color();
    const tiles = new Map();
    for (const tree of placements) {
        const key = Math.floor(tree[0] / 19) + ':' + Math.floor(tree[2] / 19);
        if (!tiles.has(key)) tiles.set(key,[]);
        tiles.get(key).push(tree);
    }
    const stands = [];
    for (const [key,trees] of tiles) {
        const [tileX,tileZ] = key.split(':').map(Number);
        const variety = Math.floor(hash(tileX,tileZ)*4);
        const stem = new T.InstancedMesh(trunkGeometry,bark,trees.length);
        const crown = new T.InstancedMesh(fullCrown[variety%2],needle,trees.length);
        const { geometry, core } = profiles[variety];
        const middle = new T.InstancedMesh(core,canopy,trees.length);
        const distant = new T.InstancedMesh(geometry,materials.spruceDistance,trees.length);
        middle.instanceMatrix = crown.instanceMatrix;
        trees.forEach(([x,y,z,scale,turn,tone],i)=>{
            dummy.position.set(x,y,z);
            dummy.rotation.set(tone * .048 - .03,turn,Math.sin(turn) * .045);
            dummy.scale.set(scale * (.8 + .29 * tone), scale, scale);
            dummy.updateMatrix();
            crown.setMatrixAt(i,dummy.matrix);
            stem.setMatrixAt(i,dummy.matrix);
            crown.setColorAt(i,color.setRGB(.61 + tone*.38,.68 + tone*.32,.53 + tone*.38));
            dummy.rotation.set(0,0,0);
            dummy.scale.setScalar(scale*(.94 + .1*tone));
            dummy.updateMatrix();
            distant.setMatrixAt(i,dummy.matrix);
            distant.setColorAt(i,color.setRGB(.65 + tone*.3,.70 + tone*.29,.6 + tone*.26));
        });
        middle.instanceColor = crown.instanceColor;
        stem.name = 'Instanced spruce trunks';
        crown.name = 'Individual spruce branches';
        middle.name = 'Spruce crossed canopy';
        distant.name = 'Spruce silhouettes';
        stem.receiveShadow = true;
        distant.computeBoundingSphere();
        const center = distant.boundingSphere;
        center.radius += 2.2;
        stands.push({ stem, crown, middle, distant, center });
        scene.add(stem,crown,middle,distant);
    }
    return camera => {
        for (const { stem,crown,middle,distant,center } of stands) {
            const distance = Math.hypot(camera.position.x-center.center.x,camera.position.z-center.center.z);
            const near = distance < (compact ? 17 : 22);
            stem.visible = crown.visible = near;
            middle.visible = distance < (compact ? 30 : 38);
            distant.visible = !middle.visible;
        }
    };
}

export function tuftGeometry() {
    const rand = randomStream(928);
    const points = [];
    const colors = [];
    for (let i = 0; i < 7; i++) {
        const angle = i * 2.4;
        const x = (rand() - .5) * .18, z = (rand() - .5) * .19;
        const h = rand() * .21 + .09, span = rand() * .009 + .005;
        const dx=Math.cos(angle), dz=Math.sin(angle);
        const reach = h*(.19 + rand()*.69);
        const baseL=[x-dz*span,0,z+dx*span],baseR=[x+dz*span,0,z-dx*span];
        const ribX=x+dx*reach*.34, ribZ=z+dz*reach*.34;
        const midL=[ribX-dz*span*.6,h*.59,ribZ+dx*span*.6],midR=[ribX+dz*span*.6,h*.59,ribZ-dx*span*.6];
        const tip=[x+dx*reach,h,z+dz*reach];
        const bottom=[.32,.35,.23],mid=[.54,.58,.32],top=[.69,.73,.42];
        points.push(...baseL,...baseR,...midL,...midL,...baseR,...midR,...midL,...midR,...tip);
        colors.push(...bottom,...bottom,...mid,...mid,...bottom,...mid,...mid,...mid,...top);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(points,3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return geometry;
}

export function grasses(scene, placements, color = 0x81836a) {
    if (!placements.length) return;
    const mat = material(color);
    mat.side = T.DoubleSide;
    mat.vertexColors = true;
    const objects = new T.InstancedMesh(tuftGeometry(), mat, placements.length);
    const dummy = new T.Object3D();
    for (const [i,[x,y,z,scale,turn]] of placements.entries()) {
        dummy.position.set(x,y,z);
        dummy.rotation.y = turn;
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        objects.setMatrixAt(i,dummy.matrix);
    }
    objects.name = 'Shoreline and trail grasses';
    scene.add(objects);
}
