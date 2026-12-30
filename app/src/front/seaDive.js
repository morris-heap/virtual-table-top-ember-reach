// The sea dive (VTTER-321): one continuous 3D world, driven by where the page is scrolled. seaDive.d.ts says how to call it.
// Its things were modelled, painted and baked in Blender (docs/art/sea-dive/README.md). This lights them, moves them, and makes the water.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const ART_AT = `${import.meta.env.BASE_URL}landing/sea-dive/`

// Everything one dive holds lives inside this call, so leaving the page frees it and coming back starts a fresh one.
export async function createDive(canvas, { phone = false, onReady = () => {} } = {}) {
  let gone = false
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  const { sin, cos, PI, abs, min, max, floor, sqrt, exp, pow, hypot } = Math
  const lerp = (a, b, k) => a + (b - a) * k,
    clamp = (x, a = 0, b = 1) => min(b, max(a, x))
  const smooth = (a, b, x) => {
    const k = clamp((x - a) / (b - a))
    return k * k * (3 - 2 * k)
  }
  let seed = 7
  const rnd = (a = 0, b = 1) => {
    seed = (seed * 16807) % 2147483647
    return a + (b - a) * (seed / 2147483647)
  }
  const FLOOR = -384,
    POOL = -191,
    HIT = 5.74 // the sea bed
  const SUN = V(-0.45, 0.2, -0.87).normalize()

  // ---------------------------------------------------------------- loading
  let stageNow = 'base' // small screens get the '-small' packs, with the big pictures at half size
  const packs = {},
    files = {}
  // several files in one: a length, a list of each file's name and size, then the files themselves
  function pack(name) {
    return (packs[name] ||= fetch(`${ART_AT}${name}.pack`).then(async r => {
      if (!r.ok) throw new Error(`${name} ${r.status}`)
      const all = await r.arrayBuffer(),
        head = 4 + new DataView(all).getUint32(0, true),
        list = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, head - 4)))
      let at = head
      for (const f in list) {
        files[f] = all.slice(at, at + list[f])
        at += list[f]
      }
    }))
  }
  async function get(f) {
    await pack(f.endsWith('.webp') ? stageNow + (phone ? '-small' : '') : stageNow + '-models')
    if (!files[f]) throw new Error(f + ' is not in its pack')
    return files[f]
  }
  async function tex(name, { srgb = false, repeat = false, flip = false } = {}) {
    const i = await createImageBitmap(new Blob([await get(name + '.webp')], { type: 'image/webp' }), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
      imageOrientation: flip ? 'flipY' : 'none',
    })
    const t = new THREE.Texture(i)
    t.flipY = false
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.anisotropy = 4
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.needsUpdate = true
    return t
  }
  async function unslim(z) {
    // a model as pack.py stored it: unzip, then add the differences back up
    const b = await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      D = new DataView(b),
      n = D.getUint32(12, true),
      j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, n))),
      o = 28 + n
    j.bufferViews.forEach((v, i) => {
      const a = o + (v.byteOffset || 0),
        k = v.byteLength,
        w = v.byteStride || { 5121: 1, 5123: 2, 5125: 4 }[j.accessors.find(c => c.bufferView === i)?.componentType] || 1
      if (w % 2 || k % w) return
      const s = new Uint8Array(b, a, k).slice(),
        out = new Uint16Array(b, a, k / 2),
        c = w / 2,
        rows = k / w,
        half = k / 2
      for (let q = 0; q < c; q++) {
        let p = 0
        for (let r = 0; r < rows; r++) {
          const e = q * rows + r,
            x = s[e] | (s[e + half] << 8)
          p = (p + ((x >>> 1) ^ -(x & 1))) & 65535
          out[r * c + q] = p
        }
      }
    })
    return b
  }
  const gltf = new GLTFLoader()
  async function model(name) {
    const g = await gltf.parseAsync(await unslim(await get(name + '.glb')), '')
    const o = {}
    g.scene.updateMatrixWorld(true)
    g.scene.traverse(m => {
      if (!m.isMesh) return
      const p = m.geometry.attributes.position,
        a = new Float32Array(p.count * 3),
        v = V()
      for (let i = 0; i < p.count; i++)
        v.fromBufferAttribute(p, i)
          .applyMatrix4(m.matrixWorld)
          .toArray(a, i * 3)
      m.geometry.setAttribute('position', new THREE.BufferAttribute(a, 3))
      m.geometry.boundingBox = m.geometry.boundingSphere = null
      o[m.name] = m.geometry
    })
    return o
  }

  // ---------------------------------------------------------------- the light and haze every surface shares
  const U = {
    uT: { value: 0 },
    uDeep: { value: 0 },
    uDepth: { value: 0 },
    uFog: { value: 0.003 },
    uSun: { value: SUN },
    uSky: { value: null },
    uCau: { value: null },
    uN: { value: null },
    uFoam: { value: null },
  }
  const AIR = `
uniform float uT, uDeep, uDepth, uFog; uniform vec3 uSun; uniform sampler2D uSky;
vec3 lin(vec3 c){ return pow(max(c,0.),vec3(2.2)); }
vec3 skyAt(vec3 d, float l){ float e=asin(clamp(abs(d.y),0.,1.))/1.5707963; vec2 u=vec2(atan(d.x,-d.z)/6.2831853+.5, max(1.-pow(e,1./1.35),0.)); u.y=1.-pow(e,.7407407); return textureLod(uSky,vec2(u.x,clamp(u.y,.003,.997)),l).rgb; }
vec3 deepBase(vec3 d){ float k=1.-uDepth*.66; vec3 c=mix(vec3(.010,.060,.105),vec3(.035,.255,.325)*k,smoothstep(-.85,.12,d.y)); c=mix(c,vec3(.30,.80,.76)*k,pow(smoothstep(-.05,1.,d.y),1.5)); return lin(c); }
vec3 well(vec3 d){ return lin(mix(vec3(.02,.15,.21),vec3(.34,.82,.80),smoothstep(-.80,-1.,d.y))); }
vec3 envc(vec3 d, float l){ return mix(mix(skyAt(d,l),well(d),smoothstep(-.18,-.5,d.y)),deepBase(d),uDeep); }
vec3 fogged(vec3 c, vec3 wp){ vec3 v=wp-cameraPosition; float d=length(v); v/=d; float f=1.-exp(-d*uFog*(1.+d*uFog*.6)); vec3 ab=mix(vec3(1.),exp(-d*vec3(.013,.003,.003)),uDeep); return mix(c*ab, envc(v,5.), f); }
`
  const NOISE = `
float h31(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
`
  const envs = {} // reflections for the three worlds: above, the fall, the deep
  const LIVERY = [
    '',
    `{                                // the captain's colours on the hull: a pink stripe over a bone one, following the sheer, with the grain and the planks showing through
        float ls=dot(diffuseColor.rgb,vec3(.3,.6,.1)), st=vLp.y-1.5*pow(vLp.z/14.,2.)+(ls-.05)*.10, w=.012, pk=smoothstep(1.33-w,1.33+w,st)*smoothstep(1.68+w,1.68-w,st), bn=smoothstep(.98-w,.98+w,st)*smoothstep(1.22+w,1.22-w,st), gr=clamp(.50+ls*7.,.5,1.2);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.80,.66,.42),vec3(.78,.055,.26),pk)*gr,max(pk,bn)*.95); lvG=max(pk,bn)*.16; }`,
    `{ float sx=abs(vLp.x), pk=max(smoothstep(.88,.85,sx),smoothstep(1.70,1.73,sx)*smoothstep(2.60,2.57,sx)), ls=dot(diffuseColor.rgb,vec3(.3,.6,.1)); diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.05,1.,.90),vec3(.86,.075,.30)*(.35+ls*1.05),pk*.95); }`,
    `if(vLp.z>8.55 && vLp.y<2.60+.4317*(vLp.z-6.25) && vLp.y>1.2) discard;`,
  ] // the plain beakhead makes way for the captain's own figurehead
  function shared(m, { env = 'above', cloth = 0, weed = 0, sail = 0, rim = 0, bed = 0, fish = 0, livery = 0, torn = 0 } = {}) {
    // three's own physical material, in our air and water
    m.userData.env = env
    m.envMap = envs[env]
    m.envMapIntensity = { above: 1.1, fall: 1.9, deep: 2.1 }[env] * (m.userData.shine ||= 1)
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U, { uWave: { value: cloth } })
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vWp; uniform float uWave, uT;' +
            (fish ? '\nattribute vec3 aF; varying float vWet;' : '') +
            (livery ? '\nvarying vec3 vLp;' : ''),
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
      ${cloth ? 'float ck=smoothstep(0.,1.,uv.x), cp=uv.x*7.-uT*2.6+uv.y*1.7; objectNormal=normalize(vec3(-cos(cp)*.55*ck-cos(uv.x*13.-uT*3.7)*.22*ck,.10*sin(cp),1.));' : ''}
      ${fish === 1 ? 'float fk=clamp((.6-position.z)/1.7,0.,1.), fa=.03+.25*fk*fk, fp=uT*aF.y+aF.x+position.z*2.7; objectNormal.z-=cos(fp)*2.7*fa*objectNormal.x;' : ''}
      ${fish === 2 ? 'float fa=abs(position.x), fp=uT*aF.y+aF.x-fa*1.5+position.z*.8;' : ''}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
      ${cloth ? 'transformed.z+=(sin(cp)*.42+sin(uv.x*13.-uT*3.7)*.12)*ck*uWave; transformed.y-=ck*ck*uWave*.35;' : ''}
      ${livery ? 'vLp=position;' : ''}
      ${fish === 1 ? 'transformed.x+=sin(fp)*fa; vWet=aF.z;' : fish === 2 ? 'transformed.y+=sin(fp)*fa*fa*.30; vWet=aF.z;' : ''}
      ${weed ? 'vec3 wo=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float wq=position.y*position.y; transformed.x+=sin(uT*.7+wo.x+position.y*3.)*wq*.28; transformed.z+=cos(uT*.55+wo.z+position.y*2.6)*wq*.24;' : ''}`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
      vec4 wq4=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wq4=instanceMatrix*wq4;
      #endif
      vWp=(modelMatrix*wq4).xyz;`,
        )
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vWp; ${fish ? 'varying float vWet;' : ''} ${livery ? 'varying vec3 vLp; float lvG=0.;' : ''} uniform sampler2D uCau; ${AIR}${torn ? NOISE : ''}`,
        )
        .replace(
          '#include <map_fragment>',
          bed
            ? `#include <map_fragment>
      { float m1=texture2D(map,vMapUv*.093+.31).g, m2=texture2D(map,vMapUv.yx*.041+.62).g, g1=texture2D(map,vMapUv*4.7+.17).g; diffuseColor.rgb*=(.45+1.5*m1)*(.5+1.35*m2)*mix(1.,.45+1.6*g1,.55*(1.-smoothstep(12.,34.,length(cameraPosition-vWp)))); }`
            : `#include <map_fragment>
      ${LIVERY[livery] || ''}${torn ? 'if(n3(vLp*vec3(1.5,.75,1.5))*.7+n3(vLp*3.7+5.)*.3>.60-.10*step(vLp.y,7.)) discard;' : ''}`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec3 gn=inverseTransformDirection(normal,viewMatrix), vd=normalize(cameraPosition-vWp);
      ${livery === 1 ? 'outgoingLight+=diffuseColor.rgb*lvG*2.2*(1.-.7*uDepth);' : ''}
      ${sail ? 'outgoingLight+=diffuseColor.rgb*vec3(1.9,.95,.42)*max(dot(-gn,uSun)*.8+.15,0.)*(1.-uDeep)*.55;' : ''}
      if(uDeep>.01){ vec2 cu=vWp.xz*.075+vWp.y*.03; vec3 ca=min(texture2D(uCau,cu+vec2(uT*.018,uT*.011)).rgb,texture2D(uCau,cu*1.27-vec2(uT*.014,-uT*.016)).rgb); outgoingLight+=diffuseColor.rgb*ca*vec3(.9,1.9,1.7)*2.2*max(gn.y*.8+.2,0.)*uDeep*(1.-uDepth*.62); }
      outgoingLight+=pow(1.-max(dot(gn,vd),0.),4.)*envc(normalize(reflect(-vd,gn)+vec3(0.,.3,0.)),5.)*${(rim || 0.35).toFixed(2)}*(.4+.6*smoothstep(-.5,.5,gn.y));
      ${
        fish
          ? `if(vWet>.01){                                    // inside a current: light comes soft from above and broken up by the surface, red is lost first, and the water itself veils the far side
        vec2 fu=vWp.xz*.11+vWp.y*.06; float fc=min(texture2D(uCau,fu+vec2(uT*.03,uT*.021)).g,texture2D(uCau,fu*1.31-vec2(uT*.026,-uT*.03)).g), up=gn.y*.5+.5;
        vec3 wl=mix(vec3(.16,.34,.38),vec3(.95,1.35,1.3),up*up)+vec3(2.4,2.9,2.5)*fc*up+vec3(.9,.62,.38)*pow(max(dot(-vd,uSun),0.),3.)*.35; vec3 wc=diffuseColor.rgb*wl*vec3(.92,.95,.88);
        wc=mix(wc,vec3(.03,.21,.25),.12+.16*pow(1.-max(dot(gn,vd),0.),2.)); outgoingLight=mix(outgoingLight,wc,vWet); }`
          : ''
      }
      outgoingLight=fogged(outgoingLight,vWp);
      #include <opaque_fragment>`,
        )
    }
    m.customProgramCacheKey = () => [cloth ? 1 : 0, weed, sail, rim, bed, fish, livery, torn].join()
    return m
  }
  async function pbr(name, o = {}) {
    const [map, normalMap, orm] = await Promise.all([
      tex(name + '_c', { srgb: true, repeat: o.repeat }),
      tex(name + '_n', { repeat: o.repeat }),
      tex(name + '_m', { repeat: o.repeat }),
    ])
    const m = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      aoMap: orm,
      roughnessMap: orm,
      metalnessMap: orm,
      roughness: 1,
      metalness: 1,
      side: o.two ? THREE.DoubleSide : THREE.FrontSide,
      color: o.color || '#ffffff',
    })
    m.normalScale.setScalar(o.bump || 1)
    return shared(m, o)
  }
  const recolour = (m, c, o = {}) => {
    const k = m.clone()
    k.color.set(c)
    return shared(k, { env: m.userData.env, ...o })
  }
  const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(r, g, b), side: THREE.DoubleSide, toneMapped: false })
  const mesh = (g, m, cast) => {
    const o = new THREE.Mesh(g, m)
    if (cast) o.castShadow = o.receiveShadow = true
    return o
  }
  function grid(rows, cols, f) {
    // a surface from f(row 0..1, col 0..1) => Vector3
    const P = [],
      I = [],
      uv = []
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        const v = f(i / rows, j / cols)
        P.push(v.x, v.y, v.z)
        uv.push(j / cols, i / rows)
      }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j,
          b = a + cols + 1
        I.push(a, b, a + 1, b, b + 1, a + 1)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(I)
    g.computeVertexNormals()
    return g
  }

  // ---------------------------------------------------------------- water
  const wave = (x, z, t) =>
    sin(x * 0.055 + t * 0.8) * 1.15 +
    sin(z * 0.075 - t * 0.95 + x * 0.02) * 0.95 +
    sin((x + z) * 0.13 + t * 1.4) * 0.42 +
    sin((x - z * 1.3) * 0.21 - t * 1.9) * 0.2
  const WAVE = `float wv(vec2 p){ float t=uT; return sin(p.x*.055+t*.8)*1.15+sin(p.y*.075-t*.95+p.x*.02)*.95+sin((p.x+p.y)*.13+t*1.4)*.42+sin((p.x-p.y*1.3)*.21-t*1.9)*.2; }`
  function sea() {
    const prof = []
    for (let i = 0; i <= 90; i++) {
      const y = -182 * pow(1 - i / 90, 1.7)
      prof.push([9.5 + 160 / (-y + 3), y])
    }
    const r0 = prof.at(-1)[0]
    for (let i = 1; i <= 90; i++) prof.push([r0 * pow(1300 / r0, pow(i / 90, 1.15)), 0])
    const g = grid(prof.length - 1, 144, (u, v) => {
      const [r, y] = prof[Math.round(u * (prof.length - 1))],
        a = v * PI * 2
      return V(cos(a) * r, y, sin(a) * r)
    })
    const mat = part =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: U,
        vertexShader: `varying vec3 vW,vN; varying float vR,vH; uniform float uT; ${WAVE}
    void main(){ vec3 p=position; float r=length(p.xz); vR=r; float m=smoothstep(20.,85.,r)*(1.-smoothstep(420.,800.,r)); float h=wv(p.xz); float e=1.2; vec2 g=vec2(wv(p.xz+vec2(e,0.))-h,wv(p.xz+vec2(0.,e))-h)/e;
      float a=atan(p.z,p.x); float lip=smoothstep(12.,26.,r)*(1.-smoothstep(40.,80.,r)); p.y+=h*m+(sin(a*5.+log(r)*9.-uT*2.2)*.8+sin(a*9.+log(r)*15.-uT*3.1)*.35)*lip; float in1=1.-smoothstep(12.,30.,r); p.xz*=1.-in1*(.05*sin(a*3.+p.y*.09+uT*1.6)+.022*sin(a*7.-p.y*.23+uT*2.3));
      vH=h*m; vec3 n=normal; if(n.y<0.) n=-n; if(r<70.) n=mix(normalize(vec3(-p.x,r*.12,-p.z)),n,smoothstep(12.,70.,r)); vN=normalize(n+vec3(-g.x,0.,-g.y)*m*1.5); vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec3 vW,vN; varying float vR,vH; uniform sampler2D uN,uFoam; ${AIR}
    #define PART ${part}
    vec2 dX,dY; vec2 A0,A1; float K;                 // flow round the hole: angle and depth, turned by the current
    void spin(float ph, out vec3 nm, out vec3 fo, out vec3 fo2){ float w=mix(2.,.35,smoothstep(14.,70.,vR)); vec2 q=A0; q.x-=ph*w*.8; vec2 s1=vec2(3.,.034), s2=vec2(5.,.075);
      vec2 u=vec2(q.y*s1.y+q.x*1.+ph*.35, q.x*s1.x); vec2 ux=vec2(dX.y*s1.y+dX.x,dX.x*s1.x), uy=vec2(dY.y*s1.y+dY.x,dY.x*s1.x); fo=textureGrad(uFoam,u,ux,uy).rgb;
      u=vec2(q.y*s2.y+q.x*2.+ph*.6,q.x*s2.x+.37); ux=vec2(dX.y*s2.y+dX.x*2.,dX.x*s2.x); uy=vec2(dY.y*s2.y+dY.x*2.,dY.x*s2.x); fo2=textureGrad(uFoam,u,ux,uy).rgb; float bd=pow(.5+.5*sin(6.2831853*(3.*q.x+q.y*.011)+fo.g*1.8),2.5), b2=pow(.5+.5*sin(6.2831853*(5.*q.x+q.y*.023+.3)+fo2.g*2.2),4.); fo*=.25+1.5*bd; fo2*=.35+1.6*b2; nm=textureGrad(uN,u,ux,uy).rgb*2.-1.; }
    void main(){ vec3 N=normalize(vN); vec3 vd=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW); float inn=PART==0? 0. : PART==2? 1. : 1.-smoothstep(22.,78.,vR); vec3 col=vec3(0.);
      #if PART<2
      if(inn<1.){ vec2 p=vW.xz; vec3 a=texture2D(uN,p*.021+vec2(uT*.010,uT*.006)).rgb*2.-1., b=texture2D(uN,p*.067+vec2(-uT*.021,uT*.013)).rgb*2.-1., c=texture2D(uN,p*.23+vec2(uT*.05,-uT*.04)).rgb*2.-1.;
        float far=exp(-dist*.006); vec2 g=a.xy*.42+b.xy*.36*(.3+.7*far)+c.xy*.24*far; vec3 n=normalize(N+vec3(g.x,0.,-g.y)*(.35+.65*far)); float fr=.02+.98*pow(1.-max(dot(n,vd),0.),5.); fr=mix(fr,.55,smoothstep(150.,900.,dist)*.5);
        vec3 rf=reflect(-vd,n); rf.y=abs(rf.y)+.015; rf=normalize(rf); vec3 rc=skyAt(rf,mix(1.2,4.,1.-far)); float sss=smoothstep(-.6,2.6,vH+a.x*1.2)*pow(max(dot(vd,-uSun)*.5+.5,0.),2.);
        vec3 body=mix(vec3(.004,.022,.034),vec3(.010,.085,.095),smoothstep(-1.8,2.4,vH+b.x))+vec3(.02,.16,.13)*sss; col=mix(body,rc,fr); float sp=max(dot(rf,uSun),0.); col+=vec3(1.,.55,.22)*(pow(sp,220.)*9.+pow(sp,40.)*.5);
        vec3 f1=texture2D(uFoam,p*.022+a.xy*.03+vec2(uT*.004,0.)).rgb,f2=texture2D(uFoam,p*.071-vec2(0.,uT*.008)).rgb; float cr=smoothstep(.9,2.3,vH+b.x*.6+f1.g*.8); float fo=clamp(f1.r*(.10+.5*cr)+f2.r*cr*.8+f1.g*f2.g*cr*1.1,0.,1.); fo*=.35+.65*far; col=mix(col,vec3(.62,.50,.44)*(.55+.6*max(dot(n,normalize(uSun+vec3(0.,.5,0.))),0.)),fo); }
      #endif
      #if PART>0
      if(inn>0.){ float a=atan(vW.z,vW.x)/6.2831853, y=vW.y+log(vR)*mix(0.,24.,smoothstep(14.,34.,vR)); vec3 wx=dFdx(vW), wy=dFdy(vW); float r2=max(dot(vW.xz,vW.xz),1.); A0=vec2(a+y*.0045,y); dX=vec2((vW.x*wx.z-vW.z*wx.x)/r2/6.2831853+dFdx(y)*.0045,dFdx(y)); dY=vec2((vW.x*wy.z-vW.z*wy.x)/r2/6.2831853+dFdy(y)*.0045,dFdy(y));
        float f1=fract(uT/6.),f2=fract(uT/6.+.5),k=abs(f1-.5)*2.; vec3 n1,n2,a1,a2,b1,b2; spin(f1-.5,n1,a1,b1); spin(f2-.5,n2,a2,b2); vec3 nm=mix(n1,n2,k),f=mix(a1,a2,k),g=mix(b1,b2,k);
        vec3 tg=normalize(vec3(-vW.z,0.,vW.x)), bt=cross(N,tg); vec3 n=normalize(N+(tg*nm.y+bt*nm.x)*.75); float dp=clamp(-vW.y/182.,0.,1.); float fr=.03+.97*pow(1.-max(dot(n,vd),0.),5.); vec3 rf=reflect(-vd,n);
        float top=exp(-dp*3.2); float lit=max(dot(n,normalize(vec3(uSun.x,.9,uSun.z))),0.); vec3 thin=mix(vec3(.008,.070,.090),vec3(.002,.022,.045),dp); vec3 c=thin*(.22+1.9*lit*lit)+vec3(.012,.13,.14)*pow(max(nm.x*.5+.5,0.),3.)*(.25+.6*top);
        vec3 up=mix(vec3(.025,.17,.20),skyAt(vec3(rf.x,abs(rf.y),rf.z),4.),top*.7*smoothstep(-.2,.5,rf.y)); c+=up*fr*.9; vec3 h=normalize(vd+normalize(vec3(uSun.x,1.2,uSun.z))); c+=vec3(.8,.85,.75)*pow(max(dot(n,h),0.),90.)*.55*(.3+top);
        float st=smoothstep(.18,.95,f.b*.75+g.b*.5), th=clamp(f.r*.55+g.r*.6,0.,1.), pt=f.g*g.g; float fo=clamp(st*.62+th*.42+pt*.5,0.,1.); fo*=mix(1.,.72,dp); vec3 fc=mix(vec3(.55,.74,.74),vec3(.78,.62,.52),top*.6)*(.30+.85*lit+.15*nm.y)*mix(1.,.55,dp); c=mix(c,fc,fo);
        c=mix(c,envc(-vd,5.),pow(smoothstep(.45,1.,dp),1.6)); col=mix(col,c,inn); }
      #endif
      col=mix(col,fogged(col,vW),inn>.6? .5:1.); gl_FragColor=vec4(col,1.); }`,
      })
    // Three rings with a shader each: open sea, the lip, and the throat. The sea is drawn first, so the throat it hides costs nothing.
    const R = prof.map(q => q[0]),
      i1 = R.findIndex(r => r >= 21.5) - 1,
      i2 = R.findIndex(r => r >= 78),
      all = g.index.array,
      per = 144 * 6,
      out = new THREE.Group()
    ;[
      [i2, prof.length - 1, 0],
      [i1, i2, 1],
      [0, i1, 2],
    ].forEach(([a, b, part], n) => {
      const k = new THREE.BufferGeometry()
      for (const at in g.attributes) k.setAttribute(at, g.attributes[at])
      k.setIndex([...all.slice(a * per, b * per)])
      const o = new THREE.Mesh(k, mat(part))
      o.renderOrder = 0.1 * (n + 1)
      o.frustumCulled = false
      out.add(o)
    })
    return out
  }
  function backdrop() {
    return new THREE.Mesh(
      new THREE.SphereGeometry(1400, 40, 28),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: U,
        vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position.z=gl_Position.w*.99999; }`,
        fragmentShader: `varying vec3 vD; ${AIR}${NOISE} void main(){ vec3 d=normalize(vD); vec3 c=vec3(0.);
      if(uDeep<.99){ vec3 s=skyAt(d,0.); float m=max(dot(d,uSun),0.); s+=vec3(1.,.55,.22)*(pow(m,900.)*14.+pow(m,60.)*.18); c=mix(s,well(d),smoothstep(-.18,-.5,d.y)); }
      if(uDeep>.01){ vec3 b=deepBase(d); float a=atan(d.x,-d.z), up=smoothstep(-.35,.8,d.y); float r=n3(vec3(a*6.+d.y*1.2,uT*.10,2.))*.55+n3(vec3(a*17.+d.y*2.,uT*.16,6.))*.45; b*=1.+up*(1.-uDepth*.6)*(pow(r,3.)*5.5-.35); c=mix(c,b,uDeep); }
      gl_FragColor=vec4(c,1.); }`,
      }),
    )
  }
  function skyRiver(pts, r) {
    // a ribbon of sea that has left the ground
    const c = new THREE.CatmullRomCurve3(pts),
      g = new THREE.TubeGeometry(c, 260, r, 28),
      m = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: U,
        vertexShader: `varying vec2 vU; varying vec3 vW,vN,vT; ${AIR}${NOISE} void main(){ vU=uv; float a=uv.y*6.2831853; vec3 q=vec3(uv.x*30.-uT*1.3,cos(a)*1.1,sin(a)*1.1+uT*.12); float k=n3(q)*.65+n3(q*2.3+3.)*.35-.42; vec3 p=position+normal*k*${(r * 1.15).toFixed(2)}; vN=normal; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec2 vU; varying vec3 vW,vN; uniform sampler2D uN,uFoam; ${AIR} void main(){ vec3 vd=normalize(cameraPosition-vW); vec3 fN=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(fN,vd)<0.) fN=-fN; vec3 N0=normalize(mix(normalize(vN),fN,.35));
      vec2 u=vec2(vU.y*2.,vU.x*13.-uT*.32); vec3 nm=texture2D(uN,u).rgb*2.-1., n2=texture2D(uN,u*vec2(2.,1.7)+vec2(0.,-uT*.3)).rgb*2.-1.; vec3 tx=normalize(cross(N0,vec3(0.,1.,.01))); vec3 n=normalize(N0+(tx*(nm.x+n2.x*.5)+cross(N0,tx)*(nm.y+n2.y*.5))*.32); float nv=max(dot(n,vd),0.);
      float fr=.03+.97*pow(1.-nv,3.5); vec3 rf=reflect(-vd,n), rr=refract(-vd,n,.75); float bk=pow(max(dot(-vd,uSun)*.5+.5,0.),4.); vec3 thru=mix(vec3(.006,.10,.13),vec3(.05,.42,.42),smoothstep(.1,.9,nv)*.55+.45*bk)+skyAt(rr,3.)*vec3(.10,.26,.28); vec3 c=mix(thru,skyAt(rf,2.),fr*.85); c+=vec3(1.,.50,.20)*(pow(max(dot(rf,uSun),0.),120.)*4.+bk*(1.-nv)*.35);
      vec3 f=texture2D(uFoam,vec2(vU.y*3.,vU.x*7.-uT*.24)).rgb,g=texture2D(uFoam,vec2(vU.y*5.+.3,vU.x*15.-uT*.42)).rgb; float fo=clamp(smoothstep(.25,1.,f.b*.8+g.b*.6)*.9+f.r*g.r*.8+f.g*g.g*.5,0.,1.); c=mix(c,vec3(.95,.80,.72)*(.40+.6*max(dot(n,normalize(uSun+vec3(0.,.6,0.))),0.)+.5*bk),fo*.85); float e=smoothstep(0.,.05,vU.x)*smoothstep(1.,.95,vU.x);
      gl_FragColor=vec4(fogged(c,vW),clamp(.34+.46*(1.-nv)+fr*.3+fo*.5,0.,1.)*smoothstep(.0,.22,abs(dot(normalize(vN),vd)))*e); }`,
      })
    const o = new THREE.Mesh(g, m)
    o.userData.c = c
    o.frustumCulled = false
    return o
  }
  function fallsMat() {
    // water spilling off an island, thinning into mist
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: U,
      vertexShader: `varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec2 vU; varying vec3 vW; uniform sampler2D uFoam; ${AIR} void main(){ float y=pow(vU.y,.7); vec3 a=texture2D(uFoam,vec2(vU.x*.55,y*.9-uT*.22)).rgb,b=texture2D(uFoam,vec2(vU.x*1.1+.4,y*1.5-uT*.34)).rgb; float s=clamp(a.b*.9+b.b*.8+a.r*.4+.22,0.,1.); float ed=smoothstep(0.,.25,vU.x)*smoothstep(1.,.75,vU.x); vec3 c=mix(vec3(.16,.30,.36),vec3(.80,.66,.58),s); gl_FragColor=vec4(fogged(c,vW),s*ed*(1.-smoothstep(.45,1.,vU.y))*smoothstep(0.,.03,vU.y)*.95); }`,
    })
  }
  const KINDS = [
    // the kinds of fish: size, shoal, spread, speed, tail beat, how common, and whether they leap
    { k: 'mackerel', s: 1.25, n: [9, 18], gap: 15, v: [7, 10], beat: 9, w: 4, leap: 1 },
    { k: 'snapper', s: 1.75, n: [3, 6], gap: 14, v: [5, 7], beat: 5.5, w: 3, leap: 1 },
    { k: 'angel', s: 1.45, n: [5, 9], gap: 11, v: [4, 6], beat: 5, w: 3 },
    { k: 'parrot', s: 1.9, n: [2, 5], gap: 14, v: [5, 7], beat: 5, w: 2.4 },
    { k: 'ray', s: 2.5, n: [1, 2], gap: 14, v: [5, 6], beat: 1.9, w: 1.8 },
  ]
  const pick = not => {
    const l = KINDS.filter(q => q !== not)
    let x = rnd(
      0,
      l.reduce((a, q) => a + q.w, 0),
    )
    return l.find(q => (x -= q.w) <= 0) || l[0]
  }
  const BUBBLE = `
vec4 bubble(vec2 p, float q, vec2 up, vec3 lit){          // a pocket of air: uneven, squashed as it climbs, a silver mirror where light is trapped at its skin, nearly clear in the middle
  vec2 u=normalize(up+vec2(1e-4)); p=vec2(dot(p,vec2(u.y,-u.x)),dot(p,u)); float big=smoothstep(.55,1.,q); p.y+=p.x*p.x*big*.35*(.4+fract(q*91.)); p/=vec2(1.,mix(.94,.68,big));
  float a=atan(p.y,p.x); p*=1.+(.07*sin(a*2.+q*37.+uT*(3.+q*2.))+.05*sin(a*3.-q*61.-uT*4.3))*(.35+big); float r=length(p)*2.15; if(r>1.) return vec4(0.);
  float z=sqrt(1.-r*r), skin=smoothstep(.58,.97,r), ov=length(up); vec3 N=vec3(p*2.15,z); float sky=smoothstep(-.35,.85,N.y*ov+.35*(1.-ov)+.10*sin(N.x*9.+q*20.+uT*2.)), low=smoothstep(.15,.95,-N.y*ov)*smoothstep(.45,.85,r);
  vec3 c=mix(lit*.22,lit*1.5+vec3(.10,.13,.13),sky*sky); c+=lit*.55*low; float al=skin*(.30+.62*sky*sky)+low*.22+.045+.10*sky*(1.-z); return vec4(c,al*smoothstep(1.,.90,r)); }
`
  function motes(n, box3, size, colour, rise, glows) {
    // bubbles, spray and sparks that wrap round the camera
    const g = new THREE.BufferGeometry(),
      P = [],
      Q = []
    const air = !glows && rise > 0
    let hx,
      hy,
      hz2,
      hn = 0
    for (let i = 0; i < n; i++) {
      if (!air) P.push(rnd(), rnd(), rnd())
      else {
        if (hn-- <= 0) {
          hn = rnd(5, 34)
          hx = rnd()
          hy = rnd()
          hz2 = rnd()
        }
        const w = 0.012 + 0.03 * rnd()
        P.push(hx + (rnd() + rnd() - 1) * w, hy + (rnd() + rnd() - 1) * 0.16, hz2 + (rnd() + rnd() - 1) * w)
      }
      Q.push(rnd())
    } // bubbles come in strings, not evenly
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute('q', new THREE.Float32BufferAttribute(Q, 1))
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: glows ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        ...U,
        uB: { value: box3 },
        uS: { value: size },
        uC: { value: new THREE.Color(colour) },
        uR: { value: rise },
        uA: { value: 0 },
        uH: { value: 600 },
      },
      vertexShader: `attribute float q; varying float vQ,vD; varying vec2 vUp; uniform vec3 uB; uniform float uS,uR,uH,uT; void main(){ vQ=q; vec3 p=position*uB; p.y+=uT*uR*(.5+q); p.x+=sin(uT*(.6+q)+q*40.)*.6; vec3 c=cameraPosition-uB*.5; p=c+mod(p-c,uB); vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; vD=-v.z; vUp=(viewMatrix*vec4(0.,1.,0.,0.)).xy; gl_PointSize=min(uS*${air ? '(.16+1.5*pow(q,7.))' : '(.3+q*q*1.4)'}*uH/max(-v.z,1.),uH*.05); }`,
      fragmentShader: `uniform vec3 uC; uniform float uA; varying float vQ,vD; varying vec2 vUp; ${air ? AIR + BUBBLE : ''} void main(){ vec2 p=vec2(gl_PointCoord.x-.5,.5-gl_PointCoord.y); ${air ? 'vec4 b=bubble(p,vQ,vUp,lin(uC)*(1.-uDepth*.45)); b.a*=uA*exp(-vD*.016)*smoothstep(.8,3.,vD); if(b.a<.004) discard; gl_FragColor=b;' : `float r=length(p)*2.; if(r>1.) discard; ${glows ? 'gl_FragColor=vec4(uC*1.6,pow(1.-r,2.2)*uA);' : 'gl_FragColor=vec4(uC*(.75+.35*vQ),pow(1.-r,1.4)*.5*uA);'}`} }`,
    })
    const o = new THREE.Points(g, m)
    o.frustumCulled = false
    return o
  }

  function pool() {
    // the churning water at the foot of the fall, rushing up to meet you
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: U,
      vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vW; uniform sampler2D uN,uFoam; ${AIR}
    void main(){ vec2 p=vW.xz; float r=length(p), a=atan(p.y,p.x), tw=uT*.9+5./(r*.35+1.); mat2 R=mat2(cos(tw),-sin(tw),sin(tw),cos(tw)); vec2 q=R*p; vec3 vd=normalize(cameraPosition-vW);
      vec3 n=texture2D(uN,q*.055+uT*.03).rgb+texture2D(uN,q.yx*.13-uT*.05).rgb-1.; vec3 N=normalize(vec3(n.x*1.3,1.,n.y*1.3)); vec3 f1=texture2D(uFoam,q*.045+n.xy*.05).rgb, f2=texture2D(uFoam,q.yx*.12-n.xy*.06+uT*.04).rgb; float boil=smoothstep(13.,3.,r);
      float foam=clamp(f1.r*1.1+f2.r*.6+f1.g*.45*smoothstep(3.,11.,r)+boil*(f2.g*.9+f1.r*.5)-.22,0.,1.); vec3 c=lin(mix(vec3(.05,.40,.46),vec3(.36,.90,.86),boil*.8+.25*n.x)); c+=pow(max(dot(reflect(-vd,N),normalize(vec3(.15,1.,.1))),0.),60.)*.9; c=mix(c,vec3(.86,.97,.95)*(.62+.5*f2.g),foam);
      float d=length(cameraPosition-vW); vec3 gl=lin(vec3(.34,.82,.80)); c=mix(c,gl,1.-exp(-d*.012)); gl_FragColor=vec4(c,1.-smoothstep(3.2,8.4,r+n.x*1.5)*smoothstep(8.,34.,d)); }`,
    })
    const o = mesh(new THREE.PlaneGeometry(90, 90).rotateX(-PI / 2), m)
    o.position.y = POOL
    o.frustumCulled = false
    return o
  }
  function rush(n) {
    // white water and bubbles streaming past you after you hit; placed in front of the eye, not in the world
    const g = new THREE.BufferGeometry(),
      P = [],
      Q = []
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.283),
        r = 0.5 + 7 * Math.sqrt(rnd())
      P.push(cos(a) * r, sin(a) * r, rnd(2, 44))
      Q.push(rnd())
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute('q', new THREE.Float32BufferAttribute(Q, 1))
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: { ...U, uAge: { value: 9 }, uA: { value: 0 }, uH: { value: 600 }, uUp: { value: new THREE.Vector2(0, 1) } },
      vertexShader: `attribute float q; varying float vQ,vK; varying vec2 vUp; uniform float uAge,uH; uniform vec2 uUp; void main(){ vQ=q; vUp=uUp; float e=1.-exp(-uAge*1.15); vec3 p=vec3(position.xy*(1.+.35*e),-position.z+(20.+26.*q)*e); p.xy+=uUp*(uAge*uAge*1.1+uAge*1.5)*(.5+q)+.25*vec2(sin(uAge*5.+q*50.),cos(uAge*4.+q*70.)); vK=smoothstep(-.9,-2.6,p.z)*smoothstep(3.2,1.2,uAge+q*.8); gl_Position=projectionMatrix*vec4(p,1.); gl_PointSize=min((.07+.34*pow(q,5.)+.55*step(fract(q*7.3),.16))*uH/max(-p.z,.8),uH*.13); }`,
      fragmentShader: `uniform float uA; varying float vQ,vK; varying vec2 vUp; ${AIR}${BUBBLE} void main(){ vec2 p=vec2(gl_PointCoord.x-.5,.5-gl_PointCoord.y); float r=length(p)*2.; vec3 lit=vec3(.62,.92,.90); vec4 b=bubble(p,vQ,vUp,lit); float milk=pow(max(1.-r,0.),1.6)*.26*step(fract(vQ*7.3),.16); b.a*=step(.16,fract(vQ*7.3)); b=vec4(mix(b.rgb,lit*1.05,milk/(milk+b.a+.01)),max(b.a,milk)); if(b.a<.004) discard; gl_FragColor=vec4(b.rgb,b.a*vK*uA); }`,
    })
    const o = new THREE.Points(g, m)
    o.frustumCulled = false
    o.renderOrder = 9
    return o
  }

  // ---------------------------------------------------------------- things made from the models
  let ART = {}
  function ship({ turn = 1, s = 1, sail = '#ffffff', wood = '#ffffff', flag = false, far = false, cast = false, env = 'above', torn = 0 } = {}) {
    // with the flag comes all the rest of the captain's livery
    const g = new THREE.Group(),
      q = far ? ART.shipfar : ART.ship,
      f = far ? '_far' : '',
      k = 'ship' + env + wood + flag,
      M = (ART[k] ||= [recolour(ART.half, wood, { env, livery: flag ? 1 : 0 }), recolour(ART.centre, wood, { env, livery: flag ? 3 : 0 })])
    g.add(
      mesh(q['hull' + f], M[0], cast),
      mesh(q['centre' + f], M[1], cast),
      mesh(q['sails' + f], (ART['sail' + env + sail + flag] ||= recolour(ART.sails, sail, { env, sail: 1, livery: flag ? 2 : 0, torn })), cast),
    )
    if (env !== 'deep') g.add(mesh(ART.ship.glow, (ART.lit ||= glow(5, 2.3, 0.7))))
    if (flag) {
      const f2 = mesh((ART.flagG ||= new THREE.PlaneGeometry(3.4, 2.27, 26, 10).translate(1.7, 0, 0)), flagMat(0.7, env))
      f2.position.set(0, 14.1, 0.66)
      f2.rotation.y = turn
      f2.scale.setScalar(1.35)
      g.add(
        f2,
        mesh(
          (ART.poleG ||= new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 12.6, 0.66), V(0, 14.2, 0.66), V(0, 15.8, 0.66)]), 4, 0.06, 6)),
          M[1],
        ),
      )
    }
    if (flag)
      g.add(
        mesh(
          ART.captain.shipfun,
          (ART['fun' + env] ||= Object.assign(recolour(ART.shipfunM, '#ffffff', { env, rim: 0.6 }), {
            emissive: new THREE.Color(env === 'deep' ? '#26332f' : '#5a4a44'),
            emissiveMap: ART.shipfunM.map,
          })),
          cast,
        ),
      ) // the figurehead, the eyes and the washing
    g.scale.setScalar(s)
    return g
  }
  const flagMat = (w, env) =>
    (ART['flag' + w + env] ||= shared(new THREE.MeshStandardMaterial({ map: ART.flag, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }), {
      env,
      cloth: w,
      sail: 1,
    }))
  const cardG = [0, 1, 2, 3, 4, 5].map(i => {
    const g = grid(8, 6, (u, v) =>
        V((v - 0.5) * 1.5 * (i === 5 ? -1 : 1), (0.5 - u) * 2.1, 0.13 * sin(PI * u) + 0.03 * sin(PI * v) + (i === 5 ? -0.008 : 0.008)),
      ),
      uv = g.attributes.uv
    for (let j = 0; j < uv.count; j++) uv.setX(j, (i + 0.004 + uv.getX(j) * 0.992) / 6)
    return g
  })
  const card = (i, s = 1, env = 'fall') => {
    const g = new THREE.Group(),
      m = (ART['card' + env] ||= shared(
        new THREE.MeshStandardMaterial({ map: ART.cards, roughness: 0.75, color: env === 'deep' ? '#b9ad98' : '#f2eee6' }),
        { env },
      ))
    g.add(mesh(cardG[i % 5], m, env === 'deep'), mesh(cardG[5], m))
    g.scale.setScalar(s)
    return g
  }
  const thing = (n, s = 1, env = 'fall', part = n) => {
    const m = mesh(
      Object.values(ART[n])[0] && (ART[n][part] || Object.values(ART[n])[0]),
      env === 'fall' ? ART[part + 'M'] : (ART[part + 'M' + env] ||= recolour(ART[part + 'M'], '#ffffff', { env })),
      env === 'deep',
    )
    m.scale.setScalar(s)
    return m
  }

  // ---------------------------------------------------------------- the skeleton
  function skeleton() {
    const J = {},
      root = new THREE.Group(),
      G = (n, p, x, y, z) => {
        const g = new THREE.Group()
        g.position.set(x, y, z)
        p.add(g)
        J[n] = g
        return g
      },
      B = n => mesh(ART.bones[n], ART[n + 'M'], true)
    const hips = G('hips', root, 0, 0, 0)
    hips.add(B('pelvis'), B('garb'))
    const chest = G('chest', hips, 0, 0.1, 0)
    chest.add(B('chest'))
    const head = G('head', chest, 0, 2.5, -0.05)
    head.add(B('skull'))
    for (const s of [-1, 1]) {
      const e = mesh(new THREE.SphereGeometry(0.036, 12, 10), (ART.eyeglow ||= glow(6, 2.2, 0.5)))
      e.position.set(s * 0.235, 0.565, 0.36)
      head.add(e)
    }
    const jaw = G('jaw', head, 0, 0.16, 0)
    jaw.add(B('jaw'))
    const hat = thing('hat', 0.98, 'deep')
    hat.position.set(0, 0.98, -0.06)
    head.add(hat)
    J.hat = hat
    const tash = mesh(
      ART.captain.tache,
      Object.assign(ART.tacheM, { emissive: new THREE.Color('#ff5a78'), emissiveMap: ART.tacheM.map, emissiveIntensity: 0.32 }),
      true,
    )
    tash.position.set(0, 0.26, 0.69)
    head.add(tash)
    for (const [n, s] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const up = G('arm' + n, chest, s * 0.9, 2.26, 0),
        a = B('humerus')
      a.scale.x = s
      up.add(a)
      const lo = G('fore' + n, up, 0, -1.36, 0),
        b = B('forearm')
      b.scale.x = s
      lo.add(b)
      G('hand' + n, lo, 0, -1.2, 0).add(B(s < 0 ? 'handl' : 'handr'))
      const th = G('leg' + n, hips, s * 0.42, -0.05, 0),
        c = B('femur')
      c.scale.x = s
      th.add(c)
      const sh = G('shin' + n, th, 0, -1.84, 0),
        d = B('shin')
      d.scale.x = s
      sh.add(d)
      const f = B('foot')
      f.scale.x = s
      G('foot' + n, sh, 0, -1.72, 0).add(f)
    }
    ;[0, 1, 2].forEach(i => {
      const c = card(i, 0.52, 'deep')
      c.position.set((i - 1) * 0.24, -0.66 - abs(i - 1) * -0.03, 0.34 + i * 0.02)
      c.rotation.set(PI * 0.97, PI, (i - 1) * 0.3)
      J.handR.add(c)
    })
    root.userData.J = J
    return root
  }
  // joint angles: drifting down, and sitting at the table
  const SINK = {
    hips: [0.12, 0, 0.12],
    chest: [0.1, 0.12, 0],
    head: [0.16, 0.28, 0.18],
    jaw: [0.42, 0, 0],
    armL: [-2.5, 0, -0.85],
    foreL: [-0.5, 0, 0],
    armR: [-1.9, 0, 0.95],
    foreR: [-0.75, 0, 0],
    handR: [0.1, 0, 0],
    legL: [-1, 0, -0.2],
    shinL: [0.7, 0, 0],
    legR: [-0.45, 0, 0.22],
    shinR: [0.95, 0, 0],
    footL: [0.6, 0, 0],
    footR: [0.6, 0, 0],
    handL: [-0.3, 0, 0],
  }
  const SIT = {
    hips: [0, 0, 0],
    chest: [0.13, 0, 0],
    head: [0.05, 0.22, 0],
    jaw: [0.16, 0, 0],
    armL: [-0.75, 0, -0.16],
    foreL: [-0.95, 0, 0.25],
    armR: [-0.72, 0, 0.1],
    foreR: [-1.35, 0, -0.25],
    handR: [0.55, 2.7, 0],
    legL: [-1.52, 0, -0.12],
    shinL: [1.5, 0, 0],
    legR: [-1.52, 0, 0.12],
    shinR: [1.5, 0, 0],
    footL: [0, 0, 0],
    footR: [0, 0, 0],
    handL: [0.2, 0, 0],
  }

  // ---------------------------------------------------------------- the leviathan
  function leviathan() {
    const R = 130,
      C = 26,
      g = new THREE.BufferGeometry(),
      n = (R + 1) * (C + 1),
      P = new Float32Array(n * 3),
      N = new Float32Array(n * 3),
      uv = new Float32Array(n * 2),
      I = [],
      LEN = 118
    const rad = s =>
      s < 0.12
        ? lerp(3.5, 3.1, smooth(0, 0.07, s)) + 2.6 * smooth(0.05, 0.16, s)
        : (3.1 + 2.6 * smooth(0.05, 0.16, s)) * pow(1 - smooth(0.3, 1.02, s), 0.8) + 0.22
    for (let i = 0; i <= R; i++)
      for (let j = 0; j <= C; j++) {
        const q = i * (C + 1) + j
        uv[q * 2] = j / C
        uv[q * 2 + 1] = (i / R) * 7
      }
    for (let i = 0; i < R; i++)
      for (let j = 0; j < C; j++) {
        const a = i * (C + 1) + j,
          b = a + C + 1
        I.push(a, b, a + 1, b, b + 1, a + 1)
      }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setIndex(I)
    const skin = ART.levskinM
    skin.side = THREE.DoubleSide
    const body = mesh(g, skin)
    body.frustumCulled = false
    const finM = shared(
      new THREE.MeshStandardMaterial({ map: ART.fin, normalMap: ART.finN, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5 }),
      { env: 'deep' },
    )
    const fr = 120,
      fm = new THREE.BufferGeometry(),
      fuv = [],
      fi = []
    for (let i = 0; i <= fr; i++) {
      fuv.push((i / fr) * 6, 0.98, (i / fr) * 6, 0.01)
      if (i < fr) {
        const a = i * 2
        fi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    fm.setAttribute('position', new THREE.BufferAttribute(new Float32Array((fr + 1) * 6), 3))
    fm.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((fr + 1) * 6), 3))
    fm.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2))
    fm.setIndex(fi)
    const fin = mesh(fm, finM)
    fin.frustumCulled = false
    const H = new THREE.Group(),
      jaw = new THREE.Group(),
      L = n2 => mesh(ART.lev[n2], ART[n2 + 'M'])
    H.add(L('levhead'), L('levtopbits'))
    jaw.add(L('levjaw'), L('levjawbits'))
    jaw.position.set(0, -1.5, 0)
    H.add(jaw)
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 256
    const x = c.getContext('2d')
    {
      const im = x.createImageData(512, 256)
      for (let j = 0; j < 256; j++)
        for (let i = 0; i < 512; i++) {
          const lo = (i / 512 - 0.25) * PI * 2,
            la = (0.5 - j / 256) * PI,
            dx = cos(la) * sin(lo),
            dy = sin(la),
            fz = cos(la) * cos(lo),
            r = fz > 0 ? hypot(dx, dy) : 2,
            a = Math.atan2(dy, dx),
            pu = hypot(dx * 4.4, dy * 1.25),
            ir = 0.72 + 0.28 * sin(a * 37 + sin(a * 9) * 3) * (1 - r),
            q = (j * 512 + i) * 4,
            k = smooth(0.62, 0.56, r),
            v = smooth(0.42, 0.5, pu)
          const o = [255 * (1 - r * 0.55) * ir, 178 * (1 - r * 1.05) * ir, 40 * (1 - r) * ir],
            w = [60, 48, 34]
          for (let e = 0; e < 3; e++) im.data[q + e] = lerp(w[e], o[e] * v * smooth(0.62, 0.5, r), k)
          im.data[q + 3] = 255
        }
      x.putImageData(im, 0, 0)
    }
    const et = new THREE.CanvasTexture(c)
    et.colorSpace = THREE.SRGBColorSpace
    const eyeM = shared(new THREE.MeshStandardMaterial({ map: et, roughness: 0.06, emissive: '#ffffff', emissiveMap: et, emissiveIntensity: 3 }), {
      env: 'deep',
    })
    for (const s of [-1, 1]) {
      const e = mesh(new THREE.SphereGeometry(0.88, 28, 20), eyeM)
      e.position.set(s * 2.62, 1.75, 3.35)
      e.rotation.set(0, s * 1.12, 0)
      H.add(e)
      const fg = grid(14, 22, (u, v) => {
        const a = lerp(-1.15, 1.2, v),
          r = 0.4 + (1 - u) * (5.2 + 0.5 * sin(v * 9))
        return V(s * (3 + r * cos(a) * 0.72), 0.3 + r * sin(a), -2.2 - r * 0.66 + 0.25 * sin(v * 24))
      })
      H.add(mesh(fg, finM))
    }
    const flip = s => {
        // a broad paddle, swept back and hanging down, so it shows its face from the side and not its edge
        const g2 = grid(20, 14, (u, v) => {
            const k = 1 - u,
              wide = 4.2 + 6.4 * sin(PI * pow(k, 0.7) * 0.86) // narrow at the shoulder, widest a third of the way out
            return V(s * (k * 16 - k * k * 2.5 - 1), 1.1 * sin(v * PI) * (1 - k * 0.7) - k * 8 - k * k * 6, (v - 0.5) * wide - k * k * 13)
          }),
          rib = g2.attributes.uv,
          h = new THREE.Group()
        for (let i = 0; i < rib.count; i++) rib.setX(i, rib.getX(i) * 0.5) // ribs as broad as the back fin's
        h.add(mesh(g2, finM))
        return h
      },
      fl = flip(-1),
      frr = flip(1)
    const tail = new THREE.Group()
    for (const s of [-1, 1])
      tail.add(
        mesh(
          grid(12, 8, (u, v) => {
            const k = 1 - u
            return V(0.4 * k * k, s * k * 8, -k * k * 7 + (v - 0.5) * lerp(3.2, 2.4, k))
          }),
          finM,
        ),
      )
    const G = new THREE.Group()
    G.add(body, fin, H, fl, frr, tail)
    const up = V(0, 1, 0),
      T = V(),
      S = V(),
      W = V(),
      A = V(),
      B = V(),
      M = new THREE.Matrix4()
    // its road through the water: a great loop round the way down
    const road = new THREE.CatmullRomCurve3(
      [
        V(130, -190, -190),
        V(70, -214, -120),
        V(8, -232, -66),
        V(-34, -246, -38),
        V(-52, -262, -4),
        V(-22, -276, 40),
        V(34, -284, 44),
        V(62, -290, -2),
        V(44, -297, -44),
        V(-6, -306, -64),
        V(-58, -318, -58),
        V(-88, -330, -12),
        V(-60, -338, 66),
        V(20, -346, 100),
        V(120, -350, 60),
      ],
      false,
      'centripetal',
    )
    const len = road.getLength()
    const pos = (d, t, o) => {
      const u = clamp(d / len, 0, 1)
      road.getPointAt(u, o)
      const w = sin(d * 0.085 + t * 1.15) * 1.9,
        y = cos(d * 0.06 + t * 0.8) * 1.5
      o.x += w
      o.y += y
      return o
    }
    const frame = (d, t) => {
      pos(d + 0.8, t, B)
      pos(d - 0.8, t, A)
      T.copy(B).sub(A).normalize()
      S.crossVectors(up, T).normalize()
      W.crossVectors(T, S)
      pos(d, t, A)
    }
    const place = (o, d, t) => {
      frame(d, t)
      M.makeBasis(S, W, T)
      o.position.copy(A)
      o.quaternion.setFromRotationMatrix(M)
    }
    G.userData.update = (k, t) => {
      const head = lerp(LEN * 0.3, len - 14, k)
      let f = 0
      for (let i = 0; i <= R; i++) {
        const s = i / R
        frame(head - s * LEN, t)
        const r = rad(s)
        for (let j = 0; j <= C; j++) {
          const a = (j / C) * PI * 2,
            c2 = cos(a),
            u = sin(a),
            q = (i * (C + 1) + j) * 3,
            rx = r * 0.88,
            ry = r * (u < 0 ? 0.92 : 1.04)
          P[q] = A.x + S.x * c2 * rx + W.x * u * ry
          P[q + 1] = A.y + S.y * c2 * rx + W.y * u * ry
          P[q + 2] = A.z + S.z * c2 * rx + W.z * u * ry
          N[q] = S.x * c2 + W.x * u
          N[q + 1] = S.y * c2 + W.y * u
          N[q + 2] = S.z * c2 + W.z * u
        }
      }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true
      const fp = fm.attributes.position.array,
        fn = fm.attributes.normal.array
      for (let i = 0; i <= fr; i++) {
        const s = lerp(0.035, 0.97, i / fr)
        frame(head - s * LEN, t)
        const r = rad(s) * 0.98,
          hgt = 1.4 + 4.2 * sin(PI * pow(s, 0.6)),
          sw = sin(s * 26 - t * 2) * 0.7
        for (const [e, y, x2] of [
          [0, r, 0],
          [1, r + hgt, sw],
        ]) {
          f = (i * 2 + e) * 3
          const bk = e * 2.4
          fp[f] = A.x + W.x * y + S.x * x2 - T.x * bk
          fp[f + 1] = A.y + W.y * y + S.y * x2 - T.y * bk
          fp[f + 2] = A.z + W.z * y + S.z * x2 - T.z * bk
          fn[f] = S.x
          fn[f + 1] = S.y
          fn[f + 2] = S.z
        }
      }
      fm.attributes.position.needsUpdate = fm.attributes.normal.needsUpdate = true
      place(H, head + 1.6, t)
      jaw.rotation.x = 0.3 + 0.16 * sin(t * 0.7)
      for (const [o, s] of [
        [fl, -1],
        [frr, 1],
      ]) {
        place(o, head - LEN * 0.17, t)
        o.position.addScaledVector(S, s * 3.6).addScaledVector(W, -1.6)
        o.children[0].rotation.z = s * (-0.1 + 0.3 * sin(t * 1.1))
      }
      place(tail, head - LEN * 0.985, t)
      tail.rotateY(0.3 * sin(t * 1.4))
    }
    return G
  }

  // ---------------------------------------------------------------- the world
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping
  renderer.setPixelRatio(1)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  // All of the first scene is on its way before anything is built. This waits for the renderer, so a device with no 3D downloads none of it.
  for (const p of ['base', 'above-models', 'above']) pack(p + (phone && !p.endsWith('models') ? '-small' : '')).catch(() => {})
  const scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(52, 1, 0.3, 3000)
  ;[U.uSky.value, U.uN.value, U.uFoam.value, U.uCau.value] = await Promise.all([
    tex('sky', { srgb: true }),
    tex('water_n', { repeat: true }),
    tex('foam', { repeat: true }),
    tex('caustic', { repeat: true }),
  ])
  U.uSky.value.wrapS = THREE.RepeatWrapping
  U.uFoam.value.anisotropy = U.uN.value.anisotropy = phone ? 2 : 4
  const back = backdrop()
  back.renderOrder = 0.5
  back.frustumCulled = false
  scene.add(back)
  {
    const pm = new THREE.PMREMGenerator(renderer),
      s = new THREE.Scene()
    s.add(back)
    for (const [n, a, b] of [
      ['above', 0, 0],
      ['fall', 0.45, 0.1],
      ['deep', 1, 0.35],
    ]) {
      U.uDeep.value = a
      U.uDepth.value = b
      envs[n] = pm.fromScene(s, 0.02, 0.1, 3000).texture
    }
    pm.dispose()
    scene.add(back)
  }
  const sun = new THREE.DirectionalLight('#ffb066', 3.4),
    lamp = new THREE.PointLight('#ff9a48', 0, 60, 1.6),
    fillL = new THREE.HemisphereLight('#8090c0', '#5a3a30', 0.5)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(phone ? 1024 : 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.06
  scene.add(sun, sun.target, lamp, fillL)
  const above = new THREE.Group(),
    fall = new THREE.Group(),
    deep = new THREE.Group()
  scene.add(above, fall, deep)
  above.visible = fall.visible = deep.visible = false
  const ready = { above: false, fall: false, deep: false }
  const water = sea(),
    foot = pool(),
    gush = rush(phone ? 700 : 1100)
  scene.add(water, foot, gush)
  const set = o =>
    Promise.all(
      Object.entries(o).map(async ([k, v]) => {
        ART[k] = await v
      }),
    )

  // --- above
  const shoal = (q, l, env, into) => {
    // one kind of fish, many times over: aF holds each one's beat, how fast it swims, and how much water is over it
    const g = ART.fishes[q.k].clone(),
      base = ART[q.k + 'M'],
      M = (ART[q.k + env] ||= env === 'deep' ? recolour(base, '#ffffff', { env, rim: 0.12, fish: q.k === 'ray' ? 2 : 1 }) : base)
    M.envMapIntensity = env === 'deep' ? 0.9 : 0.8
    const m = new THREE.InstancedMesh(g, M, l.length),
      a = new THREE.InstancedBufferAttribute(new Float32Array(l.length * 3), 3)
    l.forEach((f, i) => a.setXYZ(i, f.w, q.beat * rnd(0.85, 1.15), env === 'deep' ? 0 : 1))
    g.setAttribute('aF', a)
    m.frustumCulled = false
    l.forEach((_, i) => m.setColorAt(i, new THREE.Color().setScalar(rnd(0.78, 1.08))))
    into.add(m)
    return m
  }
  let flagship,
    caught,
    far1,
    far2,
    flyer,
    isles,
    r1,
    r2,
    spray,
    schools = []
  async function buildAbove() {
    await set({
      ship: model('ship'),
      shipfar: model('shipfar'),
      half: pbr('half', { two: 1 }),
      centre: pbr('centre', { two: 1 }),
      sails: pbr('sails', { two: 1 }),
      flag: tex('flag', { srgb: true, flip: true }),
      ...Object.fromEntries(
        [0, 1, 2, 3, 4].flatMap(n => [
          ['i' + n, model('isl' + n)],
          [`i${n}M`, pbr('island' + n, { bump: 1.3 })],
          ['p' + n, get(`island${n}.json`).then(r => JSON.parse(new TextDecoder().decode(r)))],
        ]),
      ),
      extras: model('extras'),
      millM: pbr('mill', { two: 1 }),
      bladesM: pbr('blades', { two: 1 }),
      bridgeM: pbr('bridge', { two: 1 }),
      pine: model('pine'),
      broad: model('broad'),
      house: model('house'),
      fishes: model('fishes'),
      ...Object.fromEntries(KINDS.map(({ k }) => [k + 'M', pbr(k, { two: 1, rim: 0.12, fish: k === 'ray' ? 2 : 1 })])),
      captain: model('captain'),
      shipfunM: pbr('shipfun', { two: 1 }),
      tacheM: pbr('tache', { env: 'deep', rim: 0.8 }),
      pineM: pbr('pine', { two: 1 }),
      broadM: pbr('broad'),
      houseM: pbr('house'),
      towerM: pbr('tower'),
    })
    flagship = ship({ flag: true, turn: 1.15, s: 2, cast: true })
    caught = ship({ s: 1.15 })
    far1 = ship({ s: 1.6, far: true })
    far2 = ship({ s: 1.4, sail: '#d9b06a', far: true })
    flyer = ship({ s: 1.25, sail: '#f2dcc0' })
    above.add(flagship, caught, far1, far2, flyer)
    const o = new THREE.Object3D(),
      F = fallsMat(),
      H = Object.fromEntries(Object.entries(ART.house)),
      lit = ART.lit
    const isle = (n, bare) => {
      const g = new THREE.Group(),
        pl = ART['p' + n]
      g.add(mesh(Object.values(ART['i' + n])[0], ART[`i${n}M`]))
      if (bare) return g
      if (n === 3) g.add(mesh(ART.extras.bridge, ART.bridgeM))
      for (const p of pl)
        if (p[0] === 'M') {
          const m = new THREE.Group(),
            b = mesh(ART.extras.blades, ART.bladesM)
          b.position.set(0, 2.06, 0.8)
          b.userData.spin = 1
          m.add(mesh(ART.extras.mill, ART.millM), b)
          m.position.set(p[1], p[2], p[3])
          m.scale.setScalar(p[4])
          g.add(m)
          g.userData.blades = b
        }
      for (const [k, geo, mat] of [
        ['P', Object.values(ART.pine)[0], ART.pineM],
        ['B', Object.values(ART.broad)[0], ART.broadM],
        ['C', H.house, ART.houseM],
        ['C', H.houseglow, lit],
        ['T', H.tower, ART.towerM],
        ['T', H.towerglow, lit],
      ]) {
        const L = pl.filter((p, i) => p[0] === k && !(phone && (k === 'P' || k === 'B') && i % 2))
        if (!L.length) continue
        const m = new THREE.InstancedMesh(geo, mat, L.length)
        L.forEach((p, i) => {
          o.position.set(p[1], p[2], p[3])
          o.rotation.set(0, p[5], 0)
          o.scale.setScalar(p[4])
          o.updateMatrix()
          m.setMatrixAt(i, o.matrix)
        })
        m.computeBoundingSphere()
        g.add(m)
      }
      for (const a of [[0.4], [], [], [], [2.2]][n]) {
        const w = 0.075,
          q = n ? 0.95 : 1.03
        g.add(
          mesh(
            grid(18, 4, (u, v) => {
              const k = 1 - u,
                out = q + 0.1 * pow(k, 0.5) + 0.05 * k
              return V(
                cos(a) * out - sin(a) * (v - 0.5) * w * (1 + k * 2.2),
                0.05 - 2.1 * k * k - 0.1 * k,
                sin(a) * out + cos(a) * (v - 0.5) * w * (1 + k * 2.2),
              )
            }),
            F,
          ),
        )
        const uv = g.children.at(-1).geometry.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
      }
      return g
    }
    // which island, where, how big, which way round, and whether it is a bare lump of rock: no two of the big ones are alike
    isles = [
      [3, -74, 66, -4, 23, 0.35],
      [4, 46, 58, 34, 14, 5.6],
      [0, -8, 96, -90, 27, 7],
      [1, 128, 74, -90, 40, 1],
      [2, 34, 136, -170, 27, 0.35],
      [1, 16, 40, -130, 13, 4],
      [4, -36, 78, -46, 5, 2, 1],
      [1, -98, 70, -28, 3.6, 3, 1],
      [4, 84, 88, -44, 6.5, 4, 1],
      [4, -22, 44, -100, 4, 1, 1],
      [1, 34, 84, -60, 3, 5, 1],
    ].map(([n, x, y, z, s, k, bare]) => {
      const m = isle(n, bare)
      m.scale.set(s, s * (bare ? 1 : 0.82), s)
      m.position.set(x * (phone ? 0.6 : 1), y, z)
      m.userData.y = y
      m.rotation.y = k
      above.add(m)
      return m
    })
    // the rivers run in front of the islands and never through one: the water swells to 1.7 times its radius, and the islands bob
    r1 = skyRiver([V(-230, 94, -70), V(-130, 57, 26), V(-60, 39, 55), V(0, 35, 76), V(52, 43, 66), V(122, 74, -10), V(230, 120, -120)], 6.4)
    r2 = skyRiver([V(190, 150, -80), V(92, 108, -22), V(34, 73, -20), V(-14, 50, -60), V(-26, 24, -34), V(-13, 4, -16), V(3, -14, -11)], 5)
    above.add(r1, r2)
    schools = [
      [r1, 6.4, phone ? 90 : 135, 1],
      [r2, 5, phone ? 54 : 80, 0.8],
    ].flatMap(([o2, r, n, k]) => {
      const c = o2.userData.c,
        N = 240,
        at = c.getSpacedPoints(N),
        len = c.getLength(),
        L = []
      let left = 0,
        g // fish keep to their own kind, a shoal at a time
      for (let i = 0; i < n; i++) {
        if (left-- <= 0) {
          const q = pick(g && g.q)
          left = Math.round(rnd(...q.n)) - 1
          g = { q, s: rnd(0, 1), a: rnd(0, 6.28), v: rnd(...q.v) / len, d: rnd(0.05, 0.3) }
        }
        const f = g.q
        L.push({
          q: f,
          s: g.s + (rnd(-1, 1) * f.gap) / len,
          a: g.a + rnd(-1.2, 1.2),
          d: min(0.52, g.d + rnd(0, 0.3)),
          v: g.v,
          k: k * f.s * rnd(0.82, 1.18),
          w: rnd(0, 6.28),
          leap: f.leap && i % 6 === 3,
        })
      }
      return KINDS.map(f => {
        const l = L.filter(x => x.q === f)
        return l.length ? { m: shoal(f, l, 'above', above), at, N, L: l, r } : null
      }).filter(Boolean)
    })
    spray = motes(220, V(130, 70, 130), 0.7, '#ffcf9a', -1.2, true)
    above.add(spray)
  }
  // --- the fall
  const PROPS = ['barrel', 'crate', 'anchor', 'wheel', 'lantern', 'hat', 'cannon', 'bottle', 'plank', 'die'],
    junk = []
  let boat, foam
  async function buildFall() {
    const L = { cards: tex('cards', { srgb: true }), discs: model('discs') }
    for (const p of PROPS) {
      L[p] = model(p)
      L[p + 'M'] = pbr(p, { env: 'fall', two: p === 'hat' })
    }
    for (const c of ['chipr', 'chipb', 'chipw']) L[c + 'M'] = pbr(c, { env: 'fall' })
    await set(L)
    ART.dieM.metalness = 0.4
    const chip = c => thing('discs', 1.1, 'fall', c),
      lan = () => {
        const g = new THREE.Group()
        g.add(thing('lantern'), flame())
        return g
      },
      make = [
        () => thing('barrel'),
        () => card(0, 1.5),
        () => thing('crate'),
        () => chip('chipr'),
        () => thing('die', 1.5),
        () => thing('anchor'),
        () => card(1, 1.5),
        lan,
        () => thing('wheel'),
        () => chip('chipb'),
        () => thing('hat'),
        () => card(2, 1.5),
        () => thing('cannon'),
        () => thing('bottle'),
        () => chip('chipw'),
        () => thing('plank'),
        () => card(3, 1.5),
        () => thing('die', 1.1),
      ]
    for (let i = 0; i < 46; i++) {
      const o = make[i % make.length]()
      o.scale.multiplyScalar(rnd(0.85, 1.35))
      fall.add(o)
      junk.push({
        o,
        y: -6 - i * 3.75 - rnd(0, 2),
        a: i * 2.4 + rnd(0, 0.8),
        r: rnd(4.9, 8.4),
        w: rnd(0.55, 0.95),
        s: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)),
      })
    }
    boat = ship({ s: 0.42, flag: true, env: 'fall' })
    fall.add(boat)
    foam = motes(260, V(24, 40, 24), 0.4, '#dff3ee', -7, false)
    fall.add(foam)
  }
  function flame() {
    return mesh(
      (ART.flameG ||= new THREE.LatheGeometry(
        [
          [0, -0.12],
          [0.09, -0.06],
          [0.11, 0.04],
          [0.07, 0.18],
          [0, 0.34],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        12,
      )),
      (ART.flameM ||= glow(16, 6.5, 1.6)),
    )
  }
  // --- the deep
  let beast, bones, J, mast, bubbles, plankton, embers, empty
  const floorG = new THREE.Group(),
    table = new THREE.Group(),
    fishes = [
      [0, 40, 0.42, 3.2],
      [2, 14, 0.3, 2.4],
      [1, 9, 0.5, 4],
      [3, 7, 0.5, 4],
      [4, 3, 0.7, 6],
    ].map(([k, n, a, h], j) => ({
      q: KINDS[k],
      g: j % 2,
      l: [...Array(phone ? Math.ceil(n * 0.7) : n)].map(() => ({
        r: rnd(-6, 6),
        h: rnd(-h, h) + (k === 4 ? 9 : 0),
        a: rnd(-a, a) + j * 1.3,
        s: KINDS[k].s * rnd(0.42, 0.62),
        w: rnd(0, 6.28),
      })),
    }))
  async function buildDeep() {
    const B = ['skull', 'jaw', 'pelvis', 'chest', 'humerus', 'forearm', 'femur', 'shin', 'handl', 'handr', 'foot', 'garb'],
      L = {
        bones: model('bones'),
        lev: model('lev'),
        fin: tex('fin', { srgb: true, repeat: true }),
        finN: tex('fin_n', { repeat: true }),
        levskinM: pbr('levskin', { env: 'deep', repeat: true, rim: 0.8 }),
        sandC: tex('sand_c', { srgb: true, repeat: true }),
        sandN: tex('sand_n', { repeat: true }),
        rock0M: pbr('rock0', { env: 'deep' }),
        rock1M: pbr('rock1', { env: 'deep' }),
        coral1M: pbr('coral1', { env: 'deep' }),
        coral2M: pbr('coral2', { env: 'deep' }),
        rocks: model('rocks'),
        corals: model('coral'),
      }
    for (const b of B) L[b + 'M'] = pbr(b, { env: 'deep', two: b === 'garb', rim: 0.6 })
    for (const b of ['levhead', 'levjaw', 'levtopbits', 'levjawbits']) L[b + 'M'] = pbr(b, { env: 'deep', two: 1, rim: 0.7 })
    for (const p of ['table', 'chair', 'mast', 'treasure', 'kelp']) {
      const f = p === 'treasure' ? 'chestbox' : p
      L[p] = model(f)
      L[p + 'M'] = pbr(f, { env: 'deep', two: p === 'kelp' || p === 'fish', weed: p === 'kelp' ? 1 : 0 })
    }
    await set(L)
    beast = leviathan()
    bones = skeleton()
    J = bones.userData.J
    deep.add(beast, bones, floorG)
    const one = n => mesh(Object.values(ART[n])[0], ART[n + 'M'], true)
    mast = new THREE.Group()
    mast.add(one('mast'))
    const jolly = mesh(new THREE.PlaneGeometry(9, 6, 30, 14).translate(4.5, 0, 0), flagMat(2, 'deep'))
    jolly.position.set(0.2, 4.2, 0)
    mast.add(jolly)
    deep.add(mast)
    bubbles = motes(phone ? 620 : 900, V(56, 54, 56), 0.5, '#c4f0ea', 2.6, false)
    plankton = motes(260, V(80, 60, 80), 0.09, '#7fe6cf', 0.3, true)
    embers = motes(90, V(40, 34, 40), 0.24, '#ffb45c', 0.9, true)
    deep.add(bubbles, plankton, embers)
    for (const f of fishes) f.m = shoal(f.q, f.l, 'deep', deep)
    const vn = (x, y, z) => sin(x * 1.7 + 1.3 * sin(z * 1.1 + y)) * 0.5 + sin(z * 2.3 + 1.7 * sin(y * 1.9 + x)) * 0.3 + sin(y * 3.1 + x * 2.2) * 0.2,
      bh = (x, z) =>
        2.6 * vn(x * 0.03, 0, z * 0.03) + 1 * vn(x * 0.09, 2, z * 0.09) + smooth(26, 120, hypot(x, z)) * 11 * (1 + 0.5 * vn(x * 0.05, 1, z * 0.05)),
      flat = (x, z) => FLOOR + bh(x, z) * smooth(7, 24, hypot(x, z))
    const bedG = grid(110, 110, (u, v) => {
        const x = (v - 0.5) * 300,
          z = (u - 0.5) * 300
        return V(x, flat(x, z), z)
      }),
      bu = bedG.attributes.uv
    for (let i = 0; i < bu.count; i++) bu.setXY(i, bu.getX(i) * 34, bu.getY(i) * 34)
    const bed = mesh(
      bedG,
      shared(new THREE.MeshStandardMaterial({ map: ART.sandC, normalMap: ART.sandN, roughness: 0.95, normalScale: new THREE.Vector2(1.6, 1.6) }), {
        env: 'deep',
        bed: 1,
      }),
    )
    ART.sandC.anisotropy = ART.sandN.anisotropy = 12
    bed.receiveShadow = true
    floorG.add(bed)
    const o = new THREE.Object3D(),
      scatter = (geo, mat, all) => {
        for (const near of [true, false]) {
          const list = all.filter(([x, z]) => hypot(x, z) < 17 === near)
          if (!list.length) continue
          const m = new THREE.InstancedMesh(geo, mat, list.length)
          list.forEach(([x, z, s, ry, dy = 0, sy = s], i) => {
            o.position.set(x, flat(x, z) + dy, z)
            o.rotation.set(0, ry, 0)
            o.scale.set(s, sy, s)
            o.updateMatrix()
            m.setMatrixAt(i, o.matrix)
          })
          m.computeBoundingSphere()
          m.castShadow = near
          m.receiveShadow = true
          floorG.add(m)
        }
      }
    const R = [[], []],
      K = [[], []],
      W = []
    for (let i = 0; i < 44; i++) {
      const a = rnd(0, 6.28),
        r = rnd(15, 85),
        x = cos(a) * r,
        z = sin(a) * r - 8
      if (z > 6 && abs(x) < 16) continue
      const s = rnd(1.2, 6)
      R[i % 2].push([x, z, s, a * 3, 0.1 * s])
      if (r < 60)
        for (let k = 0; k < (phone ? 2 : 3); k++) {
          const b = rnd(0, 6.28),
            q = s * rnd(1, 1.5)
          const X = x + cos(b) * q,
            Z = z + sin(b) * q
          if (!(Z > 3 && abs(X) < 9)) K[k % 2].push([X, Z, rnd(0.8, 2), b])
        }
    }
    for (const [x, z, s] of [
      [-6.2, -3.5, 1.3],
      [7.4, -5, 1.6],
      [-8.6, 1.5, 0.9],
      [9.8, 0.5, 1.1],
      [5.6, -8, 1.8],
    ])
      K[floor(rnd(0, 2))].push([x, z, s, rnd(0, 6)])
    R[0].push([-9.6, -3.2, 1.9, 1], [10.4, -3.4, 2.3, 4])
    for (let i = 0; i < 150; i++) {
      const a = rnd(0, 6.28),
        r = rnd(11, 62),
        x = cos(a) * r,
        z = sin(a) * r - 6
      if (z > 4 && abs(x) < 11) continue
      const h = rnd(5, 17)
      W.push([x, z, h * 0.62, rnd(0, 6), -0.2, h])
    }
    scatter(ART.rocks.rock0, ART.rock0M, R[0])
    scatter(ART.rocks.rock1, ART.rock1M, R[1])
    scatter(ART.corals.coral1, ART.coral1M, K[0])
    scatter(ART.corals.coral2, ART.coral2M, K[1])
    scatter(Object.values(ART.kelp)[0], ART.kelpM, W)
    const wreck = ship({ s: 2.5, flag: true, turn: 1.9, sail: '#a9b3a4', wood: '#b9beae', env: 'deep', torn: 1 })
    wreck.position.set(phone ? -24 : -31, FLOOR + 3.4, phone ? -44 : -33)
    wreck.rotation.set(0.16, 0.85, 0.26)
    floorG.add(wreck)
    table.position.set(0, FLOOR, 0)
    floorG.add(table)
    table.add(one('table'))
    const seat = one('chair')
    seat.position.set(0, 0, -4.1)
    empty = one('chair')
    table.add(seat, empty)
    const lan = new THREE.Group()
    lan.add(thing('lantern', 1, 'deep'), flame())
    lan.position.set(-0.9, 3.84, -0.5)
    lan.scale.setScalar(0.95)
    table.add(lan)
    lan.children[0].castShadow = false
    lamp.position.set(-0.9, FLOOR + 5.5, -0.1)
    ART.treasureM.metalness = 0.45
    const box = one('treasure')
    box.position.set(-5.4, 0.02, 1.2)
    box.rotation.y = 0.75
    box.scale.setScalar(1.25)
    table.add(box)
    const kg = thing('barrel', 1.15, 'deep')
    kg.position.set(5.9, 0.85, -3.2)
    kg.rotation.set(PI / 2 - 0.1, 0, 0.6)
    table.add(kg)
    const an = thing('anchor', 1.3, 'deep')
    an.position.set(-7.6, 1.6, -5)
    an.rotation.set(-0.3, 0.5, 0.5)
    table.add(an)
    ;[
      ['chipr', 1.2, -0.9, 6],
      ['chipb', 2, -0.5, 4],
      ['chipw', 1.5, -0.2, 3],
      ['chipr', -1.6, 1, 5],
      ['chipb', -2.1, 0.5, 2],
    ].forEach(([c, x, z, n]) => {
      for (let i = 0; i < n; i++) {
        const k = thing('discs', 0.32, 'deep', c)
        k.position.set(x + rnd(-0.03, 0.03), 3.22 + i * 0.078, z + rnd(-0.02, 0.02))
        k.rotation.y = rnd(0, 6)
        table.add(k)
      }
    })
    ;[
      [-0.55, 1.75, 0.25],
      [0.45, 1.8, -0.2],
    ].forEach(([x, z, r]) => {
      const c = card(0, 0.6, 'deep')
      c.position.set(x, 3.21, z)
      c.rotation.set(PI / 2, 0, r)
      table.add(c)
    })
    ;[0, 1, 2].forEach(i => {
      const c = card(i + 1, 0.6, 'deep')
      c.position.set(-0.3 + i * 0.85, 3.2, 0.45)
      c.rotation.set(-PI / 2, 0, (i - 1) * 0.14)
      table.add(c)
    })
    const d20 = thing('die', 0.42, 'deep')
    d20.position.set(1.5, 3.5, 1)
    d20.rotation.set(0.4, 0.6, 0.2)
    table.add(d20)
  }

  // --- finishing: bloom round the bright things, a gentle shoulder, grain
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)),
    qs = new THREE.Scene(),
    qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  quad.frustumCulled = false
  qs.add(quad)
  const rt = (s, d) =>
      new THREE.WebGLRenderTarget(4, 4, {
        depthBuffer: d,
        samples: s,
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      }),
    A = rt(phone ? 2 : 4, true),
    B1 = rt(0, false),
    B2 = rt(0, false),
    VS = `varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    pass = (u, f) =>
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: u,
        vertexShader: VS,
        fragmentShader: 'varying vec2 vU; uniform sampler2D t; uniform vec2 px; ' + f,
      })
  const VS1 = { value: A.viewport.clone().set(1, 1, 1, 1) },
    bright = pass(
      { t: { value: A.texture }, vs: VS1, px: { value: new THREE.Vector2() } },
      `uniform vec4 vs; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.); vec3 k=min(texture2D(t,min(vU*vs.xy+o*px,vs.zw)).rgb,vec3(12.)); c+=k*smoothstep(.75,1.6,max(k.r,max(k.g,k.b))); } gl_FragColor=vec4(c*.25,1.); }`,
    ),
    blur = pass(
      { t: { value: null }, px: { value: new THREE.Vector2() } },
      `void main(){ vec3 c=texture2D(t,vU).rgb*.2; float w[4]; w[0]=.17; w[1]=.12; w[2]=.07; w[3]=.04; for(int i=0;i<4;i++){ vec2 o=px*(float(i)*2.+1.5); c+=(texture2D(t,vU+o).rgb+texture2D(t,vU-o).rgb)*w[i]; } gl_FragColor=vec4(c,1.); }`,
    )
  const finish = pass(
    {
      t: { value: A.texture },
      b: { value: B1.texture },
      px: { value: new THREE.Vector2() },
      uT: U.uT,
      res: { value: new THREE.Vector2() },
      flash: { value: 0 },
      uDeep: U.uDeep,
      vs: VS1,
      uFoam: U.uFoam,
      uN: U.uN,
      hit: { value: A.viewport.clone().set(9, 0, 1, 0) },
    },
    `uniform sampler2D b,uFoam,uN; uniform vec4 vs,hit; uniform float flash,uT,uDeep; uniform vec2 res; float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
    void main(){ vec2 u=vU, q=(vU-.5)*vec2(hit.z,1.); float ag=hit.x, k=hit.y, r0=length(q);
      if(k>0.){ float w=exp(-ag*1.25)*k; vec2 n=textureLod(uN,q*.30+vec2(ag*.08,-ag*.22),4.5).rg+textureLod(uN,q*.62-vec2(ag*.05,ag*.33),4.).rg-1.; u+=n*.16*w; u=.5+(u-.5)*(1.-.12*w*sin(ag*9.-r0*9.)); }
      u=clamp(u,.002,.998); vec3 c=texture2D(t,min(u*vs.xy,vs.zw)).rgb+texture2D(b,u).rgb*.55; c*=1.08; vec3 s=.5+.5*(1.-exp(-(c-.5)/.5)); c=mix(c,s,step(.5,c)); c=pow(max(c,0.),vec3(1./2.2)); c=mix(vec3(dot(c,vec3(.3,.55,.15))),c,1.08); c=mix(c,c*c*(3.-2.*c),.22); vec2 v=vU-.5; c*=1.-dot(v,v)*.62; c+=(h(vU*res+fract(uT)*91.)-.5)*.022; if(k>0.){ vec3 lit=mix(vec3(.05,.34,.42),vec3(.42,.86,.86),smoothstep(-.7,.6,vU.y-.35*r0)); c=mix(c,max(c,lit)*.35+lit*.65,.92*exp(-ag*1.35)*k);
        if(ag<1.5){ float z=.62/(1.+ag*3.2); vec2 up=vec2(ag*.03,ag*.16); vec3 fa=textureLod(uFoam,q*z+up+.2,1.6).rgb, fb=textureLod(uFoam,q.yx*z*2.1-up*1.7+.6,1.2).rgb; float n=fa.g*.62+fb.g*.42+fb.r*.26-r0*.12, th=mix(-.4,1.25,1.-exp(-ag*2.9)), m=smoothstep(th,th+.62,n)*smoothstep(1.5,.7,ag)*k; vec3 fo=mix(vec3(.50,.84,.85),vec3(.97,1.,1.),clamp(fa.g*.7+fb.r*.45+.1,0.,1.)); c=mix(c,fo,m*.94); } }
      c=mix(c,vec3(.80,.96,.94),flash); gl_FragColor=vec4(c,1.); }`,
  )

  // --- the camera's way down. T is the scene clock the page gives us: 0 is the first screen, 10 the last.
  const KEY = [
    [0, [0, 11, 176], [2, 29, 60], [0, 1, 0]],
    [1, [-16, 27, 128], [6, 28, 0], [0, 1, 0]],
    [2, [2, 58, 62], [0, -8, 0], [0, 1, 0]],
    [2.55, [1, 42, 14], [0, -40, -1], [0, 0.4, -1]],
    [3, [1.2, 2, 1], [0, -90, 0], [0.3, 0, -1]],
    [4, [-1.2, -62, 0.8], [0.4, -150, 0], [-0.7, 0, -0.7]],
    [5, [0.8, -126, -1], [0, -220, 0], [-0.6, 0, 0.8]],
    [5.7, [0, -186, 0], [0, -260, -8], [0.1, 0, -1]],
    [6.25, [0, -222, 6], [0, -236, -40], [0, 1, -0.1]],
    [7, [0, -250, 12], [-6, -252, -40], [0, 1, 0]],
    [8, [0, -296, 16], [0, -299, -30], [0, 1, 0]],
    [9, [0, -338, 18], [0, -343, -20], [0, 1, 0]],
    [9.6, [2, -368, 19], [0, -376, 0], [0, 1, 0]],
    [10, [0, FLOOR + 7.4, 13], [0, FLOOR + 4.3, 0], [0, 1, 0]],
  ]
  const m4 = new THREE.Matrix4(),
    Q = KEY.map(([t, p, l, u]) => ({ t, p: V(...p), q: new THREE.Quaternion().setFromRotationMatrix(m4.clone().lookAt(V(...p), V(...l), V(...u))) }))
  const track = new THREE.CatmullRomCurve3(
      Q.map(k => k.p),
      false,
      'centripetal',
    ),
    tmp = V(),
    qt = new THREE.Quaternion(),
    E = new THREE.Euler(),
    fo = new THREE.Object3D(),
    c0 = new THREE.Color(),
    c1 = new THREE.Color()
  let wide = 1,
    budget = 0,
    softer = false,
    q = 1,
    bw = 4,
    bh2 = 4
  let ptH = 600
  function quality(v) {
    q = clamp(v, 0.5, 1)
    softer = phone || q < 0.7
    const a = max(2, floor(bw * q)),
      b = max(2, floor(bh2 * q))
    A.viewport.set(0, 0, a, b)
    A.scissor.set(0, 0, a, b)
    VS1.value.set(a / bw, b / bh2, (a - 0.5) / bw, (b - 0.5) / bh2)
    ptH = b
  }
  function size(w, h, px) {
    wide = clamp((w / h - 0.5) / 1.1)
    const dpr = min(window.devicePixelRatio || 1, 2),
      k0 = min(dpr, 1.75)
    renderer.setSize(floor(w * k0), floor(h * k0), false)
    if (px) budget = px
    const k = min(k0, sqrt(budget / (w * h))),
      a = max(2, floor(w * k)),
      b = max(2, floor(h * k))
    A.setSize(a, b)
    bw = a
    bh2 = b
    const p = max(2, floor(a / 4)),
      q = max(2, floor(b / 4))
    B1.setSize(p, q)
    B2.setSize(p, q)
    bright.uniforms.px.value.set(1 / a, 1 / b)
    finish.uniforms.res.value.set(w, h)
    blur.userData.s = [1 / p, 1 / q]
    quality(q)
    fov = lerp(64, 50, wide)
    finish.uniforms.hit.value.z = w / h
    cam.aspect = w / h
    cam.fov = fov
    cam.updateProjectionMatrix()
  }
  let fov = 50,
    hitAt = -99,
    hitWay = 1,
    prevT = 0
  const alpha = (m, v) => {
    m.material.uniforms.uA.value = v
    m.material.uniforms.uH.value = ptH
  }
  const ride = (o, x, z, yaw, t, k = 1) => {
    const e = 5,
      h = wave(x, z, t)
    o.position.set(x, h * k + 0.2, z)
    o.rotation.set(
      ((wave(x, z - e, t) - wave(x, z + e, t)) / (2 * e)) * 0.9 * cos(yaw),
      yaw,
      ((wave(x + e, z, t) - wave(x - e, z, t)) / (2 * e)) * 0.9,
      'YXZ',
    )
  }
  const swim = T => smooth(5.3, 9.9, T) * 0.5 + clamp((T - 5.3) / 4.6) * 0.5,
    STOPS = [
      [5.4, 5.75],
      [6.1, 6.12],
      [6.6, 6.33],
      [7.1, 6.5],
      [7.7, 6.9],
      [8.1, 8],
      [10, 10],
    ]
  const road = T => {
    let i = STOPS.findIndex(s => s[0] > T)
    i = clamp(i < 0 ? STOPS.length - 1 : i, 1, STOPS.length - 1)
    const [a, b] = [STOPS[i - 1], STOPS[i]]
    return swim(lerp(a[1], b[1], clamp((T - a[0]) / (b[0] - a[0]))))
  }
  function render(T, t, { still = false, age = null } = {}) {
    const now = performance.now() / 1000
    if (!still && prevT < HIT !== T < HIT) {
      hitAt = now
      hitWay = T >= HIT ? 1 : -1
    }
    if (still) hitAt = -99
    prevT = T
    const ag = age ?? now - hitAt,
      hk = ag < 3.4 ? (hitWay > 0 ? 1 : 0.55) : 0
    U.uT.value = t
    const i = clamp(Q.findIndex(k => k.t > T) - 1 < 0 ? (T >= 10 ? Q.length - 2 : 0) : Q.findIndex(k => k.t > T) - 1, 0, Q.length - 2),
      a = Q[i],
      b = Q[i + 1],
      k = clamp((T - a.t) / (b.t - a.t)),
      s = lerp(k, k * k * (3 - 2 * k), 0.6)
    track.getPoint((i + s) / (Q.length - 1), cam.position)
    cam.quaternion.slerpQuaternions(a.q, b.q, s)
    const tube = smooth(2.7, 3.3, T) * (1 - smooth(5.4, 5.9, T))
    cam.position.x += sin(t * 0.5) * 0.5 * (1 - tube * 0.3)
    cam.position.y += sin(t * 0.37) * 0.35
    qt.setFromEuler(E.set(sin(t * 0.31) * 0.008, sin(t * 0.23) * 0.01, tube * sin(t * 0.2) * 0.22))
    cam.quaternion.multiply(qt)
    cam.quaternion.multiply(
      qt.setFromEuler(E.set((1 - wide) * -0.34 * smooth(9.88, 10, T) - lerp(0.25, 0.12, wide) * (1 - smooth(0.1, 1.3, T)), 0, 0)),
    )
    if (hk) {
      const e = exp(-ag * 4.5) * hk
      cam.position.y += hitWay * -11 * (1 - exp(-ag * 4)) * exp(-ag * 1.1) * smooth(3.4, 2.2, ag)
      cam.quaternion.multiply(
        qt.setFromEuler(
          E.set(sin(ag * 41) * 0.035 * e, sin(ag * 33 + 1) * 0.028 * e, sin(ag * 27) * 0.05 * e + 0.16 * sin(ag * 2.4) * exp(-ag * 1.2) * hk),
        ),
      )
    }
    const race = smooth(4.4, HIT, T) * (T < HIT ? 1 : 0),
      fv = fov + race * 17 + (hk ? (hitWay > 0 ? 22 : 8) * exp(-ag * 2.6) - 7 * sin(min(ag * 1.4, PI)) * hk : 0)
    if (abs(cam.fov - fv) > 0.01) {
      cam.fov = fv
      cam.updateProjectionMatrix()
    }
    if (race) {
      cam.position.x += sin(t * 31) * 0.05 * race
      cam.position.z += sin(t * 27 + 2) * 0.05 * race
    }
    const y = cam.position.y,
      dk = smooth(HIT - 0.02, HIT + 0.02, T)
    U.uDeep.value = dk
    U.uDepth.value = smooth(-200, -372, y)
    U.uFog.value = lerp(lerp(0.0019, 0.0045, smooth(2.6, 4, T)), lerp(0.0092, 0.0062, smooth(8.4, 9.7, T)), dk)
    finish.uniforms.flash.value = hk ? 0.85 * exp(-ag * 9) * hk : 0
    finish.uniforms.hit.value.x = ag
    finish.uniforms.hit.value.y = hk * smooth(3.4, 2.4, ag)
    gush.visible = hk > 0 && hitWay > 0
    if (gush.visible) {
      alpha(gush, 0.95)
      gush.material.uniforms.uAge.value = ag
      tmp.set(0, 1, 0).applyQuaternion(qt.copy(cam.quaternion).invert())
      gush.material.uniforms.uUp.value.set(tmp.x, tmp.y)
    }
    // the light turns from low gold to a green shaft from above
    const end = smooth(8.6, 9.9, T),
      lk = smooth(2.5, 4, T),
      wt = dk
    sun.color.copy(c0.set('#ffa75c')).lerp(c1.set('#fff0d8'), lk).lerp(c1.set('#9fe8dc'), wt)
    sun.intensity = lerp(lerp(4.4, 4.2, lk), 5.6, wt) * (1 - 0.62 * U.uDepth.value) * (1 - 0.5 * end)
    lamp.intensity = end * (62 + 6 * sin(t * 9) * sin(t * 5.3))
    fillL.intensity = lerp(lerp(1.1, 3.2, lk), 1.7, wt) * (1 - 0.55 * U.uDepth.value)
    fillL.color.copy(c0.set('#7f8fd0')).lerp(c1.set('#d8ece6'), lk).lerp(c1.set('#58c4bc'), wt)
    fillL.groundColor.copy(c0.set('#6a3c2a')).lerp(c1.set('#3aa9a4'), lk).lerp(c1.set('#0b2c36'), wt)
    tmp
      .copy(SUN)
      .setY(0.34)
      .normalize()
      .lerp(V(0.25, 1, 0.35).normalize(), lk)
      .normalize()
    const near = T > 8.4
    if (near) sun.target.position.set(0, FLOOR + 3, -1)
    else if (ready.above) sun.target.position.copy(flagship.position).setY(14)
    const D = near ? 16 : 34
    sun.position.copy(sun.target.position).addScaledVector(tmp, 90)
    const sc = sun.shadow.camera
    if (sc.right !== D) {
      sc.left = sc.bottom = -D
      sc.right = sc.top = D
      sc.near = 10
      sc.far = 190
      sc.updateProjectionMatrix()
    }
    renderer.shadowMap.needsUpdate = (T < 2.6 || near) && !(frame++ % (softer ? 3 : 2))
    above.visible = ready.above && T < 3.3
    water.visible = T < HIT
    foot.visible = T > 2.6 && T < HIT
    fall.visible = ready.fall && T > 1.4 && T < 6.6
    deep.visible = ready.deep && T >= HIT
    if (ready.above && above.visible) {
      ride(flagship, lerp(8, 22, wide), lerp(86, 112, wide), lerp(-1, -1.02, wide) + sin(t * 0.1) * 0.08, t)
      ride(far1, -74, -30, 1.1, t)
      ride(far2, 104, 6, -1.3, t)
      const q = -t * 0.16 + 1.2
      caught.position.set(cos(q) * 41, -2.4 + sin(t) * 0.3, sin(q) * 41)
      caught.rotation.set(0.05 * sin(t), PI - q, 0.3, 'YXZ')
      const f = ((0.2 + t * 0.009) % 0.8) + 0.1
      r1.userData.c.getPointAt(f, flyer.position)
      r1.userData.c.getTangentAt(f, tmp)
      flyer.position.y += 6.2 + sin(t * 1.3) * 0.4
      flyer.rotation.set(-Math.asin(tmp.y) * 0.8, Math.atan2(tmp.x, tmp.z), sin(t * 0.9) * 0.08, 'YXZ')
      for (const { m, at, N, L, r } of schools) {
        L.forEach((f, i) => {
          const s = (((f.s + t * f.v) % 1) + 1) % 1,
            x = s * N,
            j = min(N - 1, floor(x)),
            p = at[j],
            p2 = at[j + 1],
            u = x - j,
            jump = f.leap ? pow(max(0, sin(t * 0.55 + f.w)), 5) : 0,
            d = r * (f.d + jump * 1.35),
            a = lerp(f.a + 0.5 * sin(t * 0.4 + f.w), PI / 2, jump),
            dx = p2.x - p.x,
            dy = p2.y - p.y,
            dz = p2.z - p.z,
            h = hypot(dx, dz) || 1,
            side = cos(a) * d
          fo.position.set(lerp(p.x, p2.x, u) - (dz / h) * side, lerp(p.y, p2.y, u) + sin(a) * d, lerp(p.z, p2.z, u) + (dx / h) * side)
          fo.rotation.set(-Math.atan2(dy, h) - jump * 0.5 * Math.sign(cos(t * 0.55 + f.w)), Math.atan2(dx, dz), 0.12 * sin(t * 0.7 + f.w), 'YXZ')
          if (f.leap) {
            m.geometry.attributes.aF.setZ(i, 1 - smooth(0.8, 1.05, d / r))
            m.geometry.attributes.aF.needsUpdate = true
          }
          fo.scale.setScalar(f.k * smooth(0, 0.04, s) * smooth(1, 0.96, s))
          fo.updateMatrix()
          m.setMatrixAt(i, fo.matrix)
        })
        m.instanceMatrix.needsUpdate = true
      }
      fo.rotation.order = 'XYZ'
      isles.forEach((o, n) => {
        o.position.y = o.userData.y + sin(t * 0.25 + n * 2) * 1.6
        if (o.userData.blades) o.userData.blades.rotation.z = -t * 0.7
      })
      alpha(spray, 0.45 * (1 - smooth(2, 3, T)))
    }
    if (fall.visible) {
      junk.forEach(o => {
        const q = o.a + t * o.w * 0.75 + T * 0.5
        o.o.position.set(cos(q) * o.r, o.y + sin(t * 0.6 + o.a) * 0.7, sin(q) * o.r)
        o.o.rotation.set(o.s.x * t * 0.8 + o.a, o.s.y * t * 0.8, o.s.z * t * 0.8)
      })
      const q = t * 0.5 + T
      boat.position.set(cos(q) * 6.6, -98, sin(q) * 6.6)
      boat.rotation.set(0.7, -q, 0.8 + sin(t) * 0.2)
      alpha(foam, 0.8 * tube)
    }
    if (deep.visible) {
      floorG.visible = T > 6.05
      beast.visible = T > 5.4 && T < 9.95
      if (beast.visible) beast.userData.update(clamp(road(T) + sin(t * 0.12) * 0.01), t)
      const land = smooth(9.05, 9.93, T),
        bx = lerp(2.2, 6.6, wide),
        by = y + lerp(12, -9, clamp((T - 6.8) / 1.9))
      tmp.set(lerp(bx + sin(t * 0.3 + T) * 0.8, 0, land), lerp(by, FLOOR + 2.15, land), lerp(-1, -3.95, land))
      bones.position.copy(tmp)
      bones.visible = T > 6.9
      bones.scale.setScalar(lerp(1.25, 1, land))
      bones.rotation.set(0, lerp(-0.35 + sin(T * 2.2) * 0.55, 0, land), lerp(sin(T * 1.7 + 0.5) * 0.4, 0, land))
      let n1 = 0
      for (const n in SINK) {
        const j = J[n],
          A1 = SINK[n],
          B2x = SIT[n],
          w = (1 - land) * 0.16
        n1 += 1.7
        j.rotation.set(
          lerp(A1[0], B2x[0], land) + sin(t * 0.7 + n1) * w,
          lerp(A1[1], B2x[1], land),
          lerp(A1[2], B2x[2], land) + cos(t * 0.55 + n1 * 1.3) * w,
        )
      }
      J.head.rotation.y += land * sin(t * 0.4) * 0.16
      J.jaw.rotation.x += land * max(0, sin(t * 2.2)) * 0.12 * (sin(t * 0.35) > 0.3 ? 1 : 0)
      J.hat.position.set((1 - land) * 0.75, 1.0 + (1 - land) * (0.75 + 0.15 * sin(t * 0.8)), -0.06 - (1 - land) * 0.3)
      J.hat.rotation.set(-0.14, 0.35, 0.1 - (1 - land) * 0.7)
      const pl = smooth(9, 9.85, T),
        fk = clamp((T - 6.5) / 2.5)
      mast.visible = T > 6.4
      mast.position.set(lerp(lerp(-4.6, -10.5, wide), lerp(-4.4, -9.5, wide), pl), lerp(y + lerp(15, -11, fk), FLOOR + 6.2, pl), lerp(-6, -10, pl))
      mast.rotation.set(
        lerp(0.3 + sin(T * 1.3) * 0.3, 0.04, pl),
        lerp(0.25 + sin(T * 0.9) * 0.35, 0.15, pl),
        lerp(0.5 + sin(T * 1.6 + t * 0.2) * 0.22, 0.14, pl),
      )
      mast.scale.setScalar(lerp(0.78, 1, wide))
      for (const { m, l, g } of fishes) {
        const d = g ? 1 : -1
        l.forEach((f, n) => {
          const q = d * t * 0.09 + f.a + g * 2.4,
            R2 = 25 + f.r + g * 7
          fo.position.set(cos(q) * R2, (g ? -318 : -276) + f.h + sin(t * 0.5 + f.w) * 0.5, sin(q) * R2 - 4)
          fo.rotation.set(0, -q + (d > 0 ? 0 : PI) + 0.1 * sin(t * 0.6 + f.w), 0.08 * sin(t * 0.8 + f.w))
          fo.scale.setScalar(f.s)
          fo.updateMatrix()
          m.setMatrixAt(n, fo.matrix)
        })
        m.instanceMatrix.needsUpdate = true
      }
      empty.position.set(lerp(1.6, 2.9, wide), 0, lerp(4.5, 3.9, wide))
      empty.rotation.y = PI + 0.62
      alpha(bubbles, lerp(1, 0.5, U.uDepth.value))
      alpha(plankton, 0.5 * smooth(6, 7, T))
      alpha(embers, 0.6 * smooth(9, 10, T))
    }
    renderer.setRenderTarget(A)
    renderer.render(scene, cam)
    const pas = (m, to) => {
        quad.material = m
        renderer.setRenderTarget(to)
        renderer.render(qs, qc)
      },
      [sx, sy] = blur.userData.s
    pas(bright, B1)
    for (const r of softer ? [1] : [1, 2.6]) {
      blur.uniforms.t.value = B1.texture
      blur.uniforms.px.value.set(sx * r, 0)
      pas(blur, B2)
      blur.uniforms.t.value = B2.texture
      blur.uniforms.px.value.set(0, sy * r)
      pas(blur, B1)
    }
    pas(finish, null)
  }
  let frame = 0
  // Everything a stage draws is compiled, uploaded and drawn once, a little each frame, before the stage counts as ready. Otherwise the scroll stutters as each new thing comes into view.
  const tiny = rt(phone ? 2 : 4, true),
    peek = new THREE.PerspectiveCamera(60, 1, 0.1, 5000)
  tiny.setSize(8, 8)
  peek.layers.set(31)
  for (const l of [sun, lamp, fillL]) l.layers.enable(31)
  const rest = () =>
    new Promise(f => {
      const go = () => {
          clearTimeout(k)
          f()
        },
        k = setTimeout(go, 80)
      requestAnimationFrame(go)
    })
  async function preload(...groups) {
    if (gone) return
    const list = [],
      pics = new Set()
    for (const g of groups)
      g.traverse(o => {
        if (o.isMesh || o.isPoints) {
          list.push(o)
          for (const m of [o.material].flat()) {
            for (const v of Object.values(m)) if (v?.isTexture) pics.add(v)
            if (m.uniforms)
              for (const u of Object.values(m.uniforms)) if (u.value?.isTexture && u.value.image && !u.value.isRenderTargetTexture) pics.add(u.value)
          }
        }
      })
    renderer.setRenderTarget(tiny)
    for (const g of groups) {
      const w = renderer.compileAsync(g, peek, scene)
      renderer.setRenderTarget(null)
      await w
      renderer.setRenderTarget(tiny)
    }
    renderer.setRenderTarget(null)
    for (const p of pics) {
      if (gone) return
      renderer.initTexture(p)
      await rest()
    }
    for (let i = 0; i < list.length && !gone; ) {
      const t0 = performance.now()
      do {
        const o = list[i++],
          up = []
        for (let p = o; p; p = p.parent) {
          up.push([p, p.visible])
          p.visible = true
        }
        const fc = o.frustumCulled
        o.frustumCulled = false
        o.layers.enable(31)
        renderer.shadowMap.needsUpdate = true
        renderer.setRenderTarget(tiny)
        renderer.render(scene, peek)
        o.layers.disable(31)
        o.frustumCulled = fc
        for (const [p, v] of up) p.visible = v
      } while (i < list.length && performance.now() - t0 < 5)
      renderer.setRenderTarget(null)
      await rest()
    }
  }
  const stage = async (n, f) => {
    if (gone) return
    stageNow = n
    await f()
      .then(() => preload({ above, fall, deep }[n], ...(n === 'above' ? [water, foot, gush] : [])))
      .then(() => {
        if (gone) return
        ready[n] = true
        for (const f in files) delete files[f]
        onReady(n)
      })
  }
  const all = (async () => {
    await stage('above', buildAbove)
    await stage('fall', buildFall)
    await stage('deep', buildDeep)
  })()
  const stop = () => {
    gone = true
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return {
    size,
    render,
    all,
    ready,
    quality,
    stop,
    get busy() {
      return performance.now() / 1000 - hitAt < 3.4
    },
  }
}
