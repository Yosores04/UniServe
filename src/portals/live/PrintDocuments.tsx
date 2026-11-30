import { useEffect,useState } from "react";
import { Capacitor } from "@capacitor/core";
import { apiRequest } from "../../lib/apiClient";
export type PrintOptions={ copies:number;paper:string;color:string;sides:string };
export const defaultPrint:PrintOptions={copies:1,paper:"A4",color:"Black and white",sides:"Single-sided"};
export const printPattern=/print|photocopy|xerox|binding/i;
export function encodeFile(file:File) {
  return new Promise<{name:string;data:string}>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve({name:file.name,data:String(reader.result).split(",")[1]});
    reader.onerror=()=>reject(new Error("Could not read "+file.name));
    reader.readAsDataURL(file);
  });
}
const size=(bytes:number)=>(bytes/1024).toFixed(1)+" KB";
export function PrintFields({files,onFiles,options,onOptions}:{files:File[];onFiles:(files:File[])=>void;options:PrintOptions;onOptions:(o:PrintOptions)=>void}) {
  const [error,setError]=useState("");
  const [limits,setLimits]=useState<{file:number;total:number}>();
  useEffect(()=>{apiRequest<{file:number;total:number}>("/api/print-limits").then(setLimits).catch(()=>setError("Upload limits unavailable. Reopen the basket to retry."));},[]);
  return <fieldset><legend>Printing documents</legend>
    <label>Add files<input type="file" multiple disabled={!limits} accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png" onChange={e=>{
      const next=[...files,...Array.from(e.target.files ?? [])];e.target.value="";
      if(!limits || next.length>8 || next.some(f=>!f.size || f.size>limits.file || !/\.(pdf|docx?|pptx?|jpe?g|png)$/i.test(f.name)) || next.reduce((s,f)=>s+f.size,0)>limits.total) {
        setError("Choose up to eight supported files within the displayed limits.");return;
      } setError("");onFiles(next);
    }}/></label>
    {limits && <small>{size(limits.file)} per file · {size(limits.total)} per order</small>}
    {files.map((f,i)=><div className="summary-line" key={i}><span>{f.name} ({size(f.size)})</span><button className="chip-button" type="button" onClick={()=>onFiles(files.filter((_,index)=>index!==i))}>Remove</button></div>)}
    {error && <p role="alert">{error}</p>}
    <div className="form-grid"><label>Copies<input required type="number" min={1} max={99} value={options.copies || ""} onChange={e=>onOptions({...options,copies:Number(e.target.value)})}/></label>
    {([["paper","Paper",["A4","Letter","Legal"]],["color","Color",["Black and white","Color"]],["sides","Sides",["Single-sided","Double-sided"]]] as const).map(([key,label,values])=><label key={key}>{label}<select value={options[key]} onChange={e=>onOptions({...options,[key]:e.target.value})}>{values.map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
  </fieldset>
}
export function PrintDownloads({orderId}:{orderId:string}) {
  const [files,setFiles]=useState<{id:string;name:string;size:number}[]>();
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  async function load(){
    setLoading(true);setError("");
    try{setFiles((await apiRequest<{documents:{id:string;name:string;size:number}[]}>("/api/print-orders/"+orderId+"/documents")).documents);}
    catch{setError("Documents unavailable or their retention period has ended.");}finally{setLoading(false);}
  }
  return <details onToggle={e=>{if(e.currentTarget.open && !files && !loading)void load();}}><summary>Printing documents</summary>
    {loading && <p role="status">Loading documents…</p>}{error && <p role="alert">{error}</p>}{files?.length===0 && <p>No documents attached.</p>}
    {files?.map(f=><button type="button" key={f.id} className="secondary-button" onClick={async()=>{
      const path="/api/print-orders/"+orderId+"/documents/"+f.id;
      try{
        let blob:Blob;
        if(Capacitor.getPlatform()==="android"){
          const {data}=await apiRequest<{data:string}>(path+"?encoding=base64");
          blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))]);
        }else{
          const resp=await fetch(path,{credentials:"include"});if(!resp.ok)throw new Error();blob=await resp.blob();
        }
        const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      }catch{setError("Download failed. Refresh and try again.");}
    }}>{f.name} · {size(f.size)}</button>)}</details>
}
