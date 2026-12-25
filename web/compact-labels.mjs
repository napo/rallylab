// Declutter in screen coordinates. If no free slot exists, leave details in the sidebar.
export function compactLabels(items,width,height,{gap=3}={}){
 const placed=[];
 for(const item of [...items].sort((a,b)=>Number(b.selected)-Number(a.selected))){
  if(item.x<0||item.x>width||item.y<0||item.y>height)continue;
  for(const dy of [-item.height-4,4,-2*item.height-8,item.height+8,-3*item.height-12]){
   const x=Math.max(0,Math.min(width-item.width,item.x)),y=Math.max(0,Math.min(height-item.height,item.y+dy)),box={...item,x,y};
   if(placed.some(p=>x<p.x+p.width+gap&&x+item.width+gap>p.x&&y<p.y+p.height+gap&&y+item.height+gap>p.y))continue;
   placed.push(box);break;
  }
 }
 return placed;
}
