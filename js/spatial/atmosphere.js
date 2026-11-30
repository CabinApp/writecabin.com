import * as T from '../vendor/three.module.js';

export function atmosphere(scene, compact, trail = false) {
    const haze = new T.Color(trail ? '#b1bab6' : '#aebfbe');
    const horizon = new T.Color(trail ? '#c6cfc5' : '#c5d2ca');
    const zenith = new T.Color(trail ? '#7599af' : '#739bb7');
    const daylight = new T.Color(trail ? '#fff0cf' : '#ffe9c2');
    const bearing = new T.Vector3(-.62, .29, .73).normalize();
    scene.fog = new T.FogExp2(haze, trail ? .0104 : .0072);
    scene.userData.heightFog = new T.Vector3(trail ? -3 : .3, trail ? .099 : .22, trail ? .007 : .0075);
    scene.background = haze;

    const clock = { value: 0 };
    const sky = new T.Mesh(new T.SphereGeometry(530, 20, 14), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, fog: false,
        uniforms: { horizon: { value: horizon }, zenith: { value: zenith }, daylight: { value: daylight }, bearing: { value: bearing }, clock },
        vertexShader: `
            varying vec3 direction;
            void main() {
                direction = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
            }
        `,
        fragmentShader: `
            varying vec3 direction;
            uniform vec3 horizon, zenith, daylight, bearing;
            uniform float clock;
            float hash(vec2 q){ return fract(sin(dot(q,vec2(121.7,297.1)))*43758.5453123); }
            float noise(vec2 q){
                vec2 f=fract(q), i=floor(q); f=f*f*(3.-2.*f);
                return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
            }
            void main() {
                vec3 d=normalize(direction);
                float height=max(0.,d.y);
                float rise=pow(height,.59);
                float light=pow(max(0.,dot(d,bearing)),6.);
                vec3 base=mix(horizon,zenith,rise*.91);
                base=mix(base,daylight,light*.37);
                if (d.y > -.025 && d.y < .96) {
                    vec2 p=d.xz/(d.y+.35)+clock*vec2(.004,-.0015);
                    float n=noise(p*2.2)*.73+noise(p*5.)*.27;
                    float veil=smoothstep(.31,.63,n)*smoothstep(-.025,.11,d.y)*(1.-smoothstep(.48,.96,d.y));
                    vec3 cloud=mix(horizon*1.36,daylight*1.11,light*.59);
                    base=mix(base,cloud,veil*.73);
                }
                gl_FragColor=vec4(base,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
    }));
    sky.name = 'After-rain sky';
    sky.frustumCulled = false;
    sky.renderOrder = 100;
    scene.add(sky);

    const skyLight = new T.HemisphereLight(trail ? 0xe4ebea : 0xe0edf2, trail ? 0x797462 : 0x73796b, trail ? 2.40 : 1.95);
    const sun = new T.DirectionalLight(trail ? 0xffedcf : 0xffe4bf, trail ? 2.37 : 2.80);
    sun.position.set(trail ? -30 : -23, trail ? 32 : 27, trail ? 13 : 37);
    sun.target.position.set(0, 0, 1);
    const fill = new T.DirectionalLight(0xd8e9ff, trail ? .23 : .36);
    fill.position.set(-14, 8, -21);
    scene.add(skyLight, sun, fill, sun.target);

    if (!trail) {
        sun.castShadow = true;
        sun.shadow.mapSize.setScalar(compact ? 768 : 1216);
        Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -13, near: .5, far: 82 });
        sun.shadow.bias = -.00017;
        sun.shadow.normalBias = .038;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 64);
    gradient.addColorStop(0, '#7699b2');
    gradient.addColorStop(.29, '#b4cbd1');
    gradient.addColorStop(.49, '#e3e4d0');
    gradient.addColorStop(.55, '#a3ada1');
    gradient.addColorStop(1, '#505c50');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 64);
    const sunPatch = ctx.createRadialGradient(48, 25, 1, 48, 25, 22);
    sunPatch.addColorStop(0, '#fff3d5');
    sunPatch.addColorStop(1, '#fff3d500');
    ctx.fillStyle = sunPatch;
    ctx.fillRect(20, 2, 60, 47);
    const environment = new T.CanvasTexture(canvas);
    environment.mapping = T.EquirectangularReflectionMapping;
    environment.colorSpace = T.SRGBColorSpace;
    scene.environment = environment;
    return { sun, animate(time) { clock.value = time; } };
}

export function installHeightFog(scene) {
    const height = scene.userData.heightFog;
    if (!height) return;
    const materials = new Set();
    scene.traverse(object => {
        for (const material of [].concat(object.material || [])) {
            if (material.fog && !material.isShaderMaterial) materials.add(material);
        }
    });
    materials.forEach(material => {
        const original = material.onBeforeCompile;
        const key = material.customProgramCacheKey();
        material.customProgramCacheKey = () => key + ':elevation-fog';
        material.onBeforeCompile = (shader, renderer) => {
            original.call(material, shader, renderer);
            shader.uniforms.hazeHeight = { value: height };
            shader.vertexShader = 'varying float canopyHeight;\n' + shader.vertexShader;
            shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `
                #include <fog_vertex>
                vec4 heightPoint = vec4(transformed, 1.);
                #ifdef USE_INSTANCING
                    heightPoint = instanceMatrix * heightPoint;
                #endif
                canopyHeight = (modelMatrix * heightPoint).y;
            `);
            shader.fragmentShader = 'varying float canopyHeight; uniform vec3 hazeHeight;\n' + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
                #ifdef USE_FOG
                    float f = vFogDepth * fogDensity;
                    float low = exp(-max(0., (canopyHeight+cameraPosition.y)*.5-hazeHeight.x)*hazeHeight.y);
                    float along = hazeHeight.z*max(vFogDepth-3.,0.)*low;
                    float veil = 1. - exp(-f*f-along);
                    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, veil);
                #endif
            `);
        };
    });
}
