// Spinning anatomical model. Data: figure.js (credit inside). Body(el,{muscle:level}) : 1 today, 2 one or two days ago, 3 this week
(()=>{const MU=['chest','back','shoulders','biceps','triceps','forearms','abs','glutes','quads','hamstrings','calves'];
const VS=`#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in float ao;layout(location=3)in float gr;layout(location=4)in vec3 wt;layout(location=5)in float ln;
uniform mat4 M;uniform mat3 R;uniform float hot;out vec3 N,P,W;out float K,H,L;flat out int G;
void main(){G=int(gr+.5);N=R*n;K=ao;W=wt;L=ln*18.2;H=abs(hot-gr)<.5&&G<11?1.:0.;P=R*p;gl_Position=M*vec4(p,1.);}`;
// a dark figure cut into its muscles: a thin line at every border (L is millimetres from it), and worked ones light up to their own edge
const FS=`#version 300 es
precision highp float;in vec3 N,P,W;in float K,H,L;flat in int G;uniform float pick,T;uniform vec3 c1,c2,c3;out vec4 o;
void main(){if(pick>.5){o=vec4(float(G+1)/255.,0,0,1);return;}
 vec3 n=normalize(N),V=vec3(0,0,1);float nv=max(dot(n,V),0.),fr=pow(1.-nv,2.6),ao=smoothstep(.1,.95,K);ao=.35+.65*ao;float px=fwidth(L),cut=smoothstep(.5,1.5+px,L),swell=smoothstep(0.,15.,L);
 float k=max(dot(n,normalize(vec3(-.55,.7,.5))),0.),r=pow(max(dot(n,normalize(vec3(.95,.2,-.1))),0.),1.6),s=pow(max(dot(n,normalize(vec3(-.5,.62,1.35))),0.),26.);
 vec3 c=vec3(.052,.056,.068)*(.55+.45*n.y)+vec3(.23,.235,.26)*k*k+mix(vec3(.3),c2,.35)*r*.42+vec3(.5,.56,.66)*fr*.34+vec3(.32)*s*.4;c*=ao*(.7+.42*swell);
 float w=min(1.,W.x+W.y+W.z);vec3 h=(c1*W.x+c2*W.y+c3*W.z)/max(.001,W.x+W.y+W.z);
 vec3 e=h*(.26+.62*k+.34*nv*nv+.3*r+.45*s)*ao*(.62+.45*swell)*(W.x>.5?1.03+.04*sin(T*1.7):.92);
 c=mix(c,e+c*.25,w)+H*vec3(.07,.075,.085);c*=.1+.9*cut;c=c/(1.+.2*c);o=vec4(pow(c,vec3(1./1.35)),1.);}`;
const hex=h=>[1,3,5].map(i=>Math.pow(parseInt(h.slice(i,i+2),16)/255,1.45));let TI=['#eaf5ff','#4d97e6','#28527f'].map(hex);
let g,cv,U,cnt,want,lev={},yaw=-.42,vy=0,auto=true,drag=null,raf=0,T0=0,hot=-1,dirty=true,pickP,host,cb;
const calm=matchMedia('(prefers-reduced-motion:reduce)');
function data(){const B=window.BODY3D,s=atob(B.d),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);const v=B.v,P=new Int16Array(u.buffer,0,v*3),g=u.subarray(v*6,v*7),A=u.subarray(v*7,v*8),E=u.subarray(v*8,v*9),I=new Uint16Array(u.slice(v*9+v%2,v*9+v%2+B.f*6).buffer),N=new Float32Array(v*3),Q=new Int16Array(v*4),n=new Int8Array(v*4),ex=new Uint8Array(v*4);
 for(let i=0;i<v;i++){Q[4*i]=P[3*i];Q[4*i+1]=P[3*i+2];Q[4*i+2]=-P[3*i+1];ex[4*i]=A[i];ex[4*i+1]=g[i];ex[4*i+2]=E[i]}
 for(let i=0;i<I.length;i+=3){const[a,b,c]=[I[i],I[i+1],I[i+2]],d=(p,q,k)=>(Q[4*p+k]-Q[4*q+k])/32000,x1=d(b,a,0),y1=d(b,a,1),z1=d(b,a,2),x2=d(c,a,0),y2=d(c,a,1),z2=d(c,a,2),m=[y1*z2-z1*y2,z1*x2-x1*z2,x1*y2-y1*x2];for(const k of[a,b,c])for(let j=0;j<3;j++)N[3*k+j]+=m[j]}
 for(let i=0;i<v;i++){const l=Math.hypot(N[3*i],N[3*i+1],N[3*i+2])||1;for(let k=0;k<3;k++)n[4*i+k]=127*N[3*i+k]/l}delete B.d;return{Q,n,ex,I}}
function init(){cv=document.createElement('canvas');cv.className='b3';cv.setAttribute('role','img');g=cv.getContext('webgl2',{antialias:true,alpha:true,premultipliedAlpha:true,powerPreference:'low-power'});if(!g)return false;
 const sh=(t,s)=>{const x=g.createShader(t);g.shaderSource(x,s);g.compileShader(x);if(!g.getShaderParameter(x,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(x));return x},p=g.createProgram();g.attachShader(p,sh(g.VERTEX_SHADER,VS));g.attachShader(p,sh(g.FRAGMENT_SHADER,FS));g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));g.useProgram(p);U=n=>g.getUniformLocation(p,n);
 const D=init.d||(init.d=data()),bf=(a,l,s,t,nz,st,of)=>{g.enableVertexAttribArray(l);g.vertexAttribPointer(l,s,t,nz,st,of)},up=a=>{g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,a,g.STATIC_DRAW)};
 up(D.Q);bf(0,0,3,g.SHORT,true,8,0);up(D.n);bf(0,1,3,g.BYTE,true,4,0);up(D.ex);bf(0,2,1,g.UNSIGNED_BYTE,true,4,0);bf(0,3,1,g.UNSIGNED_BYTE,false,4,1);bf(0,5,1,g.UNSIGNED_BYTE,true,4,2);
 g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ELEMENT_ARRAY_BUFFER,D.I,g.STATIC_DRAW);cnt=D.I.length;g.enable(g.DEPTH_TEST);
 WB=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,WB);bf(0,4,3,g.UNSIGNED_BYTE,true,4,0);lit='';
 const u={};for(const n of['M','R','pick','hot','T','c1','c2','c3'])u[n]=U(n);U=u;
 cv.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,yaw,m:0,t:performance.now()};auto=false;vy=0;cv.setPointerCapture(e.pointerId)};
 cv.onpointermove=e=>{if(!drag){return}const n=drag.yaw+(e.clientX-drag.x)*.011;vy=n-yaw;yaw=n;drag.m=Math.max(drag.m,Math.abs(e.clientX-drag.x));kick()};
 cv.onpointerup=cv.onpointercancel=e=>{if(drag&&drag.m<6&&e.type==='pointerup')tap(e);drag=null;if(calm.matches)vy=0;kick()};
 cv.addEventListener('webglcontextlost',e=>{e.preventDefault();cancelAnimationFrame(raf);raf=0});cv.addEventListener('webglcontextrestored',()=>{const h=host;cv.remove();cv=null;Body(h,want,cb)});
 new ResizeObserver(kick).observe(cv);new IntersectionObserver(kick).observe(cv);return true}
// each corner belongs to one muscle, so the light stops exactly at the line
let WB,lit='';function light(){const L=MU.map(m=>want[m]||0),key=L.join();if(key===lit)return;lit=key;const{ex}=init.d,v=ex.length/4,o=new Uint8Array(v*4);for(let i=0;i<v;i++){const l=L[ex[4*i+1]];if(l)o[4*i+l-1]=255}g.bindBuffer(g.ARRAY_BUFFER,WB);g.bufferData(g.ARRAY_BUFFER,o,g.DYNAMIC_DRAW)}
function frame(pick){const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(2,devicePixelRatio||1),W=w*d|0,H=h*d|0;if(!W||!H)return false;if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}g.viewport(0,0,W,H);
 const c=Math.cos(yaw),s=Math.sin(yaw),t=.05,ct=Math.cos(t),st=Math.sin(t),z=1/1.035,a=H/W;// slight look down
 const R=[c,s*st,-s*ct,0,ct,st,s,-c*st,c*ct],k=2/2.02;U.k=k;const f=.12;
 // weak perspective: w grows away from the viewer
 const X=z*a,Y=z,M=[R[0]*X,R[1]*Y,-R[2]*.5,-R[2]*f,R[3]*X,R[4]*Y,-R[5]*.5,-R[5]*f,R[6]*X,R[7]*Y,-R[8]*.5,-R[8]*f,0,0,0,1];
 g.uniformMatrix4fv(U.M,false,M);g.uniformMatrix3fv(U.R,false,R);light();g.uniform1f(U.pick,pick?1:0);g.uniform1f(U.hot,hot);TI.forEach((c,i)=>g.uniform3fv(U['c'+(i+1)],c));g.uniform1f(U.T,calm.matches?0:performance.now()/1000);
 g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);g.drawElements(g.TRIANGLES,cnt,g.UNSIGNED_SHORT,0);return true}
function tap(e){const r=cv.getBoundingClientRect(),d=cv.width/r.width;if(!frame(true))return;const px=new Uint8Array(4);g.readPixels((e.clientX-r.left)*d|0,cv.height-((e.clientY-r.top)*d|0),1,1,g.RGBA,g.UNSIGNED_BYTE,px);const m=px[3]?px[0]-1:-1;hot=m>=0&&m<11?m:-1;cb?.(hot<0?null:MU[hot]);kick()}
let last=0,vis=()=>{const r=cv.getBoundingClientRect();return cv.isConnected&&r.width&&r.bottom>0&&r.top<innerHeight&&!document.hidden};
function loop(t){raf=0;if(!cv||!vis())return;const dt=Math.min(.25,(t-last)/1000);if(auto&&!calm.matches&&!drag){if(t-last<30){raf=requestAnimationFrame(loop);return}yaw+=dt*.32;if(yaw>6.283-.42){yaw-=6.283;auto=false}}last=t;if(!drag&&!auto){yaw+=vy;vy*=.93;if(Math.abs(vy)<.0006)vy=0}frame();if((auto&&!calm.matches)||vy||drag)raf=requestAnimationFrame(loop)}
function kick(){if(!raf&&cv)raf=requestAnimationFrame(loop)}
document.addEventListener('visibilitychange',()=>cv&&kick());
window.Body=(el,levels,onTap)=>{host=el;want=levels;cb=onTap;if(!window.BODY3D)return false;if(!cv){try{if(!init()){cv=null;return false}}catch(e){console.warn(e);cv=null;return false}}if(cv.parentNode!==el)el.prepend(cv);const n=Object.entries(levels).map(([m,l])=>m+(l===1?' today':l===2?' in the last two days':' this week'));cv.setAttribute('aria-label','3D body you can spin. '+(n.length?'Worked: '+n.join(', '):'No muscles worked this week'));kick();return true};
window.Body.tint=(...c)=>{TI=c.map(hex);if(cv)kick()};window.Body.turn=a=>{auto=false;vy=0;const s=yaw,e=a+Math.round((yaw-a)/(2*Math.PI))*2*Math.PI,t0=performance.now();if(calm.matches){yaw=e;kick();return}const go=t=>{const k=Math.min(1,(t-t0)/550),q=1-(1-k)**3;yaw=s+(e-s)*q;frame();if(k<1)requestAnimationFrame(go)};requestAnimationFrame(go)};window.Body.stop=()=>{auto=false}
})();
