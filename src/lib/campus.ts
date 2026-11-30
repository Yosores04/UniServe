import { useEffect,useState } from "react";
import { apiRequest } from "./apiClient";
import type {CampusArea} from "../../server/src/modules/campusGeometry";
export {campusPoint,withinCampus} from "../../server/src/modules/campusGeometry";
let request:Promise<CampusArea>|undefined;
export function useCampus() {
  const [area,setArea]=useState<CampusArea>({ring:[],landmarks:[]});
  useEffect(()=>{
    let active=true;
    request ??= apiRequest<CampusArea>("/api/campus").catch(error=>{request=undefined;throw error;});
    request.then(value=>{if(active)setArea(value);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  return area;
}
