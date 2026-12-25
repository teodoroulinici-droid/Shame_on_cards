const fs=require('fs');const F=process.env.STORE;const r=()=>{try{return JSON.parse(fs.readFileSync(F))}catch{return{}}};
module.exports={default:{getItem:async k=>r()[k]??null,setItem:async(k,v)=>{const o=r();o[k]=v;fs.writeFileSync(F,JSON.stringify(o))},removeItem:async k=>{const o=r();delete o[k];fs.writeFileSync(F,JSON.stringify(o))}},__esModule:true};
