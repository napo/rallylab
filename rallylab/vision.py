"""Optional YOLO/ByteTrack adapters. Local weights only; no implicit downloads."""
from pathlib import Path
import json, subprocess, numpy as np

def require_weights(path):
    p=Path(path).expanduser().resolve()
    if not p.is_file():raise ValueError(f'Model weights not found: {p}. Supply an explicitly downloaded checkpoint.')
    return str(p)

def video_info(path):
    p=subprocess.run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(path)],check=True,capture_output=True,text=True)
    raw=json.loads(p.stdout);v=next(s for s in raw['streams'] if s['codec_type']=='video')
    num,den=map(float,v['avg_frame_rate'].split('/'))
    return {'width':int(v['width']),'height':int(v['height']),'fps':num/max(den,1),
            'duration':float(raw['format']['duration']),'has_audio':any(s['codec_type']=='audio' for s in raw['streams'])}

def frames(path,start,end,fps,width,height):
    """Resample deterministically; frame selection is quantized to decoder/filter timing."""
    command=['ffmpeg','-v','error','-ss',str(start),'-i',str(path),'-t',str(end-start),'-vf',f'fps={fps}', '-pix_fmt','bgr24','-f','rawvideo','pipe:1']
    proc=subprocess.Popen(command,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    size=width*height*3;index=0
    try:
        while True:
            data=bytearray()
            while len(data)<size:
                chunk=proc.stdout.read(size-len(data))
                if not chunk:break
                data.extend(chunk)
            if not data:break
            if len(data)!=size:raise RuntimeError('Truncated decoded video frame')
            yield index/fps,np.frombuffer(data,dtype=np.uint8).reshape(height,width,3)
            index+=1
        if proc.wait()!=0:raise RuntimeError('FFmpeg decoding failed')
    finally:
        if proc.poll() is None:proc.terminate();proc.wait()
        proc.stdout.close()

def auto_calibration(video,start,end,info,weights,device='cpu'):
    """A COURT keypoint checkpoint is required; a generic human-pose checkpoint is rejected."""
    from ultralytics import YOLO
    from .geometry import calibrate
    import cv2
    model=YOLO(require_weights(weights));samples=[]
    cap=cv2.VideoCapture(str(video))
    try:
        for t in np.linspace(start,min(end,start+10),7):
            cap.set(cv2.CAP_PROP_POS_MSEC,float(t*1000));ok,frame=cap.read()
            if not ok:continue
            result=model.predict(frame,device=device,verbose=False)[0]
            if result.keypoints is None or not len(result.keypoints.xy):continue
            kp=result.keypoints.xy.cpu().numpy();conf=result.keypoints.conf
            if kp.shape[1] not in (6,8):raise ValueError('Court checkpoint must output 6 court keypoints or 8 with net top, in documented order')
            scores=conf.cpu().numpy() if conf is not None else np.ones(kp.shape[:2])
            k=int(np.argmax(scores.min(1)))
            if scores[k].min()>.5:samples.append(kp[k])
    finally:cap.release()
    if len(samples)<3:raise ValueError('Insufficient consistent court detections: refusing automatic metric calibration')
    points=np.median(samples,axis=0);jitter=float(np.median(np.linalg.norm(np.asarray(samples)-points,axis=2)))
    if jitter>info['width']*.01:raise ValueError('Court landmarks unstable or camera moving')
    out=calibrate(points,info['width'],info['height']);out.update(source='automatic_court_keypoint_model',keypoints=points.tolist(),temporal_jitter_pixels=jitter)
    return out

class MotionBall:
    """Yellow-ball motion baseline for fixed cameras; can miss white balls and fast blur."""
    def __init__(self):self.previous=None
    def candidates(self,frame):
        import cv2
        hsv=cv2.cvtColor(frame,cv2.COLOR_BGR2HSV);gray=cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY)
        mask=cv2.inRange(hsv,np.array([15,80,95]),np.array([42,255,255]))
        if self.previous is not None:
            motion=cv2.absdiff(gray,self.previous);mask[motion<14]=0
        else:mask[:]=0
        self.previous=gray
        count,_,stats,centers=cv2.connectedComponentsWithStats(mask,8);h,w=gray.shape;out=[]
        for i in range(1,count):
            x,y,bw,bh,area=stats[i]
            if area<3 or area>w*h*.0005 or bw<1 or bh<1 or not .25<bw/bh<4:continue
            score=float(min(.65,.2+area/(bw*bh)*.4))
            out.append({'x':float(centers[i,0]),'y':float(centers[i,1]),'score':score,'status':'uncertain','source':'yellow_motion_baseline'})
        return sorted(out,key=lambda p:-p['score'])[:20]

def detect(video,start,end,info,weights,output,fps=15,device='cpu',ball_weights=None,imgsz=1280):
    """Output boxes, tracker IDs and optional 2D joints. IDs are not jersey identities."""
    from ultralytics import YOLO
    person_model=YOLO(require_weights(weights))
    ball_model=YOLO(require_weights(ball_weights)) if ball_weights else None
    motion=MotionBall()
    # Person class name avoids assuming every model is COCO.
    person_classes=[int(k) for k,v in person_model.names.items() if v.lower() in ('person','player','athlete')]
    if not person_classes:raise ValueError('Person/pose checkpoint has no person/player/athlete class')
    ball_classes=[]
    if ball_model:
        ball_classes=[int(k) for k,v in ball_model.names.items() if v.lower() in ('ball','sports ball','volleyball')]
        if not ball_classes:raise ValueError('Ball checkpoint has no ball/sports ball/volleyball class')
    import cv2
    with Path(output).open('w',encoding='utf-8') as out:
        for index,(t,frame) in enumerate(frames(video,start,end,fps,info['width'],info['height'])):
            r=person_model.track(frame,persist=True,tracker='bytetrack.yaml',classes=person_classes,conf=.18,imgsz=imgsz,device=device,verbose=False)[0]
            people=[]
            if r.boxes is not None:
                boxes=r.boxes.xyxy.cpu().numpy();scores=r.boxes.conf.cpu().numpy();ids=r.boxes.id.cpu().numpy().astype(int) if r.boxes.id is not None else np.full(len(boxes),-1)
                kp=r.keypoints.xy.cpu().numpy() if r.keypoints is not None else None
                kc=r.keypoints.conf.cpu().numpy() if r.keypoints is not None and r.keypoints.conf is not None else None
                for i,(box,score,tid) in enumerate(zip(boxes,scores,ids)):
                    x1,y1,x2,y2=box;foot=[float((x1+x2)/2),float(y2)];foot_status='bbox_bottom_estimate'
                    if kp is not None and len(kp[i])>=17 and kc is not None:
                        ankles=[kp[i,j] for j in (15,16) if kc[i,j]>.5]
                        if ankles:foot=np.mean(ankles,axis=0).tolist();foot_status='ankle_projection_estimate'
                    xa,xb=np.clip([int(x1+.2*(x2-x1)),int(x2-.2*(x2-x1))],0,info['width']);ya,yb=np.clip([int(y1+.15*(y2-y1)),int(y1+.5*(y2-y1))],0,info['height'])
                    crop=frame[ya:yb,xa:xb];color=np.median(crop.reshape(-1,3),axis=0).tolist() if crop.size else [80,80,80]
                    person={'tracker_id':int(tid) if tid>=0 else None,'bbox':box.tolist(),'score':float(score),'foot':foot,'foot_status':foot_status,'jersey_bgr':color}
                    if kp is not None:person['keypoints2d']=kp[i].tolist();person['keypoint_scores']=kc[i].tolist() if kc is not None else None
                    people.append(person)
            if ball_model:
                br=ball_model.predict(frame,classes=ball_classes,conf=.08,imgsz=imgsz,device=device,verbose=False)[0]
                balls=[]
                if br.boxes is not None:
                    for box,score in zip(br.boxes.xyxy.cpu().numpy(),br.boxes.conf.cpu().numpy()):
                        balls.append({'x':float((box[0]+box[2])/2),'y':float((box[1]+box[3])/2),'score':float(score),'status':'estimated','source':'ball_detector'})
            else:balls=motion.candidates(frame)
            out.write(json.dumps({'t':t,'source_t':start+t,'people':people,'ball_candidates':balls},allow_nan=False)+'\n')
            if index%150==0:out.flush();print(f'Analysed {t:.1f} / {end-start:.1f} s',flush=True)
