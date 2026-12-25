"""Isolated three-way Rust CPU experiment; never changes the application engine.

prepare snapshots the existing engine and adds explicit ROI decoding/mapping.
measure uses fresh release processes (one warmup, three timed runs per setup).
render uses only saved detections. See the experiment README for limitations.
"""
import argparse
import difflib
import hashlib
import json
import os
from pathlib import Path
import platform
import statistics
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'saved-work/2026-12-24-cpu-crop'
OLD = ROOT / 'saved-work/2026-12-24-cpu-detector'
VIDEO = ROOT / 'web/examples/clip-132-134.mp4'
ROI = [160, 160, 800, 380]  # x, y, width, height; chosen before crop inference.
CONFIGS = {
    'baseline': (ROOT/'models/yolov8n.onnx', None),
    '960': (OLD/'models/static-960/yolov8n.onnx', None),
    'ritaglio': (ROOT/'models/yolov8n.onnx', ROI),
}
LABELS = {'baseline': 'Baseline 640×480 · immagine intera',
          '960': 'Sperimentale 960×544 · immagine intera',
          'ritaglio': 'Ritaglio → 640×480 · bordo arancio = area analizzata'}
ENGINE_SHA = 'e6520ec2922af5f09bc1b84cf0764ce865bc918effdf60014a12abbbb720ec91'


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')


def read(path):
    return json.loads(path.read_text())


def command(args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()


def prepare():
    original = (ROOT/'engine/src/lib.rs').read_text()
    assert sha(ROOT/'engine/src/lib.rs') == ENGINE_SHA, 'Review source changes before resnapshotting'
    source = original
    def replace_once(old, new):
        nonlocal source
        assert source.count(old) == 1, old[:100]
        source = source.replace(old,new)
    replace_once(
        'pub fn run(req:&Request,cancel:&AtomicBool,mut progress:impl FnMut(Progress))->Result<Analysis>{',
        'pub fn run(req:&Request,cancel:&AtomicBool,progress:impl FnMut(Progress))->Result<Analysis>{run_region(req,None,cancel,progress)}\n'
        'pub fn run_region(req:&Request,region:Option<[usize;4]>,cancel:&AtomicBool,mut progress:impl FnMut(Progress))->Result<Analysis>{')
    replace_once(' if width==0||height==0 {bail!("Invalid video dimensions");}',
                 ' if width==0||height==0 {bail!("Invalid video dimensions");}\n'
                 ' let [crop_x,crop_y,crop_w,crop_h]=validate_region(region,width,height)?;')
    replace_once('let scale=(w as f64/width as f64).min(h as f64/height as f64);let rw=(width as f64*scale).round().clamp(1.,w as f64) as usize;let rh=(height as f64*scale).round().clamp(1.,h as f64) as usize;',
                 'let scale=(w as f64/crop_w as f64).min(h as f64/crop_h as f64);let rw=(crop_w as f64*scale).round().clamp(1.,w as f64) as usize;let rh=(crop_h as f64*scale).round().clamp(1.,h as f64) as usize;')
    replace_once('let filter=format!("fps={}:start_time=0,scale={rw}:{rh}",req.fps);',
                 'let filter=if region.is_some(){format!("fps={}:start_time=0,crop={crop_w}:{crop_h}:{crop_x}:{crop_y}:exact=1,scale={rw}:{rh}",req.fps)}else{format!("fps={}:start_time=0,scale={rw}:{rh}",req.fps)};')
    replace_once('tracker.update(t,&mut detections);frames.push(Frame{t,detections});',
                 'if region.is_some(){for d in &mut detections {d.bbox=map_region(d.bbox,[crop_x,crop_y,crop_w,crop_h],width,height);}}\n'
                 '  tracker.update(t,&mut detections);frames.push(Frame{t,detections});')
    replace_once('"preprocess":"RGB float32 NCHW /255; centered letterbox padding 114; integer rounding"',
                 '"preprocess":"RGB float32 NCHW /255; centered letterbox padding 114; integer rounding",'
                 '"experimental_roi":{"xywh":[crop_x,crop_y,crop_w,crop_h],"enabled":region.is_some(),'
                 '"outside_region":"NOT ANALYZED when enabled; no absence claim",'
                 '"output_coordinates":"normalized to original full frame",'
                 '"crop_before_resize":true,"decoded_scaled_size":[rw,rh]},'
                 '"parent_engine_source_sha256":"'+ENGINE_SHA+'"')
    source += '''
// Isolated experiment: original-frame coordinates; no homography/calibration.
fn validate_region(region:Option<[usize;4]>,width:usize,height:usize)->Result<[usize;4]>{
 let roi=region.unwrap_or([0,0,width,height]);let [x,y,w,h]=roi;
 if w==0||h==0||x.checked_add(w).is_none_or(|r|r>width)||y.checked_add(h).is_none_or(|b|b>height){bail!("ROI outside the decoded original image");}Ok(roi)
}
fn map_region(b:[f32;4],roi:[usize;4],width:usize,height:usize)->[f32;4]{
 let [x,y,w,h]=roi;[(x as f32+b[0]*w as f32)/width as f32,(y as f32+b[1]*h as f32)/height as f32,(x as f32+b[2]*w as f32)/width as f32,(y as f32+b[3]*h as f32)/height as f32]
}
#[cfg(test)]mod roi_tests{
 use super::*;
 #[test]fn maps_crop_corners_and_known_box_to_original(){
  let r=[160,160,800,380];
  let a=map_region([0.,0.,1.,1.],r,960,540);
  let expected=[160./960.,160./540.,1.,1.];
  for i in 0..4{assert!((a[i]-expected[i]).abs()<1e-6);}
  let b=map_region([0.25,0.25,0.75,0.75],r,960,540);
  let expected=[360./960.,255./540.,760./960.,445./540.];
  for i in 0..4{assert!((b[i]-expected[i]).abs()<1e-6);}
 }
 #[test]fn validates_coverage_including_image_edges_and_rejects_overflow(){
  assert_eq!(validate_region(None,960,540).unwrap(),[0,0,960,540]);
  assert!(validate_region(Some([160,160,800,380]),960,540).is_ok());
  for r in [[160,160,801,380],[0,0,0,10],[0,0,10,0],[usize::MAX,0,10,10]]{assert!(validate_region(Some(r),960,540).is_err());}
 }
}
'''
    native=OUT/'native'
    (native/'src').mkdir(parents=True,exist_ok=True)
    (native/'src/lib.rs').write_text(source)
    (OUT/'native-changes.patch').write_text(''.join(difflib.unified_diff(original.splitlines(True),source.splitlines(True),fromfile='engine/src/lib.rs (unchanged original)',tofile='experiment native/src/lib.rs')))
    cargo=(ROOT/'engine/Cargo.toml').read_text().replace('name = "rallylab-engine"','name = "rallylab-cpu-crop-probe"').replace('default-run = "rallylab-engine"','default-run = "rallylab-cpu-crop-probe"')
    (native/'Cargo.toml').write_text(cargo)
    # Keep every dependency version/checksum identical to the existing lock.
    (native/'Cargo.lock').write_text((ROOT/'engine/Cargo.lock').read_text().replace('name = "rallylab-engine"','name = "rallylab-cpu-crop-probe"'))
    (native/'src/main.rs').write_text('''use anyhow::{bail,Result};use rallylab_cpu_crop_probe::{run_region,Request};use std::{path::PathBuf,sync::atomic::AtomicBool};
fn main()->Result<()>{let a:Vec<String>=std::env::args().skip(1).collect();if a.len()!=6&&a.len()!=10{bail!("VIDEO MODEL START END FPS OUTPUT [X Y W H]");}let req=Request{video:PathBuf::from(&a[0]),model:PathBuf::from(&a[1]),start:a[2].parse()?,end:a[3].parse()?,fps:a[4].parse()?,confidence:0.3};let roi=if a.len()==10{Some([a[6].parse()?,a[7].parse()?,a[8].parse()?,a[9].parse()?])}else{None};let out=PathBuf::from(&a[5]);if out.exists(){bail!("Output already exists");}let result=run_region(&req,roi,&AtomicBool::new(false),|p|eprintln!("{} frames {:.3}s",p.frames,p.t))?;let file=std::fs::OpenOptions::new().write(true).create_new(true).open(out)?;serde_json::to_writer_pretty(file,&result)?;Ok(())}
''')
    save(OUT/'region.json',{'schema':'rallylab-experimental-region/1','original_size':[960,540],
         'xywh':ROI,'xyxy':[160,160,960,540],'fixed_across_all_six_frames':True,
         'chosen_before_crop_inference':True,'rationale':'Conservative visual crop: retains all visible court athletes and visible service floor with margin; keeps original right/bottom frame boundaries. Excludes ceiling and left benches. Not calibrated, not automatic court segmentation.',
         'coverage_warning':'Outside the region is NOT ANALYZED. People outside are neither absent nor rejected as nonplayers.',
         'baseline_retained':True,'baseline_input':[1,3,480,640],
         'focus_confirmed_by_user':'White-shirted libero on the right, missing around clip 1.333 s.',
         'focus_windows_xyxy':{'libero':[590,225,675,345],'rete':[245,205,565,335]},
         'parent_engine_sha256':ENGINE_SHA})
    print('Prepared isolated snapshot and ROI; application engine unchanged.')


def validate(data, label):
    assert data['width']==960 and data['height']==540
    assert len(data['frames'])==6
    roi=data['provenance']['experimental_roi']
    assert roi['enabled']==(label=='ritaglio')
    assert roi['xywh']==(ROI if label=='ritaglio' else [0,0,960,540])
    for i,f in enumerate(data['frames']):
        assert abs(f['t']-i/3)<1e-8
        for d in f['detections']:
            a,b,c,e=d['bbox'];assert 0<=a<c<=1 and 0<=b<e<=1
            if label=='ritaglio':
                assert a>=160/960-1e-6 and b>=160/540-1e-6
    return [sum(d['class_id']==0 for d in f['detections']) for f in data['frames']]


def measure():
    started=time.perf_counter()
    binary=ROOT/'engine/target/release/rallylab-cpu-crop-probe'
    cpu=next(x.split(':',1)[1].strip() for x in Path('/proc/cpuinfo').read_text().splitlines() if x.startswith('model name'))
    inputs={'protocol':'cpu-detector-release-three-way/1','binary_sha256':sha(binary),
            'snapshot_sha256':sha(OUT/'native/src/lib.rs'),'source_video_sha256':sha(VIDEO),
            'models':{k:{'sha256':sha(p),'manifest_sha256':sha(p.parent/'manifest.json'),'roi':roi} for k,(p,roi) in CONFIGS.items()},
            'cpu':cpu,'platform':platform.platform(),'affinity':sorted(os.sched_getaffinity(0)),
            'ffmpeg':command(['ffmpeg','-version']).splitlines()[0],'rustc':command(['rustc','--version']),
            'parameters':{'start':0,'end':2,'fps':3,'confidence':.3,'nms_iou':.45},
            'environment':{k:os.environ.get(k) for k in ('OMP_NUM_THREADS','RAYON_NUM_THREADS','TRACT_NUM_THREADS')},
            # Balanced: each configuration once at each position in a round.
            'order':['baseline','960','ritaglio','960','ritaglio','baseline','ritaglio','baseline','960'],
            'warmups_per_configuration':1}
    key=hashlib.sha256(json.dumps(inputs,sort_keys=True).encode()).hexdigest()
    cache=OUT/'cache-release'/(key+'.json');hit=cache.exists()
    if hit:
        entry=read(cache);payload=entry['payload']
        assert entry['sha256']==hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest()
        assert payload['inputs']==inputs
    else:
        runs=[]
        def execute(label,phase,ordinal):
            dest=OUT/'release-runs'/f'{phase}-{ordinal}-{label}.json'
            if dest.exists():raise RuntimeError('Refusing to overwrite uncached run '+str(dest))
            dest.parent.mkdir(parents=True,exist_ok=True)
            model,roi=CONFIGS[label]
            args=[str(binary),str(VIDEO),str(model),'0','2','3',str(dest)]
            if roi:args.extend(map(str,roi))
            begin=time.perf_counter();result=subprocess.run(args,cwd=ROOT,capture_output=True,text=True);seconds=time.perf_counter()-begin
            dest.with_suffix('.log').write_text(result.stderr);result.check_returncode()
            data=read(dest);counts=validate(data,label)
            assert data['provenance']['engine_source_sha256']==sha(OUT/'native/src/lib.rs')
            if label in ('baseline','960'):
                old=read(OLD/'comparison.json')['summary'][label]['detections']
                assert data['frames']==read(OLD/old)['frames'], 'Full-frame detections differ from preserved baseline/cached 960'
            return {'configuration':label,'phase':phase,'seconds':seconds,'path':str(dest.relative_to(OUT)),
                    'sha256':sha(dest),'person_counts':counts}
        for i,k in enumerate(CONFIGS):runs.append(execute(k,'warmup',i))
        for i,k in enumerate(inputs['order']):runs.append(execute(k,'timed',i))
        payload={'inputs':inputs,'runs':runs}
        save(cache,{'payload':payload,'sha256':hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest()})
    for run in payload['runs']:assert sha(OUT/run['path'])==run['sha256']
    summary={}
    for label in CONFIGS:
        runs=[r for r in payload['runs'] if r['configuration']==label and r['phase']=='timed']
        data=[read(OUT/r['path']) for r in runs]
        assert all(x['frames']==data[0]['frames'] for x in data)
        seconds=[r['seconds'] for r in runs]
        summary[label]={'seconds':seconds,'median_seconds':statistics.median(seconds),
                        'median_seconds_per_sampled_frame':statistics.median(seconds)/6,
                        'person_counts':runs[0]['person_counts'],'detections':runs[0]['path']}
    save(OUT/'comparison.json',{'schema':'rallylab-cpu-detector-comparison/2','inputs':inputs,'runs':payload['runs'],
        'summary':summary,'cache':{'hit':hit,'key':key},'request_seconds':time.perf_counter()-started,
        'scope':'Fresh isolated Rust release processes. One warmup plus three timed runs per configuration. Includes model load/graph optimization, ffprobe, FFmpeg decode/resampling, crop if selected, resize, inference, NMS, coordinate mapping, existing IoU tracking and JSON. Excludes compilation, rendering and cache lookup from measured runs.',
        'baseline_and_960_frames_identical_to_previous_cache':True,
        'accuracy':None,'quality_winner':None,'baseline_retained':True,
        'coverage_warning':'Crop outside region is not analyzed. Do not compare person counts as quality. No complete annotations.'})
    print(json.dumps({'cache_hit':hit,'summary':summary},indent=2))


def render():
    os.environ.setdefault('MPLCONFIGDIR','/tmp/rallylab-cpu-matplotlib')
    import numpy as np
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    report=read(OUT/'comparison.json')
    decoded=subprocess.check_output(['ffmpeg','-nostdin','-v','error','-noautorotate','-ss','0','-i',str(VIDEO),
        '-t','2','-map','0:v:0','-an','-sn','-vf','fps=3:start_time=0','-pix_fmt','rgb24','-f','rawvideo','pipe:1'])
    frames=np.frombuffer(decoded,dtype=np.uint8).reshape(-1,540,960,3);assert len(frames)==6
    data={k:read(OUT/v['detections']) for k,v in report['summary'].items()}
    regions=read(OUT/'region.json')['focus_windows_xyxy']
    figures=OUT/'figures';figures.mkdir(exist_ok=True)
    def panel(ax,index,label,focus=None,annotate=True):
        ax.imshow(frames[index],interpolation='nearest')
        if label=='ritaglio':
            ax.add_patch(Rectangle((0,0),960,160,facecolor='#243046',alpha=.6,hatch='///',edgecolor='white'))
            ax.add_patch(Rectangle((0,160),160,380,facecolor='#243046',alpha=.6,hatch='///',edgecolor='white'))
            ax.add_patch(Rectangle((160,160),800,380,fill=False,edgecolor='#ff9600',linewidth=2.3))
            if not focus:ax.text(190,130,'AREA TRATTEGGIATA NON ANALIZZATA',color='white',fontsize=8,bbox={'facecolor':'#243046','alpha':.9,'pad':3})
        for n,d in enumerate(x for x in data[label]['frames'][index]['detections'] if x['class_id']==0):
            x1,y1,x2,y2=np.array(d['bbox'])*[960,540,960,540]
            touching=label=='ritaglio' and (x1<161.5 or y1<161.5 or x2>958.5 or y2>538.5)
            ax.add_patch(Rectangle((x1,y1),x2-x1,y2-y1,fill=False,edgecolor='#ff4fa6' if touching else '#00e7a5',linewidth=1.5))
            if annotate:ax.text(x1,y1-2,str(n+1),color='white',fontsize=8,bbox={'facecolor':'#09243b','alpha':.85,'pad':1,'edgecolor':'none'},clip_on=True)
        if focus:
            x1,y1,x2,y2=regions[focus];ax.set_xlim(x1,x2);ax.set_ylim(y2,y1)
        else:
            ax.set_xlim(0,960);ax.set_ylim(540,0)
            for name,(x1,y1,x2,y2) in regions.items():
                ax.add_patch(Rectangle((x1,y1),x2-x1,y2-y1,fill=False,edgecolor='#ba9bff',linestyle='--',linewidth=.9))
        ax.set_axis_off()
    selected=[]
    for i in range(6):
        fig,axes=plt.subplots(3,3,figsize=(25,11),gridspec_kw={'height_ratios':[540,150,190]})
        for col,k in enumerate(CONFIGS):
            panel(axes[0,col],i,k);axes[0,col].set_title(LABELS[k],fontsize=10)
            panel(axes[1,col],i,k,'libero');axes[1,col].set_title('Libero indicato dall’utente · stesso dettaglio',fontsize=10)
            panel(axes[2,col],i,k,'rete');axes[2,col].set_title('Atlete vicine alla rete · stesso dettaglio',fontsize=10)
        fig.suptitle(f'Clip {i/3:.3f} s | originale {132+i/3:.3f} s — soglia 0,30 · NMS 0,45 · coordinate del fotogramma originale',fontsize=14)
        fig.text(.5,.015,'Baseline mantenuta. Verde: rilevamenti grezzi. Rosa: riquadro a bordo ritaglio. Esterno tratteggiato: NON analizzato. Numeri locali, non identità. Nessuna classifica di qualità.',ha='center',fontsize=10)
        fig.subplots_adjust(left=.01,right=.99,top=.93,bottom=.055,wspace=.02,hspace=.22)
        path=figures/f'confronto-{i:02}.png';fig.savefig(path,dpi=130);plt.close(fig)
        selected.append({'frame':i,'clip_seconds':i/3,'source_seconds':132+i/3,'figure':str(path.relative_to(OUT)),
                         'original_rgb_sha256':hashlib.sha256(frames[i].tobytes()).hexdigest()})
    fig,axes=plt.subplots(6,3,figsize=(24,28))
    for i in range(6):
        for col,k in enumerate(CONFIGS):
            panel(axes[i,col],i,k,annotate=False);axes[i,col].set_title(f'{k} | clip {i/3:.3f} s',fontsize=11)
    fig.tight_layout();fig.savefig(figures/'tutti-i-sei-istanti.jpg',dpi=110);plt.close(fig)
    # Dedicated sheets keep the two requested failure cases readable without
    # reducing six original frames into tiny thumbnails.
    for focus,title,size in [('libero','Libero confermato dall’utente',(12,20)),('rete','Atlete vicine alla rete',(24,14))]:
        fig,axes=plt.subplots(6,3,figsize=size)
        for i in range(6):
            for col,k in enumerate(CONFIGS):
                panel(axes[i,col],i,k,focus)
                axes[i,col].set_title(f'{k} | clip {i/3:.3f} s',fontsize=11)
        fig.suptitle(title+' — sei istanti identici · numeri locali, non identità',fontsize=15)
        fig.tight_layout(rect=(0,0,1,.98))
        fig.savefig(figures/f'{focus}-sei-istanti.png',dpi=130);plt.close(fig)
    save(OUT/'selected-frames.json',{'selection':'All six original timestamps, fixed ROI and fixed focus windows; no selection by favorable detection outcome.','frames':selected})
    rows=''.join(f'<tr><td>{LABELS[k]}</td><td>{v["median_seconds"]:.3f} s</td><td>{v["median_seconds_per_sampled_frame"]:.3f} s</td></tr>' for k,v in report['summary'].items())
    sections=''.join(f'<section><h2>Clip {x["clip_seconds"]:.3f} s · originale {x["source_seconds"]:.3f} s</h2><a href="{x["figure"]}"><img src="{x["figure"]}" alt="Tre configurazioni affiancate e dettagli del libero e della rete"></a></section>' for x in selected)
    (OUT/'confronto.html').write_text('''<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RallyLab · baseline, 960 e ritaglio CPU</title>
<style>body{font:17px/1.5 system-ui;background:#f4f6fa;color:#17283d;max-width:1800px;margin:30px auto;padding:0 20px}section{margin:35px 0;background:white;padding:16px;border-radius:12px}img{width:100%;height:auto}td,th{padding:10px 18px;text-align:left;border-bottom:1px solid #d5dbe5}table{border-collapse:collapse;background:white}a{color:#1751a9}.note{max-width:1100px}</style>
<h1>Baseline mantenuta · prova CPU con ritaglio</h1><p class="note">Stesso YOLOv8n e stessi pesi. Tre configurazioni sui medesimi sei fotogrammi: immagine intera a 640×480, immagine intera a 960×544, ritaglio fisso a 640×480. La baseline resta la configurazione di riferimento.</p>
<p class="note"><strong>Regione del ritaglio:</strong> x=160…960, y=160…540, cioè 800×380 px sul video originale. Include atlete e zona di servizio visibili, con margine; ai bordi destro e inferiore termina il video. Bordo arancio e area esterna tratteggiata sono espliciti. <strong>Fuori regione: NON analizzato, nessuna conclusione sulle persone presenti.</strong></p>
<p class="note">Tutti i riquadri sono riportati sull’immagine originale. Dettagli identici del libero confermato dall’utente e delle atlete presso la rete. Non vengono inferite nuove identità, formazioni o posizioni sul campo.</p>
<table><tr><th>Configurazione</th><th>Mediana sui 6 frame</th><th>Mediana / frame</th></tr>'''+rows+'''</table><p class="note">Un warmup e tre esecuzioni per configurazione, processo Rust release completo, incluso ritaglio nel decoder. Non sono tempi della sola rete. Qualità da verificare: nessun modello vincitore o miglioramento dedotto dal numero di riquadri.</p>
<p><a href="README.md">Protocollo e osservazioni</a> · <a href="comparison.json">Tempi grezzi</a> · <a href="focus-review.md">Controllo libero e rete</a> · <a href="figures/tutti-i-sei-istanti.jpg">Tutti i sei istanti</a> · <a href="figures/libero-sei-istanti.png">Dettagli libero: sei istanti</a> · <a href="figures/rete-sei-istanti.png">Dettagli rete: sei istanti</a></p>
<p class="note">Clic su ciascuna figura per ingrandire. I numeri sono locali alla figura, non identificano atlete.</p>'''+sections+'</html>')
    print('Rendered all six three-way comparisons with explicit coverage and two focus regions.')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['prepare','measure','render'])
    {'prepare':prepare,'measure':measure,'render':render}[parser.parse_args().action]()
