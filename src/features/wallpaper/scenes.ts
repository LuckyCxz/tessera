/** Original procedural wallpapers. Each fragment shader gets time, size and four theme colours. */
const HEAD = `precision highp float;
uniform vec2 R; uniform float T; uniform vec3 A,B,C,D;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float fb(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(p);p=p*2.03+17.;a*=.5;}return v;}
`
const TAIL = `void main(){vec2 u=gl_FragCoord.xy/R;vec2 p=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=scene(u,p);c+=(h2(gl_FragCoord.xy)-.5)/160.;gl_FragColor=vec4(c,1.);}`
const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'
const BLEND = 'precision highp float;uniform sampler2D P,Q;uniform vec2 R;uniform float F;void main(){vec2 u=gl_FragCoord.xy/R;gl_FragColor=mix(texture2D(P,u),texture2D(Q,u),F);}'

interface Scene { name: string; /** render resolution relative to the screen */ res: number; /** scene seconds between fully drawn frames when blending; left out for scenes that move too fast */ step?: number; glsl: string; defaults: [string, string, string, string] }

export const scenes: Record<string, Scene> = {
  drift: { name: 'Quiet hills', res: 0.75, step: 0.12, defaults: ['#0b0e1a', '#1c2547', '#9db2ff', '#f2b8a0'], glsl: `
vec3 scene(vec2 u,vec2 p){
  vec3 c=mix(B*1.25,A,smoothstep(.15,.95,u.y));
  c+=D*.34*exp(-pow((u.y-.26)*6.,2.))*smoothstep(1.1,.1,abs(p.x-.35));
  vec2 g=p*46.;vec2 i=floor(g);float s=h2(i);
  if(s>.965){vec2 o=vec2(h1(s*91.),h1(s*57.))*.6+.2;float d=length(fract(g)-o);c+=vec3(.8,.86,1.)*smoothstep(.09,.0,d)*(.45+.4*sin(T*1.3+s*900.))*smoothstep(.3,.6,u.y);}
  float m=length(p-vec2(.42,.24));c=mix(c,mix(D,vec3(1),.55),smoothstep(.0485,.047,m));c+=D*.16*exp(-m*5.);
  for(int k=0;k<4;k++){float f=float(k);float y=.34-f*.085+(fb(vec2(p.x*(1.1+f*.55)+T*.008*(f+1.)+f*9.,f))-.5)*(.34-f*.04);
    vec3 l=mix(mix(B,C,.24),A*.55,f/3.);c=mix(c,l,smoothstep(.003,-.003,u.y-y));}
  return c;}` },
  fjord: { name: 'Fjord', res: 0.75, step: 0.12, defaults: ['#dfe8ee', '#8fb0c0', '#3c5566', '#1d2a36'], glsl: `
float ridge(float x,float s){float v=0.,a=.5;x+=s*31.7;for(int i=0;i<5;i++){v+=a*abs(ns(vec2(x,s))*2.-1.);x=x*2.07+3.1;a*=.48;}return v;}
vec3 land(vec2 q){vec3 c=mix(A,B,smoothstep(.3,1.,q.y)*.75);
  for(int k=0;k<4;k++){float f=float(k);float side=smoothstep(.0,.9,abs(q.x-.08*(f-1.5)));
    float y=.36+(.34-f*.05)*(.25+side)*(1.05-ridge(q.x*(1.+f*.35),f+2.))-f*.02;
    vec3 l=mix(mix(A,B,.7),mix(C,D,f/3.),.3+f*.23);
    l=mix(l,A,.45*smoothstep(y-.02,.34,q.y)*(1.-f*.2)*(.7+.5*fb(vec2(q.x*2.-T*.03,q.y*5.+f))));
    c=mix(c,l,smoothstep(.0025,-.0025,q.y-y));}
  return c;}
vec3 scene(vec2 u,vec2 p){float w=.36;vec2 q=vec2(p.x,u.y);if(u.y>w)return land(q);
  float d=(w-u.y)/w;q.y=w+(w-u.y)*.92+(ns(vec2(p.x*9.,d*60.-T*.5))-.5)*.05*d;q.x+=(ns(vec2(p.x*14.,d*90.+T*.6))-.5)*.03*d;
  vec3 c=land(q);return mix(c,mix(C,D,.5),.28+.4*d);}` },
  neon: { name: 'Neon rain', res: 0.85, defaults: ['#12061f', '#ff3d8b', '#2de2e6', '#f9c80e'], glsl: `
vec3 city(vec2 q){vec3 c=mix(A*1.6,A*.5,q.y);c+=B*.5*exp(-pow(max(q.y-.3,0.)*4.2,1.3))*(.7+.3*ns(vec2(q.x*2.,T*.1)));
  for(int k=0;k<3;k++){float f=float(k);float s=7.+f*-1.6;float id=floor(q.x*s+f*5.3);float x=fract(q.x*s+f*5.3);
    float hgt=.34+.5*h2(vec2(id,f))*(1.-f*.17);float in_=step(.04,x)*step(x,.96)*step(q.y,hgt);
    vec3 b=mix(A*1.9+B*.07,A*.45,f/2.);vec2 wn=vec2(floor(x*9.),floor(q.y*(64.-f*12.)));
    float on=step(.72,h2(wn+id*13.+f*77.))*step(.08,fract(x*9.))*step(.35,fract(q.y*(64.-f*12.)))*step(q.y,hgt-.02);
    vec3 wc=h2(wn.yy+id)>.72?C:(h2(wn.xx+id*3.)>.6?B:D*.8);b+=wc*on*(.28+f*.2)*(.75+.25*sin(T*.7+h2(wn+id)*40.));
    float sg=step(.8,h1(id+f*19.));b+=mix(B,C,step(.5,h1(id*3.)))*sg*smoothstep(.045,.0,abs(x-.5))*step(hgt-.24,q.y)*step(q.y,hgt-.05)*(.8+.2*sin(T*6.+id));
    c=mix(c,b,in_);}
  return c;}
vec3 scene(vec2 u,vec2 p){vec3 c;float g=.22;if(u.y>g)c=city(vec2(p.x,(u.y-g)/(1.-g)));
  else{float d=(g-u.y)/g;float w=(ns(vec2(p.x*30.,u.y*120.+T*2.))-.5)*.05;c=city(vec2(p.x+w,d*.9+w))*(.62-.35*d)+A*.25;}
  vec2 r=vec2(p.x*70.+p.y*6.,p.y*2.6+T*2.4);float id=floor(r.x);r.y+=h1(id)*9.;float s=step(.86,h2(vec2(id,floor(r.y))));
  c+=mix(C,vec3(1),.5)*s*smoothstep(.5,.0,abs(fract(r.x)-.5)*2.5)*smoothstep(0.,.25,fract(r.y))*smoothstep(.55,.25,fract(r.y))*.17;return c;}` },
  paper: { name: 'Daylight', res: 0.5, step: 0.12, defaults: ['#e9ebe8', '#d5dad8', '#f7f5ef', '#c2ccd0'], glsl: `
vec3 scene(vec2 u,vec2 p){vec3 c=mix(A,B,smoothstep(-.1,1.1,1.-u.y+.25*u.x));
  float a=-.42;vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*(p+vec2(.1+.015*sin(T*.1),0.));q.x+=q.y*.25;
  float soft=.05;vec2 cell=abs(fract(q*vec2(1.9,1.25)+.5)-.5);float pane=smoothstep(.43+soft,.43-soft,cell.x)*smoothstep(.45+soft,.45-soft,cell.y);
  pane*=smoothstep(1.,.1,length(q*vec2(.9,.75)));
  vec2 l=p*3.2+vec2(.12*sin(T*.35),.08*sin(T*.27));float leaf=smoothstep(.5,.66,fb(l+fb(l*1.7+4.)*.9));
  c=mix(c,C,pane*.9*(1.-leaf*.7));c=mix(c,D,(1.-pane)*.22*(.5+.5*u.y));return c;}` },
  contour: { name: 'Contours', res: 1, step: 0.06, defaults: ['#141414', '#3a3a3a', '#6b6b6b', '#ffffff'], glsl: `
float hg(vec2 q){return fb(q*1.15+vec2(T*.012,T*.007))+.35*fb(q*.5-T*.01);}
vec3 scene(vec2 u,vec2 p){float v=hg(p)*17.;float e=1.6/R.y;float g=length(vec2(hg(p+vec2(e,0.))*17.-v,hg(p+vec2(0.,e))*17.-v))/1.6+.0008;
  float d=min(fract(v),1.-fract(v))/g;float major=step(mod(floor(v+.5),5.),.5);
  vec3 c=A+(B-A)*.16*fract(v*.2);c=mix(c,mix(B,C,major),smoothstep(1.3+major*.5,.3,d)*(.75+.25*major));return c;}` },
  aurora: { name: 'Northern lights', res: 0.6, step: 0.12, defaults: ['#041014', '#6ff0c0', '#3aa7c9', '#b69bff'], glsl: `
vec3 scene(vec2 u,vec2 p){vec3 c=mix(mix(A,C,.3),A,smoothstep(.1,.8,u.y));
  float s=h2(floor(p*150.));c+=step(.9965,s)*(.3+.5*h1(s*77.))*smoothstep(.3,.7,u.y);
  for(int k=0;k<3;k++){float f=float(k);float x=p.x*(1.+f*.3)+f*2.7;float w=(fb(vec2(x*.9+T*.05,T*.035+f*5.))-.5)*.75;
    float y=u.y-(.44+f*.11+w);float rays=.5+.5*ns(vec2((x+w*1.3)*34.,T*.35+f))*(.6+.6*ns(vec2(x*8.-T*.1,f)));
    float cur=smoothstep(-.02,.035,y)*exp(-max(y,0.)*(5.2+f));vec3 col=mix(B,k==1?C:D,smoothstep(.02,.34,y));c+=col*cur*rays*(.72-f*.15);}
  float m=.2+.13*fb(vec2(p.x*2.4,3.));vec3 sn=mix(A*1.4,mix(B,vec3(1),.2)*.3,smoothstep(m-.2,m,u.y));c=mix(c,sn,smoothstep(.003,-.003,u.y-m));
  float t2=.1+.05*fb(vec2(p.x*3.,8.));float tx=p.x*26.;float tr=t2+(.055+.05*h1(floor(tx)))*(1.-abs(fract(tx)-.5)*2.);c=mix(c,A*.5,smoothstep(.003,-.003,u.y-tr));return c;}` },
  sunset: { name: 'Low sun', res: 0.85, defaults: ['#2a1633', '#ff5d73', '#ffb13b', '#5b2a86'], glsl: `
vec3 scene(vec2 u,vec2 p){float hz=-.13;vec3 c=mix(mix(C,B,smoothstep(hz,.14,p.y)),mix(D,A,smoothstep(.1,.5,p.y)),smoothstep(hz,.34,p.y));
  float s=length(p-vec2(0.,.07));float cut=step(.0,sin((p.y-T*.006)*130.)+mix(1.3,-.75,smoothstep(.2,-.12,p.y)));
  c=mix(c,mix(B,mix(C,vec3(1),.25),smoothstep(-.12,.25,p.y)),smoothstep(.2215,.22,s)*cut);c+=C*.16*exp(-s*4.);
  float st=h2(floor(p*110.));c+=step(.996,st)*smoothstep(.16,.4,p.y)*.7;
  float rd=hz+.02+.13*smoothstep(.15,.8,abs(p.x))*(.5+floor(ns(vec2(p.x*9.,2.))*7.)/7.);c=mix(c,A*.62+D*.12,step(p.y,rd));
  if(p.y<hz){float z=.12/(hz-p.y);vec2 g=vec2(p.x*z*3.2,z*1.6+T*.55);vec2 l=abs(fract(g-.5)-.5);float w=.018*(1.+z*.5);
    float ln=max(smoothstep(w*1.8,0.,l.x),smoothstep(w*2.2,0.,l.y));vec3 f=mix(A*.45,D*.5,exp(-(hz-p.y)*9.));c=mix(f,mix(B,C,.35),ln*exp(-z*.16)*.9);c+=B*.22*exp(-(hz-p.y)*22.);}
  return c;}` },
  prism: { name: 'Prism', res: 0.6, step: 0.12, defaults: ['#dfe7ff', '#ffc9de', '#b9d3ff', '#d9c6ff'], glsl: `
vec3 wash(vec2 p){vec3 c=A;float t=T*.16;
  c=mix(c,B,smoothstep(.85,.0,length(p-vec2(.55*sin(t),.3*cos(t*1.3)))));c=mix(c,C,smoothstep(.8,.0,length(p-vec2(-.6*cos(t*.8),.25*sin(t*1.1)-.1))));
  c=mix(c,D,smoothstep(.7,.0,length(p-vec2(.35*cos(t*.6+2.),-.35*sin(t*.9)))));return c;}
vec3 scene(vec2 u,vec2 p){vec3 c=wash(p);
  for(int k=0;k<4;k++){float f=float(k);float a=.5+f*.42+T*.012;vec2 n=vec2(cos(a),sin(a));float d=dot(p-vec2(-.5+f*.33,.05*f-.1),n);
    float in_=smoothstep(.0015,-.0015,abs(d)-.13+.02*f);vec3 r=wash(p+n*(.22+d*1.6));r=mix(r,vec3(1),.22+.5*smoothstep(.1,.13,abs(d)));c=mix(c,r,in_*.72);
    c+=.22*smoothstep(.004,.0,abs(abs(d)-.13+.02*f));}
  return min(c,1.);}` },
}

const toRgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]

export interface Painter {
  /** Draws the whole scene. */
  draw(t: number): void
  /** Draws the scene only once every `step` seconds and blends in between, which costs a fraction as much. */
  glide(t: number, step: number): void
  dispose(): void
}

/** Compiles a scene for a canvas. Returns null when WebGL is unavailable. */
export function painter(canvas: HTMLCanvasElement, name: string, colors: string[]): Painter | null {
  const s = scenes[name]
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' })
  if (!s || !gl) return null
  const sh = (type: number, src: string) => { const x = gl.createShader(type)!; gl.shaderSource(x, src); gl.compileShader(x); return x }
  const link = (src: string) => {
    const g = gl.createProgram()!
    gl.attachShader(g, sh(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(g, sh(gl.FRAGMENT_SHADER, src))
    gl.bindAttribLocation(g, 0, 'a')
    gl.linkProgram(g)
    if (gl.getProgramParameter(g, gl.LINK_STATUS)) return g
    console.error(name, gl.getProgramInfoLog(g), gl.getShaderInfoLog(gl.getAttachedShaders(g)![1]))
    return null
  }
  const prog = link(HEAD + s.glsl + TAIL)
  if (!prog) return null
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const u = (n: string) => gl.getUniformLocation(prog, n)
  ;['A', 'B', 'C', 'D'].forEach((n, i) => gl.uniform3fv(u(n), toRgb(colors[i] ?? s.defaults[i])))
  const [uR, uT] = [u('R'), u('T')]
  const draw = (t: number) => { gl.useProgram(prog); gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(uR, canvas.width, canvas.height); gl.uniform1f(uT, t); gl.drawArrays(gl.TRIANGLES, 0, 3) }

  // Two kept frames, made on first use. `at` is the step each one shows.
  interface Kept { tex: WebGLTexture; fb: WebGLFramebuffer; at: number }
  let mix: { prog: WebGLProgram; R: WebGLUniformLocation | null; F: WebGLUniformLocation | null; kept: [Kept, Kept]; w: number; h: number; step: number } | null | undefined
  const prepare = () => {
    const g = link(BLEND)
    if (!g) return null
    const keep = (): Kept => {
      const tex = gl.createTexture()!, fb = gl.createFramebuffer()!
      gl.bindTexture(gl.TEXTURE_2D, tex)
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
      return { tex, fb, at: NaN }
    }
    gl.useProgram(g)
    gl.uniform1i(gl.getUniformLocation(g, 'P'), 0); gl.uniform1i(gl.getUniformLocation(g, 'Q'), 1)
    return { prog: g, R: gl.getUniformLocation(g, 'R'), F: gl.getUniformLocation(g, 'F'), kept: [keep(), keep()] as [Kept, Kept], w: 0, h: 0, step: 0 }
  }
  const glide = (t: number, step: number) => {
    if (mix === undefined) mix = prepare()
    if (!mix) return draw(t)
    const m = mix, { width: w, height: h } = canvas
    if (m.w !== w || m.h !== h || m.step !== step) {
      m.w = w; m.h = h; m.step = step
      for (const k of m.kept) {
        k.at = NaN
        gl.bindTexture(gl.TEXTURE_2D, k.tex)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, k.fb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, k.tex, 0)
      }
    }
    const i = Math.floor(t / step)
    if (m.kept[1].at === i) m.kept.reverse()
    m.kept.forEach((k, n) => {
      if (k.at === i + n) return
      gl.bindFramebuffer(gl.FRAMEBUFFER, k.fb)
      draw((i + n) * step)
      k.at = i + n
    })
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.useProgram(m.prog)
    gl.viewport(0, 0, w, h)
    m.kept.forEach((k, n) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, k.tex) })
    gl.uniform2f(m.R, w, h); gl.uniform1f(m.F, t / step - i)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return {
    draw, glide,
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}

const stills = new Map<string, string>()
/** One cached frame as an image: used for thumbnails and for the frosted-glass backdrop. */
export function still(scene: string, colors: string[], w: number, h: number, blur = 0): string {
  const key = [scene, colors.join(), w, h, blur].join('|')
  const hit = stills.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const p = painter(c, scene, colors)
  if (!p) return ''
  p.draw(40)
  const o = document.createElement('canvas')
  o.width = w; o.height = h
  const x = o.getContext('2d')!
  if (blur) { x.filter = `blur(${blur}px)`; x.drawImage(c, -blur, -blur, w + blur * 2, h + blur * 2) } else x.drawImage(c, 0, 0)
  p.dispose()
  const url = o.toDataURL('image/jpeg', 0.86)
  stills.set(key, url)
  return url
}
