import * as T from '../vendor/three.module.js';

const surfaces = {
    cedar: [.002, .83, .048],
    pine: [.002, .8, .022],
    oak: [.002, .71, .018],
    paper: [0, .96, .002],
    granite: [0, .86, .055],
    forest: [0, .99, .11],
    gravel: [0, .93, .064],
    zinc: [.49, .57, .013],
};

export async function loadMaterials(renderer, world) {
    const names = world === 'maker' ? ['oak'] : world === 'trail'
        ? ['cedar', 'oak', 'granite', 'forest', 'gravel']
        : ['cedar', 'pine', 'oak', 'paper', 'granite', 'forest', 'zinc'];
    const loader = new T.TextureLoader();
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const materials = Object.fromEntries(await Promise.all(names.map(async name => {
        const [metalness, roughness, bumpScale] = surfaces[name];
        const [map, bumpMap] = await Promise.all([
            loader.loadAsync('/assets/spatial/' + name + '.webp'),
            loader.loadAsync('/assets/spatial/' + name + '-relief.webp'),
        ]);
        map.colorSpace = T.SRGBColorSpace;
        for (const texture of [map, bumpMap]) {
            texture.wrapS = texture.wrapT = T.RepeatWrapping;
            texture.anisotropy = anisotropy;
        }
        return [name, new T.MeshStandardMaterial({ map, bumpMap, metalness, roughness, bumpScale, envMapIntensity: .26 })];
    })));
    if (world === 'maker') return materials;
    const foliage = await loader.loadAsync('/assets/spatial/spruce.webp');
    foliage.colorSpace = T.SRGBColorSpace;
    foliage.anisotropy = anisotropy;
    materials.spruce = new T.MeshStandardMaterial({
        map: foliage, alphaTest: .4, side: T.DoubleSide, color: 0xbdcebb, roughness: .97,
    });
    return materials;
}

export function material(color, roughness = .75, metalness = 0) {
    return new T.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: .25 });
}

export function box(parent, name, size, at, surface, shadow = true) {
    const mesh = new T.Mesh(new T.BoxGeometry(...size), surface);
    mesh.name = name;
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
}

export function capsule(parent, name, a, b, startRadius, endRadius, surface, sides = 10) {
    const start = new T.Vector3(...a);
    const end = new T.Vector3(...b);
    const direction = end.clone().sub(start);
    const object = new T.Mesh(new T.CylinderGeometry(endRadius, startRadius, direction.length(), sides), surface);
    object.name = name;
    object.position.copy(start).lerp(end, .5);
    object.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction.normalize());
    object.castShadow = object.receiveShadow = true;
    parent.add(object);
    return object;
}

export function randomStream(seed) {
    return () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}
