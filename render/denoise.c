// Edge-aware blur (a-trous) guided by surface, distance and normal. Light is divided by the surface tone first, so detail stays.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
int main(int c,char**v){FILE*f=fopen(v[1],"rb");int hd[3];fread(hd,4,3,f);int w=hd[0],h=hd[1],ch=hd[2],L=(ch-6)/2;size_t n=(size_t)w*h;float*B=malloc(n*ch*4);fread(B,4,n*ch,f);fclose(f);int it=atoi(v[3]);float sl=atof(v[4]);
  float*G=malloc(n*6*4);for(size_t i=0;i<n;i++){float*g=B+i*ch+2*L,a=g[5];G[i*6]=g[0]/(a+1e-4f);for(int k=1;k<4;k++)G[i*6+k]=g[k]/(a+1e-4f);G[i*6+4]=g[4]/(a+1e-4f);G[i*6+5]=a;}
  static const float K[3]={.375f,.25f,.0625f};
  #pragma omp parallel for schedule(dynamic,1)
  for(int l=0;l<L;l++){float*A=malloc(n*4),*C=malloc(n*4),*E=malloc(n*4);for(size_t i=0;i<n;i++){A[i]=B[i*ch+l]/(G[i*6]*G[i*6+5]+.02f);}
    for(int k=0;k<it;k++){int s=1<<k;
      // local noise estimate
      for(int y=0;y<h;y++)for(int x=0;x<w;x++){float m=0,q=0;int cn=0;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){int X=x+i*s,Y=y+j*s;if(X<0||Y<0||X>=w||Y>=h)continue;float a=A[(size_t)Y*w+X];m+=a;q+=a*a;cn++;}m/=cn;E[(size_t)y*w+x]=sqrtf(fmaxf(0,q/cn-m*m))+.01f*m+1e-5f;}
      for(int y=0;y<h;y++)for(int x=0;x<w;x++){size_t p=(size_t)y*w+x;float*g=G+p*6;if(g[5]<.01f){C[p]=A[p];continue;}float sm=0,wt=0,a0=A[p],e=sl*E[p]*(k?1.f/k:1.f);
        for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){int X=x+i*s,Y=y+j*s;if(X<0||Y<0||X>=w||Y>=h)continue;size_t q=(size_t)Y*w+X;float*u=G+q*6;if(u[5]<.01f)continue;
          float nd=g[1]*u[1]+g[2]*u[2]+g[3]*u[3];if(nd<=.3f)continue;float dz=fabsf(g[4]-u[4])/(.004f*g[4]*s*.5f+.0015f*g[4]),da=fabsf(g[0]-u[0])*9,dl=fabsf(A[q]-a0)/e;
          float W=K[abs(i)]*K[abs(j)]*powf(nd,48)*expf(-dz-da-dl);sm+=W*A[q];wt+=W;}
        C[p]=wt>0?sm/wt:a0;}
      float*t=A;A=C;C=t;}
    for(size_t i=0;i<n;i++)B[i*ch+l]=A[i]*(G[i*6]*G[i*6+5]+.02f)+B[i*ch+L+l];free(A);free(C);free(E);}
  f=fopen(v[2],"wb");fwrite(hd,4,3,f);fwrite(B,4,n*ch,f);fclose(f);return 0;}
