// Small path tracer: every light gets its own grey layer, so the web page can mix the light later.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#include <omp.h>
typedef struct {float x,y,z;} v3;
static inline v3 V(float x,float y,float z){v3 r={x,y,z};return r;}
static inline v3 add(v3 a,v3 b){return V(a.x+b.x,a.y+b.y,a.z+b.z);}
static inline v3 sub(v3 a,v3 b){return V(a.x-b.x,a.y-b.y,a.z-b.z);}
static inline v3 mul(v3 a,float s){return V(a.x*s,a.y*s,a.z*s);}
static inline float dot(v3 a,v3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static inline v3 cross(v3 a,v3 b){return V(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
static inline v3 norm(v3 a){return mul(a,1.f/sqrtf(dot(a,a)+1e-30f));}
static inline float mx(float a,float b){return a>b?a:b;} static inline float mn(float a,float b){return a<b?a:b;}
static inline float cl(float v,float a,float b){return v<a?a:v>b?b:v;}
#define MAXL 32
enum{BOX,SPH,CYL,CAP,RBOX,RCYL};
typedef struct{int type,mat,tex,face;float R[9];v3 c,h;float bev;v3 lo,hi;}Prim;
typedef struct{float kd,ks,rough;int metal,el;float e;int etex,nocam,efunc;}Mat;
typedef struct{int w,h;float*d;}Tex;
enum{L_DIR,L_RECT,L_SPH,L_SHADE};
typedef struct{int type,layer;v3 p,u,v,n;float r,e;v3 lo,hi;float area;}Light;
static Prim*P;static int nP;static Mat M[256];static Tex T[64];static int nT;static Light*Li;static int nLi;static int nL=1;
static float envA[MAXL],envB[MAXL],envC[MAXL];static int envOn[MAXL];
static v3 Eye,O,U,Vv;static float lens=0;static float clampv=6;
// shade: LEDs inside the lamp
static float shR=58.4f,shLed=0,shTop=0,shAmb=.25f;static v3 shC;
typedef struct{v3 lo,hi;int l,r,n;}Node;static Node*N;static int nN;static int*Id;

static v3 toL(const Prim*p,v3 d){return V(p->R[0]*d.x+p->R[1]*d.y+p->R[2]*d.z,p->R[3]*d.x+p->R[4]*d.y+p->R[5]*d.z,p->R[6]*d.x+p->R[7]*d.y+p->R[8]*d.z);}
static v3 toW(const Prim*p,v3 d){return V(p->R[0]*d.x+p->R[3]*d.y+p->R[6]*d.z,p->R[1]*d.x+p->R[4]*d.y+p->R[7]*d.z,p->R[2]*d.x+p->R[5]*d.y+p->R[8]*d.z);}
static inline float sdf(const Prim*p,v3 q){
  float r=p->bev;
  if(p->type==RBOX){float dx=fabsf(q.x)-p->h.x+r,dy=fabsf(q.y)-p->h.y+r,dz=fabsf(q.z)-p->h.z+r;float m=mx(dx,mx(dy,dz));dx=mx(dx,0);dy=mx(dy,0);dz=mx(dz,0);return sqrtf(dx*dx+dy*dy+dz*dz)+mn(m,0)-r;}
  float dx=sqrtf(q.x*q.x+q.z*q.z)-p->h.x+r,dy=fabsf(q.y)-p->h.y+r,m=mx(dx,dy);dx=mx(dx,0);dy=mx(dy,0);float D=sqrtf(dx*dx+dy*dy)+mn(m,0)-r;return p->h.z>0?mx(D,q.z-p->h.z):D;
}
// local intersection; returns t or -1; fills local normal when want
static float hitP(const Prim*p,v3 o,v3 d,float tmax,v3*nn){
  v3 lo=toL(p,sub(o,p->c)),ld=toL(p,d);const float eps=1e-3f;
  switch(p->type){
  case BOX:{
    v3 inv=V(1/ld.x,1/ld.y,1/ld.z);
    float tx1=(-p->h.x-lo.x)*inv.x,tx2=(p->h.x-lo.x)*inv.x,ty1=(-p->h.y-lo.y)*inv.y,ty2=(p->h.y-lo.y)*inv.y,tz1=(-p->h.z-lo.z)*inv.z,tz2=(p->h.z-lo.z)*inv.z;
    float ax=mn(tx1,tx2),bx=mx(tx1,tx2),ay=mn(ty1,ty2),by=mx(ty1,ty2),az=mn(tz1,tz2),bz=mx(tz1,tz2);
    float t0=mx(ax,mx(ay,az)),t1=mn(bx,mn(by,bz));if(t0>t1||t1<eps)return -1;
    float t=t0>eps?t0:t1;if(t>=tmax)return -1;
    if(nn){v3 q=add(lo,mul(ld,t));v3 n;int a;if(t0>eps)a=t0==ax?0:t0==ay?1:2;else a=t1==bx?0:t1==by?1:2;
      n=V(0,0,0);float s=t0>eps?1:-1; // inside: flip
      if(a==0)n.x=q.x>0?s:-s;else if(a==1)n.y=q.y>0?s:-s;else n.z=q.z>0?s:-s;
      if(p->bev>0&&s>0){float b=p->bev;
        if(a!=0){float e=p->h.x-fabsf(q.x);if(e<b)n.x=(q.x>0?1:-1)*(1-e/b)*.9f;}
        if(a!=1){float e=p->h.y-fabsf(q.y);if(e<b)n.y=(q.y>0?1:-1)*(1-e/b)*.9f;}
        if(a!=2){float e=p->h.z-fabsf(q.z);if(e<b)n.z=(q.z>0?1:-1)*(1-e/b)*.9f;}
        n=norm(n);}
      *nn=n;}
    return t;}
  case SPH:{float r=p->h.x,b=dot(lo,ld),c=dot(lo,lo)-r*r,D=b*b-c;if(D<0)return -1;D=sqrtf(D);float t=-b-D;if(t<eps)t=-b+D;if(t<eps||t>=tmax)return -1;if(nn)*nn=mul(add(lo,mul(ld,t)),1/r);return t;}
  case CYL:{ // frustum: h.x radius at bottom, h.z radius at top, h.y half height
    float hh=p->h.y,k=(p->h.z-p->h.x)/(2*hh),r0=(p->h.x+p->h.z)*.5f;float best=tmax;v3 bn=V(0,0,0);int ok=0;
    float A=ld.x*ld.x+ld.z*ld.z-k*k*ld.y*ld.y,ry=r0+k*lo.y,B=lo.x*ld.x+lo.z*ld.z-k*ry*ld.y,C=lo.x*lo.x+lo.z*lo.z-ry*ry;
    float D=B*B-A*C;if(D>0&&fabsf(A)>1e-12f){D=sqrtf(D);for(int s=-1;s<=1;s+=2){float t=(-B+s*D)/A;if(t>eps&&t<best){float y=lo.y+ld.y*t;if(fabsf(y)<=hh&&r0+k*y>0){best=t;ok=1;if(nn){v3 q=add(lo,mul(ld,t));bn=norm(V(q.x,-k*(r0+k*y),q.z));
          if(p->bev>0){float e=hh-fabsf(y);if(e<p->bev)bn=norm(add(bn,V(0,(y>0?1:-1)*(1-e/p->bev)*.9f,0)));}}}}}}
    if(fabsf(ld.y)>1e-9f)for(int s=-1;s<=1;s+=2){float t=(s*hh-lo.y)/ld.y,r=s<0?p->h.x:p->h.z;if(t>eps&&t<best){float x=lo.x+ld.x*t,z=lo.z+ld.z*t,rr=x*x+z*z;if(rr<=r*r){best=t;ok=1;if(nn){bn=V(0,s,0);if(p->bev>0){float e=r-sqrtf(rr);if(e<p->bev){float q=(1-e/p->bev)*.9f/(sqrtf(rr)+1e-9f);bn=norm(V(x*q,s,z*q));}}}}}}
    if(!ok)return -1;if(nn)*nn=bn;return best;}
  case CAP:{float r=p->h.x,hh=p->h.y;float best=tmax;int ok=0;v3 bn=V(0,1,0);
    float A=ld.x*ld.x+ld.z*ld.z,B=lo.x*ld.x+lo.z*ld.z,C=lo.x*lo.x+lo.z*lo.z-r*r,D=B*B-A*C;
    if(D>0&&A>1e-12f){float t=(-B-sqrtf(D))/A;if(t>eps&&t<best){float y=lo.y+ld.y*t;if(fabsf(y)<=hh){best=t;ok=1;v3 q=add(lo,mul(ld,t));bn=V(q.x/r,0,q.z/r);}}}
    for(int s=-1;s<=1;s+=2){v3 q=lo;q.y-=s*hh;float b=dot(q,ld),c=dot(q,q)-r*r,E=b*b-c;if(E>0){float t=-b-sqrtf(E);if(t>eps&&t<best){v3 w=add(q,mul(ld,t));if(w.y*s>=0){best=t;ok=1;bn=mul(w,1/r);}}}}
    if(!ok)return -1;if(nn)*nn=bn;return best;}
  default:{ // rounded box / cylinder by sphere tracing inside the bounds
    v3 b=p->type==RBOX?p->h:V(p->h.x,p->h.y,p->h.x);v3 inv=V(1/ld.x,1/ld.y,1/ld.z);
    float tx1=(-b.x-lo.x)*inv.x,tx2=(b.x-lo.x)*inv.x,ty1=(-b.y-lo.y)*inv.y,ty2=(b.y-lo.y)*inv.y,tz1=(-b.z-lo.z)*inv.z,tz2=(b.z-lo.z)*inv.z;
    float t0=mx(mn(tx1,tx2),mx(mn(ty1,ty2),mn(tz1,tz2))),t1=mn(mx(tx1,tx2),mn(mx(ty1,ty2),mx(tz1,tz2)));if(t0>t1||t1<eps)return -1;
    float sc=mx(b.x,mx(b.y,b.z)),e=2e-4f*sc,t=mx(t0,0);if(t1>tmax)t1=tmax;
    if(t<=0){if(sdf(p,lo)<e*4){v3 q=lo;float h=e;v3 g=V(sdf(p,add(q,V(h,0,0)))-sdf(p,add(q,V(-h,0,0))),sdf(p,add(q,V(0,h,0)))-sdf(p,add(q,V(0,-h,0))),sdf(p,add(q,V(0,0,h)))-sdf(p,add(q,V(0,0,-h))));if(dot(g,ld)>=0)return -1;t=e*4;}}
    for(int i=0;i<64;i++){float s=sdf(p,add(lo,mul(ld,t)));if(s<e){if(t<eps)return -1;if(t>=tmax)return -1;if(nn){v3 q=add(lo,mul(ld,t));float h=e*2;*nn=norm(V(sdf(p,add(q,V(h,0,0)))-sdf(p,add(q,V(-h,0,0))),sdf(p,add(q,V(0,h,0)))-sdf(p,add(q,V(0,-h,0))),sdf(p,add(q,V(0,0,h)))-sdf(p,add(q,V(0,0,-h)))));}return t;}t+=s;if(t>t1)return -1;}
    return -1;}
  }
}
static void bounds(Prim*p){v3 h=p->h;if(p->type==SPH)h=V(h.x,h.x,h.x);else if(p->type==CYL){float r=mx(h.x,h.z);h=V(r,h.y,r);}else if(p->type==CAP)h=V(h.x,h.y+h.x,h.x);else if(p->type==RCYL)h=V(h.x,h.y,h.x);
  v3 e;if(p->type==SPH)e=h;else e=V(fabsf(p->R[0])*h.x+fabsf(p->R[3])*h.y+fabsf(p->R[6])*h.z,fabsf(p->R[1])*h.x+fabsf(p->R[4])*h.y+fabsf(p->R[7])*h.z,fabsf(p->R[2])*h.x+fabsf(p->R[5])*h.y+fabsf(p->R[8])*h.z);
  e=add(e,V(1e-3f,1e-3f,1e-3f));p->lo=sub(p->c,e);p->hi=add(p->c,e);}
static float ar(v3 a,v3 b){v3 d=sub(b,a);return d.x*d.y+d.y*d.z+d.z*d.x;}
static float gc(int i,int a){Prim*p=&P[i];return a==0?p->lo.x+p->hi.x:a==1?p->lo.y+p->hi.y:p->lo.z+p->hi.z;}
static int sa;static int cmp(const void*a,const void*b){float x=gc(*(int*)a,sa),y=gc(*(int*)b,sa);return x<y?-1:x>y;}
static void bx(int s,int n,v3*lo,v3*hi){*lo=V(1e30f,1e30f,1e30f);*hi=V(-1e30f,-1e30f,-1e30f);for(int i=s;i<s+n;i++){Prim*p=&P[Id[i]];lo->x=mn(lo->x,p->lo.x);lo->y=mn(lo->y,p->lo.y);lo->z=mn(lo->z,p->lo.z);hi->x=mx(hi->x,p->hi.x);hi->y=mx(hi->y,p->hi.y);hi->z=mx(hi->z,p->hi.z);}}
static int build(int s,int n){int k=nN++;v3 lo,hi;bx(s,n,&lo,&hi);N[k].lo=lo;N[k].hi=hi;N[k].n=0;
  if(n<=2){N[k].l=s;N[k].n=n;return k;}
  float best=1e30f;int ba=0,bi=n/2;float*L=malloc(sizeof(float)*n);
  for(int a=0;a<3;a++){sa=a;qsort(Id+s,n,sizeof(int),cmp);v3 l=V(1e30f,1e30f,1e30f),h=V(-1e30f,-1e30f,-1e30f);
    for(int i=0;i<n;i++){Prim*p=&P[Id[s+i]];l=V(mn(l.x,p->lo.x),mn(l.y,p->lo.y),mn(l.z,p->lo.z));h=V(mx(h.x,p->hi.x),mx(h.y,p->hi.y),mx(h.z,p->hi.z));L[i]=ar(l,h)*(i+1);}
    l=V(1e30f,1e30f,1e30f);h=V(-1e30f,-1e30f,-1e30f);
    for(int i=n-1;i>0;i--){Prim*p=&P[Id[s+i]];l=V(mn(l.x,p->lo.x),mn(l.y,p->lo.y),mn(l.z,p->lo.z));h=V(mx(h.x,p->hi.x),mx(h.y,p->hi.y),mx(h.z,p->hi.z));float c=L[i-1]+ar(l,h)*(n-i);if(c<best){best=c;ba=a;bi=i;}}}
  free(L);sa=ba;qsort(Id+s,n,sizeof(int),cmp);int l=build(s,bi),r=build(s+bi,n-bi);N[k].l=l;N[k].r=r;return k;}
static inline float slab(const Node*n,v3 o,v3 inv,float tm){float a=(n->lo.x-o.x)*inv.x,b=(n->hi.x-o.x)*inv.x,c=(n->lo.y-o.y)*inv.y,d=(n->hi.y-o.y)*inv.y,e=(n->lo.z-o.z)*inv.z,f=(n->hi.z-o.z)*inv.z;
  float t0=mx(mx(mn(a,b),mn(c,d)),mn(e,f)),t1=mn(mn(mx(a,b),mx(c,d)),mx(e,f));return (t1>=t0&&t1>0&&t0<tm)?mx(t0,0):-1;}
static int trace(v3 o,v3 d,float tmax,float*tt,int any,int cam){v3 inv=V(1/d.x,1/d.y,1/d.z);int st[64],sp=0,best=-1;float t=tmax;if(slab(&N[0],o,inv,t)<0)return -1;st[sp++]=0;
  while(sp){Node*n=&N[st[--sp]];
    if(n->n){for(int i=n->l;i<n->l+n->n;i++){Prim*p=&P[Id[i]];if(M[p->mat].nocam&&(cam||any))continue;float h=hitP(p,o,d,t,0);if(h>0){t=h;best=Id[i];if(any)return best;}}}
    else{float a=slab(&N[n->l],o,inv,t),b=slab(&N[n->r],o,inv,t);if(a>=0&&b>=0){if(a<b){st[sp++]=n->r;st[sp++]=n->l;}else{st[sp++]=n->l;st[sp++]=n->r;}}else if(a>=0)st[sp++]=n->l;else if(b>=0)st[sp++]=n->r;}}
  *tt=t;return best;}
// ---- sampling: shuffled, scrambled Sobol pairs
static inline uint32_t rv(uint32_t x){x=(x>>16)|(x<<16);x=((x&0x00ff00ffu)<<8)|((x&0xff00ff00u)>>8);x=((x&0x0f0f0f0fu)<<4)|((x&0xf0f0f0f0u)>>4);x=((x&0x33333333u)<<2)|((x&0xccccccccu)>>2);x=((x&0x55555555u)<<1)|((x&0xaaaaaaaau)>>1);return x;}
static inline uint32_t lk(uint32_t x,uint32_t s){x+=s;x^=x*0x6c50b47cu;x^=x*0xb82f1e52u;x^=x*0xc7afe638u;x^=x*0x8d22f6e6u;return x;}
static inline uint32_t hs(uint32_t x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
static inline void s2(uint32_t i,uint32_t seed,uint32_t dim,float*a,float*b){uint32_t s=hs(seed^(dim*0x9e3779b9u));uint32_t k=rv(lk(rv(i),s));uint32_t x=k,y=0,v=1u<<31;for(uint32_t q=k;q;q>>=1,v^=v>>1)if(q&1)y^=v;
  x=rv(lk(x,hs(s+1)));/* x already reversed order */ y=rv(lk(rv(y),hs(s+2)));*a=x*(1.f/4294967296.f);*b=y*(1.f/4294967296.f);if(*a>=1)*a=.9999999f;if(*b>=1)*b=.9999999f;}
static void basis(v3 n,v3*a,v3*b){float s=n.z>=0?1.f:-1.f,q=-1.f/(s+n.z),c=n.x*n.y*q;*a=V(1+s*n.x*n.x*q,s*c,-s*n.x);*b=V(c,s+n.y*n.y*q,-n.y);}
static v3 cosw(v3 n,float a,float b){v3 t,u;basis(n,&t,&u);float r=sqrtf(a),f=6.2831853f*b;return norm(add(add(mul(t,r*cosf(f)),mul(u,r*sinf(f))),mul(n,sqrtf(mx(0,1-a)))));}
static float texAt(const Prim*p,v3 q,v3 n){ // q local, n local geometric-ish normal
  if(p->tex<0)return 1;Tex*t=&T[p->tex];float u,v;
  int a=fabsf(n.x)>fabsf(n.y)?(fabsf(n.x)>fabsf(n.z)?0:2):(fabsf(n.y)>fabsf(n.z)?1:2);
  if(p->type==CYL){if(a!=1)return 1;u=q.x/p->h.x*.5f+.5f;v=-q.z/p->h.x*.5f+.5f;if(q.y<0)return 1;}
  else{if(a!=p->face)return 1;if(a==2){if(q.z<0)return 1;u=q.x/p->h.x*.5f+.5f;v=q.y/p->h.y*.5f+.5f;}else if(a==1){if(q.y<0)return 1;u=q.x/p->h.x*.5f+.5f;v=-q.z/p->h.z*.5f+.5f;}else{u=q.z/p->h.z*.5f+.5f;v=q.y/p->h.y*.5f+.5f;}}
  float x=cl(u,0,1)*(t->w-1),y=(1-cl(v,0,1))*(t->h-1);int xi=(int)x,yi=(int)y,x1=xi+1<t->w?xi+1:xi,y1=yi+1<t->h?yi+1:yi;float fx=x-xi,fy=y-yi;
  return (t->d[yi*t->w+xi]*(1-fx)+t->d[yi*t->w+x1]*fx)*(1-fy)+(t->d[y1*t->w+xi]*(1-fx)+t->d[y1*t->w+x1]*fx)*fy;}
// brightness of the lamp shade, seen from outside: 24 LEDs shining up inside plus light bouncing around
static float shadeE(v3 p){v3 q=sub(p,shC);float r=sqrtf(q.x*q.x+q.z*q.z);v3 n=q.y>shTop-1.f?V(0,-1,0):V(-q.x/r,0,-q.z/r);if(q.y>shTop-7&&r>shR-7){float a=(q.y-(shTop-7))/7,b=(r-(shR-7))/7;n=norm(V(-q.x/r*b,-a,-q.z/r*b));}
  float s=0;for(int i=0;i<24;i++){float w=i*.2617994f;v3 l=V(cosf(w)*31.5f,shLed,sinf(w)*31.5f),d=sub(q,l);float d2=dot(d,d)+60;float id=1/sqrtf(d2);d=mul(d,id);float up=.5f*(d.y+sqrtf(d.y*d.y+.12f));s+=(up*.92f+.03f)*mx(0,-dot(n,d))/d2;}
  return shAmb+s*62.f;}
static float ggxD(float nh,float a){float a2=a*a,d=nh*nh*(a2-1)+1;return a2/(3.14159265f*d*d);}
static float g1(float c,float a){float a2=a*a;return 2*c/(c+sqrtf(a2+(1-a2)*c*c));}
static inline float env(int l,v3 d){float u=d.y;return u>=0?envB[l]+(envA[l]-envB[l])*sqrtf(u):envB[l]+(envC[l]-envB[l])*mn(1,-u*4);}

static void sample(v3 o,v3 d,uint32_t si,uint32_t seed,float*out,float*emi,float*alb,v3*nrm,float*dep,float*al,int*obj){
  float thr=1;int count=1;uint32_t dim=1;*al=0;
  for(int b=0;b<5;b++){float t;int h=trace(o,d,1e9f,&t,0,b==0);
    if(h<0){if(b==0)return;for(int l=0;l<nL;l++)if(envOn[l])out[l]+=thr*env(l,d);return;}
    Prim*p=&P[h];Mat*m=&M[p->mat];v3 n;hitP(p,o,d,t*1.0001f+1e-4f,&n);v3 q=add(o,mul(d,t));v3 ql=toL(p,sub(q,p->c));float tx=texAt(p,ql,n);n=norm(toW(p,n));if(dot(n,d)>0){n=sub(n,mul(d,2*dot(n,d)*1.0f));n=norm(n);}
    float kd=m->etex?m->kd:m->kd*tx;
    if(b==0){*al=1;*alb=kd+(m->metal?m->ks:0);*nrm=n;*dep=t;*obj=p->mat;}
    if(m->el>=0&&(b==0||count)){float e=m->e*(m->etex?tx:1);if(m->efunc)e*=shadeE(q);if(b==0)emi[m->el]+=e;else out[m->el]+=mn(thr*e,clampv);}
    v3 w=mul(d,-1);float nv=mx(1e-3f,dot(n,w));float f5=powf(1-nv,5);float F=m->ks+(1-m->ks)*f5*(m->metal?1:(1-m->rough)*(1-m->rough));float a=mx(.02f,m->rough*m->rough);int smooth=a<=.05f;
    v3 eo=add(q,mul(n,2e-3f));
    for(int i=0;i<nLi;i++){Light*L=&Li[i];if(q.x<L->lo.x||q.x>L->hi.x||q.y<L->lo.y||q.y>L->hi.y||q.z<L->lo.z||q.z>L->hi.z)continue;
      float r1,r2;s2(si,seed,dim+100+i*7+b*977,&r1,&r2);v3 ld;float dist,g;
      if(L->type==L_DIR){v3 tt,uu;basis(L->n,&tt,&uu);float r=L->r*sqrtf(r1),f=6.2831853f*r2;ld=norm(add(L->n,add(mul(tt,r*cosf(f)),mul(uu,r*sinf(f)))));dist=1e8f;g=L->e;}
      else if(L->type==L_RECT){v3 x=add(L->p,add(mul(L->u,r1*2-1),mul(L->v,r2*2-1)));ld=sub(x,q);float d2=dot(ld,ld);dist=sqrtf(d2);ld=mul(ld,1/dist);float c=-dot(ld,L->n);if(c<=0)continue;g=L->e*c*L->area/d2;}
      else if(L->type==L_SPH){v3 dc=sub(L->p,q);float d2=dot(dc,dc),dl=sqrtf(d2);if(dl<=L->r*1.01f)continue;float sm=L->r/dl,cm=sqrtf(1-sm*sm),ct=1-r1*(1-cm),stt=sqrtf(mx(0,1-ct*ct)),f=6.2831853f*r2;v3 z=mul(dc,1/dl),tt,uu;basis(z,&tt,&uu);ld=norm(add(mul(z,ct),add(mul(tt,stt*cosf(f)),mul(uu,stt*sinf(f)))));float bq=ct*dl,D=mx(0,L->r*L->r-d2+bq*bq);dist=bq-sqrtf(D);g=L->e*6.2831853f*(1-cm);}
      else{float At=3.14159265f*L->r*L->r,H=L->v.y,As=6.2831853f*L->r*H,A=At+As;v3 x,ln;if(r1*A<At){float rr=sqrtf(r1*A/At)*L->r*.97f,f=6.2831853f*r2;x=add(L->p,V(rr*cosf(f),H+.05f,rr*sinf(f)));ln=V(0,1,0);}else{float y=(r1*A-At)/As*H,f=6.2831853f*r2;ln=V(cosf(f),0,sinf(f));x=add(L->p,V(ln.x*(L->r+.05f),y,ln.z*(L->r+.05f)));}
        ld=sub(x,q);float d2=dot(ld,ld);dist=sqrtf(d2);ld=mul(ld,1/dist);float c=-dot(ld,ln);if(c<=0)continue;g=L->e*shadeE(sub(x,mul(ln,.05f)))*c*A/d2;}
      float nl=dot(n,ld);if(nl<=0)continue;float br=m->metal?0:kd*(1-F)*.318309886f;
      if(!smooth){v3 hv=norm(add(ld,w));float nh=mx(0,dot(n,hv));float FF=m->ks+(1-m->ks)*powf(1-mx(0,dot(w,hv)),5)*(m->metal?1:(1-m->rough)*(1-m->rough));br+=ggxD(nh,a)*g1(nl,a)*g1(nv,a)*FF/(4*nl*nv);}
      float c=thr*br*nl*g;if(c<1e-7f)continue;float t3;if(trace(eo,ld,dist-4e-3f,&t3,1,0)>=0)continue;out[L->layer]+=b?mn(c,clampv):c;}
    if(b==4)break;
    float r1,r2,r3,r4;s2(si,seed,dim++,&r1,&r2);s2(si,seed,dim++,&r3,&r4);float ps=m->metal?1:cl(F/(F+kd*(1-F)+1e-6f),.0f,1);if(!m->metal&&ps<.02f)ps=0;
    if(r3<ps){float c2=(1-r1)/(1+(a*a-1)*r1),ct=sqrtf(c2),st=sqrtf(mx(0,1-c2)),f=6.2831853f*r2;v3 tt,uu;basis(n,&tt,&uu);v3 hv=norm(add(mul(n,ct),add(mul(tt,st*cosf(f)),mul(uu,st*sinf(f)))));float wh=dot(w,hv);if(wh<=0)return;v3 nd=sub(mul(hv,2*wh),w);float nl=dot(n,nd);if(nl<=0)return;
      float FF=m->ks+(1-m->ks)*powf(1-wh,5)*(m->metal?1:(1-m->rough)*(1-m->rough));thr*=mn(4,FF*g1(nl,a)*g1(nv,a)*wh/(nv*mx(1e-3f,dot(n,hv))))/ps;d=norm(nd);count=smooth;}
    else{thr*=kd*(1-F)/(1-ps);d=cosw(n,r1,r2);count=0;}
    o=eo;if(thr<.004f)return;}
}
int main(int c,char**v){FILE*f=fopen(v[1],"r");int W=atoi(v[3]),H=atoi(v[4]),spp=atoi(v[5]);int x0=0,y0=0,x1=W,y1=H;if(c>9){x0=atoi(v[6]);y0=atoi(v[7]);x1=atoi(v[8]);y1=atoi(v[9]);}
  P=malloc(sizeof(Prim)*20000);Li=malloc(sizeof(Light)*256);for(int i=0;i<256;i++)M[i]=(Mat){.5f,.04f,.5f,0,-1,0,0,0,0};char s[64];
  while(fscanf(f,"%63s",s)==1){
    if(!strcmp(s,"cam"))fscanf(f,"%f%f%f%f%f%f%f%f%f%f%f%f%f",&Eye.x,&Eye.y,&Eye.z,&O.x,&O.y,&O.z,&U.x,&U.y,&U.z,&Vv.x,&Vv.y,&Vv.z,&lens);
    else if(!strcmp(s,"layers"))fscanf(f,"%d",&nL);else if(!strcmp(s,"clamp"))fscanf(f,"%f",&clampv);
    else if(!strcmp(s,"env")){int l;float a,b,d;fscanf(f,"%d%f%f%f",&l,&a,&b,&d);envOn[l]=1;envA[l]=a;envB[l]=b;envC[l]=d;}
    else if(!strcmp(s,"shade"))fscanf(f,"%f%f%f%f%f%f%f",&shC.x,&shC.y,&shC.z,&shR,&shLed,&shTop,&shAmb);
    else if(!strcmp(s,"mat")){int i;Mat m;fscanf(f,"%d%f%f%f%d%d%f%d%d%d",&i,&m.kd,&m.ks,&m.rough,&m.metal,&m.el,&m.e,&m.etex,&m.nocam,&m.efunc);M[i]=m;}
    else if(!strcmp(s,"tex")){char q[256];fscanf(f,"%255s",q);FILE*g=fopen(q,"rb");int w,h;fread(&w,4,1,g);fread(&h,4,1,g);T[nT].w=w;T[nT].h=h;T[nT].d=malloc(4*w*h);fread(T[nT].d,4,w*h,g);fclose(g);nT++;}
    else if(!strcmp(s,"p")){Prim*p=&P[nP++];fscanf(f,"%d%d%d%d%f%f%f%f%f%f%f",&p->type,&p->mat,&p->tex,&p->face,&p->bev,&p->c.x,&p->c.y,&p->c.z,&p->h.x,&p->h.y,&p->h.z);for(int i=0;i<9;i++)fscanf(f,"%f",&p->R[i]);bounds(p);}
    else if(!strcmp(s,"l")){Light*l=&Li[nLi++];fscanf(f,"%d%d%f%f%f%f%f%f%f%f%f%f%f%f%f%f%f%f%f%f",&l->type,&l->layer,&l->p.x,&l->p.y,&l->p.z,&l->u.x,&l->u.y,&l->u.z,&l->v.x,&l->v.y,&l->v.z,&l->r,&l->e,&l->lo.x,&l->lo.y,&l->lo.z,&l->hi.x,&l->hi.y,&l->hi.z,&l->area);
      if(l->type==L_DIR)l->n=norm(l->p);else if(l->type==L_RECT){v3 n=cross(l->u,l->v);l->area=4*sqrtf(dot(n,n));l->n=norm(n);}}
  }
  fclose(f);Id=malloc(sizeof(int)*nP);for(int i=0;i<nP;i++)Id[i]=i;N=malloc(sizeof(Node)*(nP*2+4));build(0,nP);
  int w=x1-x0,h=y1-y0,ch=nL*2+6;float*B=calloc((size_t)w*h*ch,4);double t0=omp_get_wtime();
  #pragma omp parallel for schedule(dynamic,4)
  for(int y=0;y<h;y++)for(int x=0;x<w;x++){float*px=B+((size_t)y*w+x)*ch;uint32_t seed=hs((uint32_t)((y+y0)*W+x+x0)*2654435761u+17);
    for(int s=0;s<spp;s++){float jx,jy,lx,ly;s2(s,seed,0,&jx,&jy);
      // tent filter for clean edges
      jx=jx<.5f?sqrtf(2*jx)-1:1-sqrtf(2-2*jx);jy=jy<.5f?sqrtf(2*jy)-1:1-sqrtf(2-2*jy);
      float u=(x+x0+.5f+jx*.85f)/W,q=1-(y+y0+.5f+jy*.85f)/H;v3 tg=add(O,add(mul(U,u),mul(Vv,q)));v3 e=Eye;if(lens>0){s2(s,seed,55,&lx,&ly);float r=lens*sqrtf(lx),a=6.2831853f*ly;e=add(e,add(mul(norm(U),r*cosf(a)),mul(norm(Vv),r*sinf(a))));}
      float out[MAXL]={0},emi[MAXL]={0},al,ab=0,dp=0;v3 n=V(0,0,0);int ob=0;sample(e,norm(sub(tg,e)),s,seed,out,emi,&ab,&n,&dp,&al,&ob);
      for(int l=0;l<nL;l++){px[l]+=out[l];px[nL+l]+=emi[l];}{float*g=px+2*nL;g[0]+=ab;g[1]+=n.x;g[2]+=n.y;g[3]+=n.z;g[4]+=dp;g[5]+=al;}}
    for(int i=0;i<ch;i++)px[i]/=spp;}
  fprintf(stderr,"%d prims, %d lights, %.1fs\n",nP,nLi,omp_get_wtime()-t0);
  f=fopen(v[2],"wb");int hd[3]={w,h,ch};fwrite(hd,4,3,f);fwrite(B,4,(size_t)w*h*ch,f);fclose(f);return 0;}
