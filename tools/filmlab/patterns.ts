import type {MeshStandardMaterial,SkinnedMesh} from 'three/webgpu';
import type {Patterns} from './cut';
import type {Figure} from './figure';

export function cloth(f:Figure) {
  const {bones,boneInverses}=(f.meshes[0] as SkinnedMesh).skeleton;
  const meshes=f.meshes.map(m=>{
    const original=(m.userData.original??m.material) as MeshStandardMaterial;
    const image=original.map?.image as {plain?:unknown}|undefined;
    const {index,attributes}=m.geometry;
    const data=Object.entries(attributes).filter(([k])=>['position','skinIndex','skinWeight','color','uv','_surface','_loose','_rest'].includes(k)).map(([key,a])=>({key,array:a.array,size:a.itemSize}));
    return {name:m.name,visible:m.visible,color:original.color,material:original.name,plain:image?.plain,index:index!.array,data};
  });
  return {bones:bones.map(b=>({name:b.name,parent:bones.indexOf(b.parent as never)})),inverse:boneInverses.map(m=>m.elements),meshes};
}
export type Fabric=ReturnType<typeof cloth>;
export type SetOfCuts=Record<string,Patterns>;
export async function partition(f:Figure,fly:boolean,limbs:string[]):Promise<SetOfCuts|undefined>{
  if(typeof Worker==='undefined')return;
  let worker:Worker|undefined;
  try {
    const thread=worker=new Worker(new URL('./patterns.worker.ts',import.meta.url),{type:'module'});
    return await new Promise<SetOfCuts>((resolve,reject)=>{
      thread.onmessage=e=>resolve(e.data);
      thread.onerror=reject;
      thread.onmessageerror=reject;
      thread.postMessage({input:cloth(f),fly,limbs});
    });
  }catch(e){console.warn('Cut preparation on page',e);return;}
  finally{worker?.terminate();}
}
