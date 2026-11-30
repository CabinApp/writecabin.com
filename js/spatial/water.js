import * as T from '../vendor/three.module.js';

export function makeLake(scene, renderer, camera, compact, onCleanup) {
    const size = compact ? 320 : 544;
    const target = new T.WebGLRenderTarget(size, Math.round(size * .64), {
        minFilter: T.LinearFilter, magFilter: T.LinearFilter,
        type: T.HalfFloatType, generateMipmaps: false,
    });
    onCleanup(() => target.dispose());
    const matrix = new T.Matrix4();
    const uniforms = {
        reflection: { value: target.texture },
        mirrorMatrix: { value: matrix },
        clock: { value: 0 },
        skyTint: { value: new T.Color('#adc6c9') },
        waterTint: { value: new T.Color('#3a646a') },
        mistTint: { value: scene.fog.color },
    };

    const material = new T.ShaderMaterial({
        uniforms,
        vertexShader: `
            varying vec3 point;
            varying vec4 mirrored;
            uniform mat4 mirrorMatrix;
            void main() {
                vec4 world = modelMatrix * vec4(position, 1.0);
                point = world.xyz;
                mirrored = mirrorMatrix * world;
                gl_Position = projectionMatrix * viewMatrix * world;
            }
        `,
        fragmentShader: `
            uniform sampler2D reflection;
            uniform float clock;
            uniform vec3 skyTint,waterTint,mistTint;
            varying vec3 point;
            varying vec4 mirrored;
            void main() {
                vec3 toEye = cameraPosition - point;
                float distanceToEye = length(toEye);
                vec3 view = normalize(toEye);
                vec2 xz = point.xz;
                float w1 = dot(xz, vec2(1.16, 2.38)) + clock * 1.16;
                float w2 = dot(xz, vec2(-.51, 3.37)) - clock * 1.32;
                float w3 = dot(xz, vec2(2.84, .72)) + clock * .91;
                float modulate = .52+.48*sin(xz.x*.26 + xz.y*.31 + clock*.34);
                vec2 wave = vec2(cos(w1)*.040 + sin(w2)*.022 + cos(w3)*.015,
                        cos(w2)*.069 + sin(w1)*.032 + sin(w3)*.023) * (.54+.46*modulate);
                float waveFade = 1.0-smoothstep(65.,165.,distanceToEye);
                vec3 normal = normalize(vec3(wave.x, 1., wave.y));
                float grazing = pow(1.0 - clamp(dot(view, normal), .0, 1.), 3.3);
                vec2 uv = mirrored.xy / mirrored.w * .5 + .5;
                vec2 bend = wave * mix(.052, .116, grazing) * waveFade;
                vec3 above = texture2D(reflection, clamp(uv+bend, .002, .998)).rgb;
                float edge = smoothstep(.0,.065,uv.x)*smoothstep(1.,.935,uv.x)*smoothstep(.0,.055,uv.y)*smoothstep(1.,.94,uv.y);
                above = mix(skyTint * .54, above, edge);
                float ripple = .64 + .36*sin(w2+w1*.35);
                vec3 water = mix(waterTint * (1.0+ripple*.12), above*.92, .29+.63*grazing);
                float sheen = pow(max(0., dot(reflect(-view, normal), normalize(vec3(-.73,.23,-.48)))), 66.);
                water += vec3(.45,.38,.28)*sheen*.15*waveFade;
                float fog = 1.0 - exp(-.000076 * distanceToEye*distanceToEye);
                water = mix(water, mistTint*.84, fog*.85);
                gl_FragColor = vec4(water,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
    });
    const mesh = new T.Mesh(new T.PlaneGeometry(530, 510), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, .04, -36);
    mesh.name = 'Lake surface with planar reflection';
    scene.add(mesh);

    const mirror = new T.PerspectiveCamera();
    const clippingPlane = new T.Plane(new T.Vector3(0, 1, 0), -.058);
    const cameraPlane = new T.Plane();
    const clip = new T.Vector4();
    const farCorner = new T.Vector4();
    const rotation = new T.Matrix4();
    const direction = new T.Vector3();
    const reflectedTarget = new T.Vector3();
    function withReflectionTarget(render) {
        const buffer = renderer.getRenderTarget();
        mesh.visible = false;
        renderer.setRenderTarget(target);
        try { render(); }
        finally {
            renderer.setRenderTarget(buffer);
            mesh.visible = true;
        }
    }

    function reflect() {
        const y = mesh.position.y;
        if (camera.position.y <= y) return;
        mirror.copy(camera, false);
        mirror.position.set(camera.position.x, 2 * y - camera.position.y, camera.position.z);
        camera.getWorldDirection(direction);
        reflectedTarget.copy(camera.position).add(direction);
        reflectedTarget.y = 2 * y - reflectedTarget.y;
        rotation.extractRotation(camera.matrixWorld);
        mirror.up.set(0, 1, 0).applyMatrix4(rotation);
        mirror.up.y *= -1;
        mirror.lookAt(reflectedTarget);
        mirror.updateMatrixWorld();
        matrix.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
        // Make the water plane the reflected camera's near plane. This clips whole
        // triangles before shading and keeps the same material programs as the main view.
        cameraPlane.copy(clippingPlane).applyMatrix4(mirror.matrixWorldInverse);
        clip.set(cameraPlane.normal.x, cameraPlane.normal.y, cameraPlane.normal.z, cameraPlane.constant);
        farCorner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(mirror.projectionMatrixInverse);
        clip.multiplyScalar(2 / clip.dot(farCorner));
        const projection = mirror.projectionMatrix.elements;
        projection[2] = clip.x;
        projection[6] = clip.y;
        projection[10] = clip.z + 1;
        projection[14] = clip.w;
        withReflectionTarget(() => renderer.render(scene, mirror));
    }

    return {
        reflect,
        prime() { withReflectionTarget(() => renderer.compile(scene, mirror)); },
        animate(time) { uniforms.clock.value = time; },
    };
}
