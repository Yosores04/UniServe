import { useState } from "react";
import { Capacitor } from "@capacitor/core";

export function Thumbnail({id,name}:{id?:string|null;name:string}) {
  const [failed,setFailed]=useState<string>();
  const base = Capacitor.getPlatform()==="android" ? import.meta.env.VITE_MOBILE_API_ORIGIN : "";
  return id && id!==failed ? <img className="item-thumbnail" width="44" height="44" loading="lazy" alt="" src={base+"/api/thumbnails/"+id} onError={()=>setFailed(id)}/> :
    <span className="item-thumbnail thumb-placeholder" aria-hidden="true">{name.trim().slice(0,2).toUpperCase()}</span>;
}
async function shrink(file:File) {
  if(file.size>5*1024*1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG or WebP under 5 MB.");
  const image=await createImageBitmap(file);
  try {
    const scale=Math.min(1,160/Math.max(image.width,image.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.width*scale)); canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext("2d"); if(!ctx) throw new Error("Image conversion unavailable.");
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/webp",0.82);
  } finally {image.close();}
}
export function ImageField({label,id,value,onChange}:{label:string;id?:string|null;value?:string|null;onChange:(s:string|null)=>void}) {
  const [error,setError]=useState("");
  const [reading,setReading]=useState(false);
  return <div className="image-field"><label>{label}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={reading} onChange={async e=>{
    const file=e.target.files?.[0];e.target.value="";if(!file)return;
    setError(""); setReading(true);
    try{onChange(await shrink(file));} catch(err){setError(err instanceof Error ? err.message : "Unable to read the image.");}finally{setReading(false);}
  }}/></label>{reading && <p role="status">Reading image…</p>}
  {value ? <img className="item-thumbnail" src={value} width={44} height={44} alt="Selected image"/> : <Thumbnail name={label} id={value===null ? null : id}/>}
  {(value || (value!==null && id)) && <button type="button" className="chip-button" onClick={()=>onChange(null)}>Remove image</button>}
  {error && <p role="alert">{error}</p>}</div>
}
