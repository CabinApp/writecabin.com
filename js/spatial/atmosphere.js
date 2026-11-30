import * as T from '../vendor/three.module.js';

export function atmosphere(scene, compact, trail = false) {
    const haze = new T.Color(trail ? '#95a5aa' : '#71899e');
    const horizon = new T.Color(trail ? '#a4b0b0' : '#879cad');
    const zenith = new T.Color(trail ? '#4c686f' : '#3d5c79');
    const sunset = new T.Color(trail ? '#e4d3aa' : '#e2c2a7');
    const bearing = new T.Vector3(-.80, .18, -.56).normalize();
    scene.fog = new T.FogExp2(haze, trail ? .013 : .009);
    scene.background = haze;

    const sky = new T.Mesh(new T.SphereGeometry(530, 24, 16), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, fog: false,
        uniforms: { horizon: { value: horizon }, zenith: { value: zenith }, sunset: { value: sunset }, bearing: { value: bearing } },
        vertexShader: `
            varying vec3 direction;
            void main() {
                direction = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }
        `,
        fragmentShader: `
            varying vec3 direction;
            uniform vec3 horizon, zenith, sunset, bearing;
            float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453123);}
            float noise(vec2 q){
                vec2 f=fract(q), i=floor(q); f=f*f*(3.-2.*f);
                return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
            }
            void main() {
                vec3 d=normalize(direction);
                float rise=pow(clamp(d.y,0.,1.),.6), light=pow(max(0.,dot(d,bearing)),10.);
                vec3 sky=mix(horizon,zenith,rise);
                sky=mix(sky,sunset,light*.38);
                vec2 p=d.xz/(max(-.01,d.y)+.27);
                float clouds=noise(p*2.3)+noise(p*6.)*.36+noise(p*17.)*.14;
                float layer=smoothstep(.59,1.17,clouds)*smoothstep(-.035,.13,d.y)*(1.-smoothstep(.35,.9,d.y));
                sky=mix(sky,mix(horizon*1.25,sunset,light*.48),layer*.47);
                gl_FragColor=vec4(sky,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
    }));
    sky.name = 'Layered atmospheric sky';
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);

    const skyLight = new T.HemisphereLight(trail ? 0xaec9d5 : 0xcad9ed, 0x565744, trail ? 2.1 : 1.6);
    const sun = new T.DirectionalLight(trail ? 0xffe6cb : 0xffddbb, trail ? 2.12 : 2.32);
    sun.position.set(-25, 31, trail ? 7 : -22);
    sun.target.position.set(0, 0, 1);
    const fill = new T.DirectionalLight(0x8eabc7, trail ? .28 : .58);
    fill.position.set(-9, 5, 17);
    scene.add(skyLight, sun, fill, sun.target);

    if (!trail) {
        sun.castShadow = true;
        sun.shadow.mapSize.setScalar(compact ? 1024 : 2048);
        Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 23, bottom: -22, near: .5, far: 87 });
        sun.shadow.bias = -.00019;
        sun.shadow.normalBias = .035;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 64);
    gradient.addColorStop(0, '#344457');
    gradient.addColorStop(.32, '#7091a4');
    gradient.addColorStop(.51, '#adb9b9');
    gradient.addColorStop(.56, '#666d68');
    gradient.addColorStop(1, '#333a34');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 64);
    const light = new T.CanvasTexture(canvas);
    light.mapping = T.EquirectangularReflectionMapping;
    light.colorSpace = T.SRGBColorSpace;
    scene.environment = light;
    return { sun };
}
