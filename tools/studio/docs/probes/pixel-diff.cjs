const {PNG}=require('pngjs'),fs=require('fs');
const a=PNG.sync.read(fs.readFileSync(process.argv[2])),b=PNG.sync.read(fs.readFileSync(process.argv[3]));
let n=0,max=0,sum=0;for(let i=0;i<a.data.length;i+=4){let d=0;for(let c=0;c<3;c++)d=Math.max(d,Math.abs(a.data[i+c]-b.data[i+c]));if(d>8)n++;max=Math.max(max,d);sum+=d;}
const px=a.data.length/4;console.log(JSON.stringify({pixels:px,changedOver8:n,pct:+(100*n/px).toFixed(3),maxDelta:max,meanDelta:+(sum/px).toFixed(3)}));
