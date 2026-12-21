// Generate linear Radiance environments and sRGB previews from the same analytic sky.
// Run with Node and sharp installed. No network or runtime dependencies in the editor.
const sharp=require("sharp"), fs=require("node:fs"), path=require("node:path");
const width=2048,height=width/2, PI=Math.PI, {sin,cos,exp,min,max,floor}=Math;
const target=path.resolve(__dirname,"../assets");
const previews=path.resolve(__dirname,"../../vectoplan-cad/static/cad/landscape");
let seed=13491;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const grid=Float32Array.from({length:65536},random);
const sample=(x,y)=>grid[(x&255)+256*(y&255)];
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=t=>max(0,min(1,t));
const smooth=t=>t*t*(3-2*t);
function noise(x,y){
  const i=floor(x),j=floor(y),u=smooth(x-i),v=smooth(y-j);
  return mix(mix(sample(i,j),sample(i+1,j),u),mix(sample(i,j+1),sample(i+1,j+1),u),v);
}
function clouds(x,y){
  let sum=0,w=.48;
  for(let i=0;i<7;i++){
    sum+=w*noise(x,y);
    [x,y]=[1.78*x-1.08*y,1.08*x+1.78*y];w*=.52;
  }
  return sum;
}
const skies={
  dawn:[[.155,.32,.72],[1.16,.60,.28],[3.1,1.59,.48],[.54,.34,.33],6],
  twilight:[[.022,.056,.165],[.38,.26,.26],[.66,.25,.075],[.052,.078,.147],-3],
  night:[[.002,.005,.021],[.033,.068,.142],[.048,.084,.162],[.009,.019,.04],26]
};
function radiance(data){
  const head=Buffer.from("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y "+height+" +X "+width+"\n");
  const result=Buffer.alloc(head.length+height*(4+4*(width+Math.ceil(width/128))));
  head.copy(result);
  let p=head.length;
  const row=Buffer.alloc(width*4);
  for(let y=0;y<height;y++){
    result[p++]=2;result[p++]=2;result[p++]=width>>8;result[p++]=width&255;
    for(let x=0;x<width;x++){
      const i=3*(y*width+x);
      const e=floor(Math.log2(max(data[i],data[i+1],data[i+2],1e-10)))+1;
      for(let j=0;j<3;j++)row[x+j*width]=data[i+j]*2**(8-e);
      row[x+3*width]=128+e;
    }
    for(let i=0;i<row.length;i+=128){
      result[p++]=128;row.copy(result,p,i,i+128);p+=128;
    }
  }
  return result;
}
async function build(name,[top,horizon,sun,shadow,degrees]){
  const points=[];
  const night=name==="night",angle=degrees*PI/180,sky=new Float32Array(width*height*3);
  for(let y=0;y<height;y++){
    const alt=PI*(.5-(y+.5)/height),h=sin(alt),r=cos(alt);
    for(let x=0;x<width;x++){
      const a=PI*((x+.5)/width*2-1),u=cos(a)*r,v=sin(a)*r;
      const d=max(0,1-(u*cos(angle)+h*sin(angle)));
      const glow=exp(-d*3.8)*.72+exp(-d*56)*.45;
      const disc=night?9*clamp((.000126-d)*25000):17*exp(-d*56000);
      const dist=3.1/(max(h,0)+.07);
      const f=clouds(u*dist,v*dist*1.35);
      const cover=smooth(clamp((f-.44)*4.7))*smooth(clamp(h*7))*(night?.52:.9);
      const edge=exp(-((f-.51)**2)*130);
      const star=night&&h>.065&&random()<.0035*r?random()**6*.36:0;
      for(let k=0;k<3;k++){
        const air=mix(top[k],horizon[k],exp(-max(0,h)*5.6));
        const bright=air+sun[k]*glow+disc*(night?[.53,.71,1][k]:sun[k]);
        const cloud=shadow[k]*(1.5-f)+edge*(air*.27+sun[k]*glow*.52);
        sky[3*(x+width*y)+k]=mix(bright,cloud,cover)*(.22+.78*exp(min(h,0)*5));
        if(star)points.push([3*(x+width*y)+k,star*(1-cover)]);
      }
    }
  }
  fs.writeFileSync(path.join(target,name+".hdr"),radiance(sky));
  for(const [i,s] of points)sky[i]+=s;
  const rgb=Buffer.from(sky.map(n=>255*(n/(n+.78))**(1/2.2)));
  await sharp(rgb,{raw:{width,height,channels:3}}).jpeg({quality:94}).toFile(path.join(previews,name+".jpg"));
}
(async()=>{for(const entry of Object.entries(skies))await build(...entry)})().catch(err=>{console.error(err);process.exitCode=1});
