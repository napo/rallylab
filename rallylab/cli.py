import argparse,json,subprocess,sys,shutil
from pathlib import Path
from .vision import video_info

def write(path,data):
    Path(path).write_text(json.dumps(data,indent=2,allow_nan=False),encoding='utf-8')

def parse_time(s):
    bits=str(s).split(':')
    try:
        if len(bits)>3:raise ValueError
        total=0.
        for bit in bits:total=total*60+float(bit)
        if total<0:raise ValueError
        return total
    except ValueError:raise argparse.ArgumentTypeError('Use seconds, mm:ss or hh:mm:ss')

def run(args):
    from .vision import detect,auto_calibration,require_weights
    from .geometry import calibrate
    from .tracking import assign_players,associate_ball,event_candidates
    from .physics import reconstruct_flights,positions
    from .audio import contact_candidates
    from .export import export_replay
    import numpy as np
    info=video_info(args.video);start=args.start;end=args.end if args.end is not None else info['duration']
    if not 0<=start<end<=info['duration']+.1:raise ValueError('Invalid selected video interval')
    out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True)
    raw=out/'detections.jsonl';calibration=None;warnings=[]
    if args.calibration:
        spec=json.loads(Path(args.calibration).read_text());calibration=calibrate(spec['pixels'],info['width'],info['height'],intrinsics=spec.get('K'))
        calibration['source']='supplied_correspondences'
    elif args.court_weights:
        calibration=auto_calibration(args.video,start,end,info,args.court_weights,args.device)
    else:warnings.append('No court model or calibration supplied: 2D detections only. No metric 3D replay is generated.')
    settings={'source':str(Path(args.video).resolve()),'start':start,'end':end,'fps':args.fps,'width':info['width'],'height':info['height'],'weights':args.weights,'ball_weights':args.ball_weights}
    settings_path=out/'detection-settings.json'
    if args.reuse_detections:
        if not raw.is_file() or not settings_path.is_file() or json.loads(settings_path.read_text())!=settings:
            raise ValueError('Cached detection settings differ or cache is incomplete')
    else:
        require_weights(args.weights)
        if args.ball_weights:require_weights(args.ball_weights)
        detect(args.video,start,end,info,args.weights,raw,args.fps,args.device,args.ball_weights,args.imgsz)
        write(settings_path,settings)
    frames=[json.loads(line) for line in raw.read_text().splitlines() if line.strip()]
    if not frames:raise ValueError('No video frames processed')
    audio=contact_candidates(args.video,start,end,info['has_audio']);write(out/'audio.json',audio)
    ball=associate_ball(frames,info['width'],info['height'])
    if calibration:
        players,tracks,assignments=assign_players(frames,calibration);flights=reconstruct_flights(ball,calibration,args.max_rmse)
        write(out/'calibration.json',calibration)
    else:
        players=[{'id':f'{p}{i}','team':'near' if p=='N' else 'far','role':'Posizione sconosciuta','number':None,'color':'#555e69'} for p in ('N','F') for i in range(1,7)]
        tracks={p['id']:[] for p in players};assignments=[];flights=[]
    events=event_candidates(flights,ball,assignments,audio)
    coverage=[]
    for f in assignments:
        if not f['assigned']:continue
        if not coverage or f['t']-coverage[-1][1]>.4:coverage.append([f['t'],f['t']])
        else:coverage[-1][1]=f['t']
    if not args.ball_weights:warnings.append('Ball uses yellow-motion baseline, not a trained volleyball detector.')
    warnings.extend(['Player IDs are provisional half-court slots, not verified identities; substitutions may reassign them.','The animated body poses are procedural; 2D pose keypoints are preserved in raw detections, not reconstructed in 3D.','Contact classification is heuristic. No automatic point winner is asserted.','Camera distortion is not calibrated; floor projection of airborne feet can be biased.'])
    counts=[f['counts'] for f in assignments]
    report={'source':info,'selected':[start,end],'status':'experimental_unvalidated','frames':len(frames),'ball_observations':len(ball),'ball_flights_fitted':len(flights),'complete_6v6_frames':sum(c['near']==6 and c['far']==6 for c in counts),'assignment_frames':len(counts),'calibration_available':bool(calibration),'camera_available':bool(calibration and calibration.get('camera')),'winner':None,'warnings':warnings}
    write(out/'report.json',report);write(out/'assignments.json',assignments)
    nodes=[]
    for f in flights:
        nodes.extend([{'t':f['t0'],'p':f['p0'],'type':'unverified_flight_start'},{'t':f['t1'],'p':positions(f['p0'],f['v0'],[f['t1']-f['t0']])[0].tolist(),'type':'unverified_flight_end'}])
    metadata={'source':Path(args.video).name,'sourceStart':start,'sourceEnd':end,'duration':end-start,'sourceFPS':info['fps'],'previewFPS':30,'hasAudio':info['has_audio'],'reconstructed':[0,end-start],'maxPlayerGap':.4,'gravity':9.81,'netHeight':2.24,'netHeightStatus':'assumed','calibration':'estimated' if calibration else 'unavailable','identityStatus':'unvalidated','evidenceSource':'automatic_candidate_unvalidated'}
    session={'schema':'rallylab/2','metadata':metadata,'segments':[{'start':0,'end':end-start,'file':'input.mp4'}],'players':players,'tracks':tracks,'events':events,'ballNodes':sorted(nodes,key=lambda n:n['t']),'ballFlights':flights,'ballImages':ball,'coverage':coverage,'report':report}
    write(out/'session.json',session)
    root=Path(__file__).resolve().parent.parent
    if (root/'web').exists():
        web=export_replay(root,session,args.video,start,end,out/'replay',not args.no_preview)
        print(f'Replay: {web}\npython3 -m http.server 8000 --directory "{web}"')
    review_script=root/'scripts/review-export.mjs'
    if review_script.exists() and shutil.which('node'):
        subprocess.run(['node',str(review_script),str(out/'session.json'),'--out',str(out/'revisione')],check=True)
    print(json.dumps(report,indent=2))

def main():
    p=argparse.ArgumentParser(description='Experimental local volleyball video analysis. Does not guarantee full automatic reconstruction.')
    sub=p.add_subparsers(dest='command',required=True)
    probe=sub.add_parser('probe',help='Inspect source video/audio metadata');probe.add_argument('video')
    serve=sub.add_parser('serve',help='Serve the included authored demonstration, not automatic analysis');serve.add_argument('--port',type=int,default=8000)
    r=sub.add_parser('run',help='Run video detection, calibration if available, cautious reconstruction and export')
    r.add_argument('video');r.add_argument('--start',type=parse_time,default=132.);r.add_argument('--end',type=parse_time,default=1694.);r.add_argument('--output',default='runs/match')
    r.add_argument('--weights',required=True,help='Local YOLO person/detect/pose checkpoint')
    r.add_argument('--ball-weights',help='Optional local ball checkpoint; otherwise yellow-motion baseline')
    group=r.add_mutually_exclusive_group();group.add_argument('--court-weights',help='Local trained 6/8-keypoint volleyball court checkpoint, not a human-pose model');group.add_argument('--calibration',help='Optional JSON with 6/8 ordered pixels and optional intrinsic K')
    r.add_argument('--device',default='cpu');r.add_argument('--fps',type=float,default=15);r.add_argument('--imgsz',type=int,default=1280);r.add_argument('--max-rmse',type=float,default=8);r.add_argument('--reuse-detections',action='store_true');r.add_argument('--no-preview',action='store_true')
    ex=sub.add_parser('review-export',help='Export evidence CSV/JSON and optional confirmed DVW using the OVS serializer')
    ex.add_argument('session');ex.add_argument('--review');ex.add_argument('--output',default='review-export');ex.add_argument('--dvw',action='store_true');ex.add_argument('--home',choices=['near','far']);ex.add_argument('--set',dest='set_number',type=int,choices=range(1,6))
    args=p.parse_args()
    try:
        if args.command=='probe':print(json.dumps(video_info(args.video),indent=2))
        elif args.command=='serve':subprocess.run([sys.executable,'-m','http.server',str(args.port),'--bind','127.0.0.1','--directory',str(Path(__file__).resolve().parent.parent/'web')],check=True)
        elif args.command=='review-export':
            script=Path(__file__).resolve().parent.parent/'scripts/review-export.mjs'
            command=['node',str(script),args.session,'--out',args.output]
            if args.review:command+=['--review',args.review]
            if args.dvw:command+=['--dvw']
            if args.home:command+=['--home',args.home]
            if args.set_number:command+=['--set',str(args.set_number)]
            subprocess.run(command,check=True)
        else:
            if args.fps<=0 or args.fps>60:raise ValueError('Analysis fps must be in (0,60]')
            run(args)
    except (ValueError,RuntimeError,FileNotFoundError,subprocess.CalledProcessError,ImportError) as e:
        print(f'Error: {e}',file=sys.stderr);return 1
    return 0

if __name__=='__main__':raise SystemExit(main())
