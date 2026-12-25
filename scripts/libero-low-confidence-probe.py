"""Prepare/extract/replay/render an isolated Rust low-confidence association test."""
import argparse
import difflib
import hashlib
import json
import os
from pathlib import Path
import subprocess
import struct
import time

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'saved-work/2026-12-24-libero-low-confidence'
ENGINE_SHA='e6520ec2922af5f09bc1b84cf0764ce865bc918effdf60014a12abbbb720ec91'


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def read(path):return json.loads(Path(path).read_text())
def save(path,data):Path(path).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')


def native_frames(frames):
    # serde_json::Value widens f32 to f64 when constructing an audit bundle.
    # Compare native scalar bits, not the differing decimal JSON spellings.
    return [(f['t'],[(d['track_id'],d['class_id'],struct.pack('<f',d['confidence']),
                     b''.join(struct.pack('<f',v) for v in d['bbox'])) for d in f['detections']]) for f in frames]


def prepare():
    original=(ROOT/'engine/src/lib.rs').read_text();assert sha(ROOT/'engine/src/lib.rs')==ENGINE_SHA
    source=original
    marker='  let mut detections=parse_output_contract(flat,view.shape(),req.confidence,rw,rh,w,h,contract.class_count,contract.person_class,contract.ball_class)?;'
    assert source.count(marker)==1
    dump='''  if let Ok(dir)=std::env::var("RALLYLAB_RAW_DIR"){
   let base=std::path::Path::new(&dir);let i=frames.len();
   let bytes:Vec<u8>=flat.iter().flat_map(|x|x.to_le_bytes()).collect();
   fs::write(base.join(format!("frame-{i:02}.f32")),bytes)?;
   fs::write(base.join(format!("frame-{i:02}.shape.json")),serde_json::to_vec(view.shape())?)?;
   if i==4{fs::write(base.join("frame-04-input.f32"),input.iter().flat_map(|x|x.to_le_bytes()).collect::<Vec<_>>())?;}
  }
'''
    source=source.replace(marker,dump+marker)
    # Generate the indexed diagnostic parser from the original parser verbatim;
    # preserve class selection, float arithmetic, clipping and sort order.
    start=original.index('fn parse_output_contract(');end=original.index('pub fn run(',start)
    parser=original[start:end].replace('fn parse_output_contract(','fn indexed_before_nms(').replace('Result<Vec<Detection>>','Result<Vec<Candidate>>')
    parser=parser.replace('ds.push(Detection{track_id:0,bbox:b,confidence:score,class_id:if class_id==person {0}else{32}});',
                          'ds.push(Candidate{anchor:i,detection:Detection{track_id:0,bbox:b,confidence:score,class_id:if class_id==person {0}else{32}}});')
    assert 'Candidate{anchor:i' in parser
    parser=parser.replace('Ok(nms(ds))','Ok(ds)')
    source+='\nmod reassociate;\nuse reassociate::{Candidate,TwoStage};\n'+parser+REPLAY
    native=OUT/'native';(native/'src').mkdir(parents=True,exist_ok=True)
    (native/'src/lib.rs').write_text(source)
    (OUT/'native-changes.patch').write_text(''.join(difflib.unified_diff(original.splitlines(True),source.splitlines(True),fromfile='original engine/src/lib.rs (unchanged)',tofile='experiment native/src/lib.rs')))
    cargo=(ROOT/'engine/Cargo.toml').read_text().replace('rallylab-engine','rallylab-libero-probe')
    (native/'Cargo.toml').write_text(cargo)
    (native/'Cargo.lock').write_text((ROOT/'engine/Cargo.lock').read_text().replace('name = "rallylab-engine"','name = "rallylab-libero-probe"'))
    (native/'src/main.rs').write_text(MAIN)
    print('Prepared Rust snapshot. Original engine and application unchanged.')


REPLAY=r'''
fn nms_indexed(mut ds:Vec<Candidate>)->Vec<Candidate>{
 ds.sort_by(|a,b|b.detection.confidence.total_cmp(&a.detection.confidence));let mut out:Vec<Candidate>=vec![];
 for c in ds{if out.iter().all(|x|x.detection.class_id!=c.detection.class_id||iou(x.detection.bbox,c.detection.bbox)<0.45){out.push(c);}}out
}
pub fn replay(directory:&std::path::Path,weak_enabled:bool)->Result<serde_json::Value>{
 let mut base:Analysis=serde_json::from_slice(&fs::read(directory.join("analysis.json"))?)?;
 let mut baseline_tracker=Tracker::default();let mut experiment=TwoStage::default();
 let mut frames=vec![];let mut audits=vec![];
 for (fi,original) in base.frames.iter().enumerate(){
  let bytes=fs::read(directory.join(format!("frame-{fi:02}.f32")))?;
  if bytes.len()%4!=0{bail!("Truncated raw tensor");}
  let flat:Vec<f32>=bytes.chunks_exact(4).map(|c|f32::from_le_bytes(c.try_into().unwrap())).collect();
  let shape:Vec<usize>=serde_json::from_slice(&fs::read(directory.join(format!("frame-{fi:02}.shape.json")))?)?;
  let before=indexed_before_nms(&flat,&shape,0.05,640,360,640,480,80,0,Some(32))?;
  let kept=nms_indexed(before.clone());
  let high:Vec<Candidate>=kept.iter().filter(|c|c.detection.confidence>=0.3).cloned().collect();
  let low:Vec<Candidate>=kept.iter().filter(|c|c.detection.confidence<0.3).cloned().collect();
  let expected=parse_output(&flat,&shape,0.3,640,360)?;
  if serde_json::to_value(&expected)?!=serde_json::to_value(high.iter().map(|c|c.detection.clone()).collect::<Vec<_>>())?{bail!("Indexed/NMS high detections differ from baseline parser");}
  let (detections,mut audit)=if weak_enabled{experiment.update(original.t,&high,&low)}else{
   let mut ds=expected;baseline_tracker.update(original.t,&mut ds);
   if serde_json::to_value(&ds)?!=serde_json::to_value(&original.detections)?{bail!("Replayed baseline differs from live Rust engine");}
   (ds,serde_json::json!({"t":original.t,"accepted_weak":[],"strong_births":[],"weak_candidates":[]}))
  };
  let mut probes=vec![];
  for anchor in [5426usize,2374usize]{
   let raw=before.iter().find(|c|c.anchor==anchor);
   if let Some(c)=raw{
    let blocker=kept.iter().find(|k|k.anchor!=anchor&&k.detection.class_id==c.detection.class_id&&k.detection.confidence>=c.detection.confidence&&iou(k.detection.bbox,c.detection.bbox)>=0.45);
    probes.push(serde_json::json!({"anchor":anchor,"candidate":c,"below_strong_threshold":c.detection.confidence<0.3,"kept_at_005":kept.iter().any(|k|k.anchor==anchor),"suppressed_by_anchor":blocker.map(|k|k.anchor)}));
   }
  }
  audit["frame"]=fi.into();audit["all_candidates_before_nms"]=serde_json::to_value(&before)?;
  audit["kept_after_nms"]=serde_json::to_value(&kept)?;audit["anchor_probes"]=serde_json::to_value(probes)?;
  audit["strong_observations"]=serde_json::to_value(high.iter().zip(detections.iter()).map(|(c,d)|serde_json::json!({"anchor":c.anchor,"track_id":d.track_id,"confidence":d.confidence,"bbox":d.bbox})).collect::<Vec<_>>())?;
  frames.push(Frame{t:original.t,detections});audits.push(audit);
 }
 base.frames=frames;
 base.provenance["experimental_low_association"]=serde_json::json!({"enabled":weak_enabled,"strong_birth_threshold":0.3,"weak_min":0.05,"weak_max_exclusive":0.3,"person_class_only":true,"causal":true,"motion":"constant velocity from last two strong bottom-center observations; no future frame","last_box_iou_min":0.25,"predicted_foot_x_gate_widths":1.25,"predicted_foot_y_gate_heights":0.25,"size_ratio_range":[0.5,2.0],"max_age_seconds":0.6,"max_since_strong_seconds":0.6,"min_strong_observations":2,"assignment":"strict mutual uniqueness; ambiguity is left unresolved","weak_creates_id":false,"weak_confirms_identity":false});
 Ok(serde_json::json!({"schema":"rallylab-experimental-low-association/1","application_integration":false,"analysis":base,"audit":audits}))
}
'''

MAIN=r'''use anyhow::{bail,Result};use rallylab_libero_probe::{run,Request,replay};use std::{path::PathBuf,sync::atomic::AtomicBool};
fn main()->Result<()>{let a:Vec<String>=std::env::args().skip(1).collect();if a.len()!=4{bail!("infer VIDEO MODEL NEW_RAW_DIRECTORY | replay RAW_DIRECTORY baseline|weak NEW_OUTPUT");}
 match a[0].as_str(){
 "infer"=>{let dir=PathBuf::from(&a[3]);std::fs::create_dir(&dir)?;std::env::set_var("RALLYLAB_RAW_DIR",&dir);let req=Request{video:PathBuf::from(&a[1]),model:PathBuf::from(&a[2]),start:0.,end:2.,fps:3.,confidence:0.3};let result=run(&req,&AtomicBool::new(false),|p|eprintln!("{} frames {:.3}s",p.frames,p.t))?;serde_json::to_writer_pretty(std::fs::File::create(dir.join("analysis.json"))?,&result)?;},
 "replay"=>{let weak=match a[2].as_str(){"baseline"=>false,"weak"=>true,_=>bail!("Invalid replay mode")};let out=std::fs::OpenOptions::new().write(true).create_new(true).open(&a[3])?;let result=replay(&PathBuf::from(&a[1]),weak)?;serde_json::to_writer_pretty(out,&result)?;},
 _=>bail!("Invalid mode")};Ok(())}
'''


def run():
    binary=ROOT/'engine/target/release/rallylab-libero-probe'
    assert sha(ROOT/'models/yolov8n.onnx')=='fa2c856b0effedce4f49fffd121f438247a64c8f633bf0e6d5e5960e869ccc5a'
    assert sha(ROOT/'web/examples/clip-132-134.mp4')=='d6119f0032e27a548c89d69bb7d8c1ceabec5efdeac785ff7b3207f5e5d1f835'
    inputs={'schema':'rallylab-rust-raw-cache/1','binary_sha256':sha(binary),
            'source_sha256':sha(OUT/'native/src/lib.rs'),'tracker_sha256':sha(OUT/'native/src/reassociate.rs'),
            'model_sha256':sha(ROOT/'models/yolov8n.onnx'),'manifest_sha256':sha(ROOT/'models/manifest.json'),
            'video_sha256':sha(ROOT/'web/examples/clip-132-134.mp4'),
            'ffmpeg':subprocess.check_output(['ffmpeg','-version'],text=True).splitlines()[0],
            'parameters':{'start':0,'end':2,'fps':3,'strong_confidence':.3}}
    cache=OUT/'raw-cache';manifest=OUT/'raw-cache-manifest.json';hit=manifest.exists()
    if not hit:
        started=time.perf_counter()
        result=subprocess.run([str(binary),'infer',str(ROOT/'web/examples/clip-132-134.mp4'),str(ROOT/'models/yolov8n.onnx'),str(cache)],capture_output=True,text=True,cwd=ROOT)
        (OUT/'inference.log').write_text(result.stderr);result.check_returncode()
        save(manifest,{'inputs':inputs,'files':{p.name:sha(p) for p in sorted(cache.iterdir())},'inference_seconds_including_tensor_dump':time.perf_counter()-started})
    m=read(manifest);assert m['inputs']==inputs
    assert all(sha(cache/n)==h for n,h in m['files'].items())
    reference=read(OUT/'baseline-reproduced.json')
    assert read(cache/'analysis.json')['frames']==reference['frames']
    for mode in ('baseline','weak'):
        dest=OUT/f'{mode}.json'
        if not dest.exists():subprocess.run([str(binary),'replay',str(cache),mode,str(dest)],cwd=ROOT,check=True)
    baseline=read(OUT/'baseline.json');weak=read(OUT/'weak.json')
    assert native_frames(baseline['analysis']['frames'])==native_frames(reference['frames'])
    # Check every weak ID was born strong in an earlier frame, never at first sight.
    births={};birth_checks=[]
    for frame in weak['audit']:
        for b in frame['strong_births']:
            assert b['confidence']>=.3;births[b['track_id']]=frame['frame']
        for event in frame['accepted_weak']:
            assert .05<=event['confidence']<.3
            assert births[event['track_id']]<frame['frame']
            assert not event['identity_confirmed']
            birth_checks.append({'frame':frame['frame'],'track_id':event['track_id'],'born_strong_at_frame':births[event['track_id']]})
    critical=weak['audit'][4]
    anchors={x['anchor']:x for x in critical['anchor_probes']}
    assert 5426 in anchors
    candidate=anchors[5426]['candidate']['detection']
    source=read(OUT/'diagnosis-source/diagnostic.json')['frames'][4]['nearby_candidates']
    old=next(c for c in source if c['anchor']==5426)
    strong_changes=[]
    for a,b in zip(baseline['audit'],weak['audit']):
        assert [x['anchor'] for x in a['strong_observations']]==[x['anchor'] for x in b['strong_observations']]
        for x,y in zip(a['strong_observations'],b['strong_observations']):
            if x['track_id']!=y['track_id']:strong_changes.append({'frame':a['frame'],'anchor':x['anchor'],'baseline_track':x['track_id'],'experimental_track':y['track_id'],'bbox':x['bbox']})
    save(OUT/'verification.json',{'raw_cache_hit':hit,'baseline_matches_original_rust_exactly':True,
        'weak_birth_checks':birth_checks,'low_observations':sum(len(f['accepted_weak']) for f in weak['audit']),
        'critical_anchor_5426':anchors[5426],
        'diagnosis_score':old['person_score'],'rust_score_delta':candidate['confidence']-old['person_score'],
        'critical_low_assignments':critical['accepted_weak'],'critical_rear_anchor_2374':anchors.get(2374),
        'changed_strong_track_assignments':strong_changes,
        'quality_metrics':None,'limitation':'Six correlated frames, manual partial review only. No claim of global absence of ID switches.'})
    print(json.dumps(read(OUT/'verification.json'),indent=2))


def render():
    os.environ.setdefault('MPLCONFIGDIR','/tmp/rallylab-cpu-matplotlib')
    import numpy as np
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    raw=subprocess.check_output(['ffmpeg','-nostdin','-v','error','-noautorotate','-i',str(ROOT/'web/examples/clip-132-134.mp4'),'-t','2','-vf','fps=3:start_time=0','-pix_fmt','rgb24','-f','rawvideo','pipe:1'])
    images=np.frombuffer(raw,np.uint8).reshape(-1,540,960,3);assert len(images)==6
    data={m:read(OUT/f'{m}.json') for m in ('baseline','weak')}
    figures=OUT/'figures';figures.mkdir(exist_ok=True)
    windows={'libero':(585,210,690,345),'rete':(245,205,565,340),'intero':(0,0,960,540)}
    def panel(ax,index,mode,focus):
        ax.imshow(images[index],interpolation='nearest')
        for d in data[mode]['analysis']['frames'][index]['detections']:
            if d['class_id']!=0:continue
            x1,y1,x2,y2=np.array(d['bbox'])*[960,540,960,540]
            low=d['confidence']<.3;color='#ff9500' if low else '#00e7a5'
            ax.add_patch(Rectangle((x1,y1),x2-x1,y2-y1,fill=False,edgecolor=color,linestyle='--' if low else '-',linewidth=1.5))
            ax.text(x1,y1-2,f'T{d["track_id"]} {d["confidence"]:.3f}',fontsize=7,color='white',clip_on=True,bbox={'facecolor':'#09243b','alpha':.9,'pad':1,'edgecolor':'none'})
        if index==4 and focus=='libero':
            # Show the misleading higher local score separately, never as the
            # recovered libero or a newly created identity.
            p=next(x for x in data[mode]['audit'][4]['anchor_probes'] if x['anchor']==2374)
            b=np.array(p['candidate']['detection']['bbox'])*[960,540,960,540]
            ax.add_patch(Rectangle((b[0],b[1]),b[2]-b[0],b[3]-b[1],fill=False,edgecolor='#dc3a63',linestyle=':',linewidth=1.5))
            ax.text(b[0],b[1]-3,'2374: NON scelto',fontsize=7,color='#a80030',clip_on=True)
        x1,y1,x2,y2=windows[focus];ax.set_xlim(x1,x2);ax.set_ylim(y2,y1);ax.set_axis_off()
    for focus,size in [('libero',(12,20)),('rete',(20,16)),('intero',(20,30))]:
        fig,axes=plt.subplots(6,2,figsize=size)
        for i in range(6):
            for col,mode in enumerate(data):
                panel(axes[i,col],i,mode,focus)
                axes[i,col].set_title(f'{"Baseline" if mode=="baseline" else "Sperimentale: deboli solo su tracce attive"} | clip {i/3:.3f} s',fontsize=10)
        fig.suptitle(f'{focus.capitalize()} — verde: forte ≥0,30 · arancio tratteggiato: riassociazione debole, NON confermata',fontsize=13)
        fig.tight_layout(rect=(0,0,1,.98));fig.savefig(figures/f'{focus}-sei-istanti.png',dpi=130);plt.close(fig)
    fig,axes=plt.subplots(2,2,figsize=(20,10),gridspec_kw={'height_ratios':[540,250]})
    for col,mode in enumerate(data):
        panel(axes[0,col],4,mode,'intero');axes[0,col].set_title('Baseline originale · nessun riquadro sul libero' if mode=='baseline' else 'Sperimentale · T6 debole, candidato 5426, score 0,0980086',fontsize=12)
        panel(axes[1,col],4,mode,'libero')
    fig.suptitle('Clip 1,333333 s · originale 133,333333 s — stessa inferenza Rust, nessun frame futuro usato',fontsize=14)
    fig.text(.5,.015,'Arancio tratteggiato: riassociazione debole NON confermata. Rosso puntinato: candidato 2374 NON assegnato al libero. Baseline e app invariate.',ha='center',fontsize=10)
    fig.tight_layout(rect=(0,.03,1,.96));fig.savefig(figures/'caso-1_333.png',dpi=130);plt.close(fig)
    save(OUT/'visualization.json',{'source':'Original six resampled clip frames, no interpolation','figure_track_labels':'Provisional machine track IDs, never jerseys or confirmed athlete identities','colors':{'green':'strong detector observation','orange_dashed':'weak observed candidate reassociated to preexisting track, not confirmed','red_dotted':'misleading higher local score, not selected for libero'}})
    (OUT/'confronto.html').write_text('''<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RallyLab · libero, riassociazione debole Rust</title><style>body{font:17px/1.5 system-ui;color:#17283d;background:#f4f6fa;max-width:1600px;margin:30px auto;padding:0 20px}section{background:white;padding:18px;margin:30px 0;border-radius:12px}img{width:100%;height:auto}a{color:#1751a9}.note{max-width:1100px}.warn{border-left:5px solid #e68a00;padding-left:16px}</style>
<h1>Libero: diagnosi riprodotta nel motore Rust</h1><p class="note">Candidato 5426 a 1,333333 s: score Rust <strong>0,0980085731</strong>, contro 0,0980078280 nella diagnosi ONNX Runtime. La baseline a 0,30 lo esclude prima della NMS. L’esperimento lo riassocia alla traccia <strong>T6 già attiva</strong>, senza creare nuovi ID o usare un frame futuro. Al ritorno forte a 1,667 s mantiene T6; la baseline assegna T13.</p>
<p class="note warn"><strong>Associazione debole, NON confermata.</strong> Il candidato sulla persona dietro non viene assegnato al libero. Altre associazioni vicino alla rete o parzialmente occluse restano ambigue: rischio di fusione/contorno errato, quindi prova non pronta per l’app. Nessuna accuratezza o assenza globale di scambi dichiarata.</p>
<p class="note">La soglia globale dell’app rimane 0,30. Solo rilevamenti forti possono avviare tracce. Candidati 0,05…0,30 ammessi esclusivamente per riassociare persone a tracce attive, con storia forte, previsione causale del movimento, geometria e assegnazione reciprocamente univoca. Parametri esplorativi, non ottimizzati per il deployment.</p>
<p><a href="README.md">Protocollo completo</a> · <a href="review.md">Tutti i riagganci e i rischi</a> · <a href="verification.json">Verifica numerica</a> · <a href="weak.json">Audit Rust completo</a> · <a href="tensor-comparison.json">Confronto tensori</a> · <a href="causality-verification.json">Verifica senza frame futuro</a></p>
<section><h2>Caso critico a 1,333 s</h2><a href="figures/caso-1_333.png"><img src="figures/caso-1_333.png" alt="Baseline e riassociazione debole del libero T6"></a></section>
<section><h2>Libero: tutti i sei istanti</h2><a href="figures/libero-sei-istanti.png"><img src="figures/libero-sei-istanti.png" alt="Libero prima, durante e dopo la perdita"></a></section>
<section><h2>Rete: controllo delle altre associazioni</h2><p>T7 a 1,333 s comprende parti di atlete sovrapposte; T5 all’ultimo frame è occlusa dal soggetto in nero. Sono casi ambigui da controllare, non recuperi certi.</p><a href="figures/rete-sei-istanti.png"><img src="figures/rete-sei-istanti.png" alt="Altri riagganci deboli vicino alla rete e possibili peggioramenti"></a></section>
<p><a href="figures/intero-sei-istanti.png">Fotogrammi interi, senza nascondere le altre persone</a> · <a href="baseline-reproduced.json">Baseline del binario originale</a> · <a href="diagnosis-source/README.md">README della diagnosi ricevuta</a></p></html>''')
    print('Rendered baseline versus experiment: libero, net and full frames.')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('action',choices=['prepare','run','render'])
    {'prepare':prepare,'run':run,'render':render}[parser.parse_args().action]()
