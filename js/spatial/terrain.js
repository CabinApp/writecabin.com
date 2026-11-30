import * as T from '../vendor/three.module.js';
import { material, randomStream } from './materials.js';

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

export function surface(scene, name, bounds, segments, height, surfaceMaterial, tint, repeat = 3) {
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
    const mapped = surfaceMaterial.clone();
    mapped.vertexColors = true;
    const land = new T.Mesh(meshGeometry, mapped);
    land.name = name;
    land.receiveShadow = true;
    scene.add(land);
    return land;
}

export function distantRange(scene, { angle = 0, offsetX = 0, offsetZ = -105, width = 200, seed = 60, scale = 1, color = '#3b5357' } = {}) {
    const mesh = new T.PlaneGeometry(width, 69, 126, 33);
    mesh.rotateX(-Math.PI / 2);
    const points = mesh.attributes.position;
    for (let i = 0; i < points.count; i++) {
        const x = points.getX(i);
        const z = points.getZ(i);
        const edge = Math.pow(Math.max(0, 1 - Math.abs(z + 6) / 43), 1.7);
        const shape = Math.pow(ridge(x * .023 + seed, z * .027), 1.7);
        const fold = 5 + 9 * Math.cos(x * .044 + seed) ** 4 + 64 * shape;
        points.setY(i, -2.1 + fold * edge * scale);
    }
    mesh.computeVertexNormals();
    const object = new T.Mesh(mesh, material(color, 1));
    object.position.set(offsetX, 0, offsetZ);
    object.rotation.y = angle;
    object.name = 'Distant mountain relief';
    scene.add(object);
}

export function rocks(parent, placements, surfaceMaterial) {
    if (!placements.length) return;
    const geometry = new T.IcosahedronGeometry(1, 2);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
        const [x, y, z] = [positions.getX(i), positions.getY(i), positions.getZ(i)];
        const m = .82 + .37 * ridge(x * 2.4 + y * 1.6, z * 2.4 - y * 1.7);
        positions.setXYZ(i, x * m, Math.max(-.72, y * m), z * m);
    }
    geometry.computeVertexNormals();
    const batch = new T.InstancedMesh(geometry, surfaceMaterial, placements.length);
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
        const count = h > .77 ? 4 : 6;
        const width = (.15 + (1 - h) ** 1.18 * 1.5);
        for (let j = 0; j < count; j++) {
            const angle = j * Math.PI * 2 / count + i * 2.39 + rand() * .58;
            const span = width * (.62 + rand() * .43);
            const y = 1.12 + h * 5.7 + (rand() - .5) * .37;
            const at = new T.Vector3(Math.cos(angle) * .095, y, Math.sin(angle) * .095);
            const tip = new T.Vector3(Math.cos(angle) * span, y - .13 + h * .4 + rand() * .4, Math.sin(angle) * span);
            sprig(at, tip, .47 * span + .11, rand() * .32 - .16);
            sprig(at.clone().lerp(tip, .19), tip.clone().add(new T.Vector3(0, span * .24, 0)),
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
    const trunkGeometry = new T.CylinderGeometry(.035, .145, 6.7, 10);
    trunkGeometry.translate(0, 3.35, 0);
    const crownGeometry = branches(compact ? 10 : 14,29);
    const dummy = new T.Object3D();
    const color = new T.Color();
    const tiles = new Map();
    for (const tree of placements) {
        const key = Math.floor(tree[0] / 19) + ':' + Math.floor(tree[2] / 19);
        if (!tiles.has(key)) tiles.set(key,[]);
        tiles.get(key).push(tree);
    }
    for (const trees of tiles.values()) {
        const stem = new T.InstancedMesh(trunkGeometry,bark,trees.length);
        const crown = new T.InstancedMesh(crownGeometry,needle,trees.length);
        trees.forEach(([x,y,z,scale,turn,tone],i)=>{
            dummy.position.set(x,y,z);
            dummy.rotation.set(tone * .048 - .03,turn,Math.sin(turn) * .045);
            dummy.scale.set(scale * (.8 + .29 * tone), scale, scale);
            dummy.updateMatrix();
            crown.setMatrixAt(i,dummy.matrix);
            stem.setMatrixAt(i,dummy.matrix);
            crown.setColorAt(i,color.setRGB(.55 + tone*.33,.65 + tone*.32,.6 + tone*.3));
        });
        stem.name = 'Instanced spruce trunks';
        crown.name = 'Individual spruce branches';
        stem.receiveShadow = true;
        scene.add(stem,crown);
    }
}

export function tuftGeometry() {
    const rand = randomStream(928);
    const points = [];
    const colors = [];
    for (let i = 0; i < 13; i++) {
        const angle = i * 2.4;
        const x = (rand() - .5) * .20;
        const z = (rand() - .5) * .2;
        const h = rand() * .29 + .14;
        const width = rand() * .012 + .005;
        points.push(x-width,0,z,x+width,0,z,x+Math.cos(angle)*h*.4,h,z+Math.sin(angle)*h*.5);
        colors.push(.48,.49,.36,.56,.56,.42,.87,.82,.65);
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
