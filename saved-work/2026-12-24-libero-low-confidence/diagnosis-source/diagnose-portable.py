import json,subprocess,hashlib
from pathlib import Path
import numpy as np
import onnxruntime as ort
import argparse
parser=argparse.ArgumentParser()
parser.add_argument('--project',type=Path,default=Path.cwd())
parser.add_argument('--output',type=Path,required=True)
args=parser.parse_args()
ROOT=args.project.resolve()
OUT=args.output.resolve()
OUT.mkdir(parents=True,exist_ok=False)
model=ROOT/'models/yolov8n.onnx';video=ROOT/'web/examples/clip-132-134.mp4'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(model)=='fa2c856b0effedce4f49fffd121f438247a64c8f633bf0e6d5e5960e869ccc5a'
assert sha(video)=='d6119f0032e27a548c89d69bb7d8c1ceabec5efdeac785ff7b3207f5e5d1f835'
command=['ffmpeg','-nostdin','-v','error','-noautorotate','-ss','0','-i',str(video),'-t','2','-map','0:v:0','-an','-sn','-vf','fps=3:start_time=0,scale=640:360','-pix_fmt','rgb24','-f','rawvideo','pipe:1']
raw=subprocess.check_output(command);images=np.frombuffer(raw,np.uint8).reshape(-1,360,640,3)
options=ort.SessionOptions();options.intra_op_num_threads=2;options.inter_op_num_threads=1
session=ort.InferenceSession(str(model),sess_options=options,providers=['CPUExecutionProvider'])
def iou(a,b):
 lt=np.maximum(a[:2],b[:2]);rb=np.minimum(a[2:],b[2:]);v=np.maximum(0,rb-lt);inter=v[0]*v[1];aa=np.prod(np.maximum(0,a[2:]-a[:2]));bb=np.prod(np.maximum(0,b[2:]-b[:2]));return float(inter/(aa+bb-inter)) if aa+bb>inter else 0.
def filter_boxes(y,threshold):
 best=y[4:].argmax(0);score=y[4:].max(0);n=y.shape[1]
 b=np.stack([y[0]-y[2]/2,y[1]-y[3]/2,y[0]+y[2]/2,y[1]+y[3]/2],1)
 b=(b-np.array([0,60,0,60],np.float32))/np.array([640,360,640,360],np.float32);b=np.clip(b,0,1)
 eligible=[int(i) for i in np.where(np.isin(best,[0,32])&(score>=np.float32(threshold))&(score<=1)&np.isfinite(b).all(1)&(b[:,2]>b[:,0])&(b[:,3]>b[:,1]))[0]]
 eligible.sort(key=lambda i:float(score[i]),reverse=True);kept=[];suppressed={}
 for i in eligible:
  blocker=next((k for k in kept if best[k]==best[i] and iou(b[i],b[k])>=.45),None)
  if blocker is None:kept.append(i)
  else:suppressed[i]=blocker
 return b,best,score,kept,suppressed
reports=[]
for fi,im in enumerate(images):
 tensor=np.full((1,3,480,640),np.float32(114)/np.float32(255),np.float32)
 tensor[0,:,60:420,:]=im.transpose(2,0,1).astype(np.float32)/np.float32(255)
 y=session.run(None,{session.get_inputs()[0].name:tensor})[0][0]
 b,cl,s,kept,suppressed=filter_boxes(y,.3)
 person=y[4];pixel=b*np.array([960,540,960,540],np.float32);centers=(pixel[:,:2]+pixel[:,2:])/2
 nearby=np.where((centers[:,0]>=600)&(centers[:,0]<=670)&(centers[:,1]>=260)&(centers[:,1]<=330))[0]
 nearby=sorted(nearby,key=lambda k:float(person[k]),reverse=True)[:8]
 report={'frame':fi,'clip_t':fi/3,'person_count':sum(int(cl[k]==0) for k in kept),'nearby_candidates':[]}
 for k in nearby:
  report['nearby_candidates'].append({'anchor':int(k),'person_score':float(person[k]),'best_class':int(cl[k]),'best_class_score':float(s[k]),'bbox_pixels':[round(float(v),3) for v in pixel[k]],'passes_0_3_person':bool(cl[k]==0 and person[k]>=np.float32(.3)),'kept_0_3':k in kept,'suppressed_by_anchor':suppressed.get(int(k))})
 if fi==4:
  np.savez_compressed(OUT/'frame-04-raw.npz',output=y,input=tensor)
  report['threshold_probes']=[]
  for th in [.3,.25,.2,.15,.1,.05]:
   _,_,_,ks,sp=filter_boxes(y,th)
   report['threshold_probes'].append({'threshold':th,'person_count':sum(int(cl[k]==0) for k in ks),'nearby_kept':[{'anchor':int(k),'person_score':float(person[k]),'bbox_pixels':[round(float(v),3) for v in pixel[k]]} for k in ks if cl[k]==0 and k in nearby]})
 reports.append(report)
result={'schema':'rallylab-libero-raw-diagnostic/1','runtime':ort.__version__,'provider':'CPUExecutionProvider','application_runtime':'tract Rust; this is a separate ONNX Runtime diagnostic, not a Rust execution','model_sha256':sha(model),'video_sha256':sha(video),'numpy':np.__version__,'decoder':subprocess.check_output(['ffmpeg','-version'],text=True).splitlines()[0],'command':command,'candidate_search_region':'bbox center x=600..670, y=260..330 pixels; location-only diagnostic, not ground truth or identity recognition','observed_person_counts':[r['person_count'] for r in reports],'expected_comparison_counts':[9,9,9,7,5,7],'frames':reports,'warning':'Any lower threshold is a diagnostic only, not a recommended deployment change. Nearby boxes may belong to another overlapping athlete.'}
(OUT/'diagnostic.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
print('COUNTS',result['observed_person_counts'])
print(json.dumps(reports[4],indent=2))
