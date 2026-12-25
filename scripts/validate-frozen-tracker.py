"""Frozen tracker validation on three preselected local video excerpts.

No UI/model changes, no per-case parameter tuning. One Rust inference cache per
excerpt supplies both trackers. Human-readable review verdicts are separate
from machine diagnostics and never become training/evaluation ground truth.
"""
import argparse
import hashlib
import html
import json
import math
import os
from pathlib import Path
import resource
import statistics
import subprocess
import time

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'saved-work/2026-12-24-tracker-validation'
REF=ROOT/'saved-work/2026-12-24-libero-low-confidence'
BIN=ROOT/'engine/target/release/rallylab-tracker-validation'

def sha(path):
    with Path(path).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def read(path):return json.loads(Path(path).read_text())
def save(path,data):
    Path(path).parent.mkdir(parents=True,exist_ok=True)
    Path(path).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')


def process(args,log):
    before=resource.getrusage(resource.RUSAGE_CHILDREN);start=time.perf_counter()
    p=subprocess.run([str(x) for x in args],cwd=ROOT,capture_output=True,text=True)
    elapsed=time.perf_counter()-start;after=resource.getrusage(resource.RUSAGE_CHILDREN)
    Path(log).write_text(p.stderr);p.check_returncode()
    return {'wall_seconds':elapsed,'cpu_user_seconds':after.ru_utime-before.ru_utime,
            'cpu_system_seconds':after.ru_stime-before.ru_stime,
            'cpu_seconds':after.ru_utime-before.ru_utime+after.ru_stime-before.ru_stime}


def run():
    protocol=read(OUT/'protocol.json')
    assert sha(OUT/'native/src/reassociate.rs')==protocol['frozen_tracker_sha256']==sha(REF/'native/src/reassociate.rs')
    assert sha(protocol['source']['path'])==protocol['source']['sha256']
    assert sha(ROOT/'models/yolov8n.onnx')=='fa2c856b0effedce4f49fffd121f438247a64c8f633bf0e6d5e5960e869ccc5a'
    # Regression on the reference cache: same algorithm, not another fit.
    for mode in ('baseline','weak'):
        dest=OUT/f'reference-{mode}.json'
        if not dest.exists():process([BIN,'replay',REF/'raw-cache',mode,dest],dest.with_suffix('.log'))
        a=read(dest);b=read(REF/f'{mode}.json')
        assert a['analysis']['frames']==b['analysis']['frames']
        for x,y in zip(a['audit'],b['audit']):
            x.pop('tracker_cpu_ns',None);x.pop('tracker_wall_ns',None);assert x==y
    all_results=[]
    for clip in protocol['clips']:
        assert 15<=clip['end']-clip['start']<=30
        folder=OUT/clip['id'];folder.mkdir(exist_ok=True)
        cache=folder/'raw-cache';manifest=folder/'raw-cache-manifest.json'
        inputs={'source_sha256':protocol['source']['sha256'],'model_sha256':sha(ROOT/'models/yolov8n.onnx'),
                'manifest_sha256':sha(ROOT/'models/manifest.json'),'binary_sha256':sha(BIN),
                'native_source_sha256':sha(OUT/'native/src/lib.rs'),
                'start':clip['start'],'end':clip['end'],'fps':protocol['fps'],
                'input':[1,3,480,640],'source_size':[1280,720],
                'ffmpeg':subprocess.check_output(['ffmpeg','-version'],text=True).splitlines()[0]}
        hit=manifest.exists()
        if not hit:
            print('Inference',clip['id'],flush=True)
            timing=process([BIN,'infer',protocol['source']['path'],ROOT/'models/yolov8n.onnx',
                            clip['start'],clip['end'],protocol['fps'],cache],folder/'inference.log')
            save(manifest,{'inputs':inputs,'files':{p.name:sha(p) for p in sorted(cache.iterdir())},
                           'timing':timing,'timing_scope':'Fresh Rust detector process including graph loading, FFmpeg and raw tensor dumping; shared by both trackers. Child CPU includes waited-for child processes.'})
        m=read(manifest);assert m['inputs']==inputs
        assert all(sha(cache/n)==h for n,h in m['files'].items())
        count=round((clip['end']-clip['start'])*protocol['fps']);base=read(cache/'analysis.json')
        assert len(base['frames'])==count
        assert all(abs(f['t']-(clip['start']+i/protocol['fps']))<1e-8 for i,f in enumerate(base['frames']))
        perf_path=folder/'performance.json'
        if not perf_path.exists():
            runs=[]
            for mode in ('baseline','weak'):
                dest=folder/f'warmup-{mode}.json'
                process([BIN,'replay',cache,mode,dest],dest.with_suffix('.log'))
            # Balanced order, 3 measurements each; raw inference never repeated.
            for ordinal,mode in enumerate(('baseline','weak','weak','baseline','baseline','weak')):
                dest=folder/f'run-{ordinal}-{mode}.json'
                timing=process([BIN,'replay',cache,mode,dest],dest.with_suffix('.log'))
                data=read(dest)
                timing.update(mode=mode,path=dest.name,
                    tracker_and_audit_cpu_seconds=sum(f['tracker_cpu_ns'] for f in data['audit'])/1e9,
                    tracker_and_audit_wall_seconds=sum(f['tracker_wall_ns'] for f in data['audit'])/1e9)
                runs.append(timing)
            save(perf_path,{'runs':runs,'scope':'Replay CPU and wall time include tensor reading, diagnostic double parsing/NMS, association, assertions/audit and JSON output. Embedded process CPU clock isolates association plus its audit/validation, not optimized production-only tracking.'})
        perf=read(perf_path);summary={}
        data={}
        for mode in ('baseline','weak'):
            runs=[x for x in perf['runs'] if x['mode']==mode]
            data[mode]=read(folder/runs[0]['path'])
            for other in runs[1:]:assert read(folder/other['path'])['analysis']['frames']==data[mode]['analysis']['frames']
            summary[mode]={key:statistics.median(r[key] for r in runs) for key in ('cpu_seconds','wall_seconds','tracker_and_audit_cpu_seconds','tracker_and_audit_wall_seconds')}
            summary[mode]['path']=str((folder/runs[0]['path']).relative_to(OUT))
        for a,b in zip(data['baseline']['audit'],data['weak']['audit']):
            assert [(x['anchor'],x['bbox'],x['confidence']) for x in a['strong_observations']]==[(x['anchor'],x['bbox'],x['confidence']) for x in b['strong_observations']]
        all_results.append({'clip':clip,'frames':count,'inference_cache_hit':hit,'shared_inference':m['timing'],
                            'performance':summary,'weak_observations':sum(len(f['accepted_weak']) for f in data['weak']['audit'])})
        print(clip['id'],count,'frames;',all_results[-1]['weak_observations'],'weak observations',flush=True)
    save(OUT/'machine-summary.json',{'protocol':protocol,'tracker_source_byte_identical':True,
        'reference_replay_frames_and_audit_identical_excluding_timers':True,'clips':all_results,
        'warning':'Machine counts are diagnostics, not correct recoveries or identity-switch ground truth.'})


def events():
    summary=read(OUT/'machine-summary.json');out=[];divergences=[]
    for result in summary['clips']:
        clip=result['clip'];data={m:read(OUT/result['performance'][m]['path']) for m in ('baseline','weak')}
        for audit in data['weak']['audit']:
            for event in audit['accepted_weak']:
                fi=audit['frame'];prev=max(i for i,f in enumerate(data['weak']['analysis']['frames'][:fi]) if any(d['track_id']==event['track_id'] and d['confidence']>=.3 for d in f['detections']))
                future=next((i for i in range(fi+1,len(data['weak']['analysis']['frames'])) if any(d['track_id']==event['track_id'] and d['confidence']>=.3 for d in data['weak']['analysis']['frames'][i]['detections'])),None)
                # Later frames are review evidence only, never tracker inputs.
                after=min(future if future is not None else fi+1,len(data['weak']['analysis']['frames'])-1)
                out.append({'id':f'{clip["id"]}-{fi:03}-T{event["track_id"]}',
                            'clip':clip['id'],'frame':fi,'t':audit['t'],'before':prev,'after':after,
                            'next_strong':future,'event':event,'verdict':'unreviewed',
                            'baseline_visible_loss':'unreviewed','identity_switch':'unreviewed','note':''})
        # Compare birth-event lineage, not raw numeric IDs that shift when a
        # recovered trajectory avoids a new birth in one of the runs.
        births={}
        for mode in data:
            born={}
            for f in data[mode]['audit']:
                for d in f['strong_observations']:born.setdefault(d['track_id'],(f['frame'],d['anchor']))
            births[mode]=born
        for a,b in zip(data['baseline']['audit'],data['weak']['audit']):
            for x,y in zip(a['strong_observations'],b['strong_observations']):
                if births['baseline'][x['track_id']]!=births['weak'][y['track_id']]:
                    divergences.append({'clip':clip['id'],'frame':a['frame'],'t':a['t'],'anchor':x['anchor'],
                        'baseline_track':x['track_id'],'weak_track':y['track_id'],
                        'baseline_birth':births['baseline'][x['track_id']],'weak_birth':births['weak'][y['track_id']],
                        'bbox':x['bbox'],'classification':'unreviewed_lineage_difference_not_automatically_ID_switch'})
    save(OUT/'events-machine.json',out);save(OUT/'lineage-differences.json',divergences)
    if not (OUT/'review.json').exists():save(OUT/'review.json',out)
    print(len(out),'weak events;',len(divergences),'strong observations with different birth lineage')


def frames():
    protocol=read(OUT/'protocol.json')
    for clip in protocol['clips']:
        folder=OUT/'frames'/clip['id'];folder.mkdir(parents=True,exist_ok=True)
        if len(list(folder.glob('*.jpg')))==75:continue
        subprocess.run(['ffmpeg','-nostdin','-v','error','-noautorotate','-ss',str(clip['start']),'-i',protocol['source']['path'],
            '-t',str(clip['end']-clip['start']),'-vf','fps=3:start_time=0','-q:v','2',str(folder/'%03d.jpg')],check=True)


def sheets():
    os.environ.setdefault('MPLCONFIGDIR','/tmp/rallylab-cpu-matplotlib')
    import numpy as np
    from PIL import Image
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    items=read(OUT/'events-machine.json');summary=read(OUT/'machine-summary.json')
    data={c['clip']['id']:{m:read(OUT/c['performance'][m]['path']) for m in ('baseline','weak')} for c in summary['clips']}
    folder=OUT/'review-sheets';folder.mkdir(exist_ok=True)
    page_size=6
    for page in range(math.ceil(len(items)/page_size)):
        subset=items[page*page_size:(page+1)*page_size];fig,axes=plt.subplots(len(subset),4,figsize=(16,3*len(subset)),squeeze=False)
        for row,item in enumerate(subset):
            k=item['clip'];track=item['event']['track_id'];indices=[item['before'],item['frame'],item['frame'],item['after']]
            # Same fixed review window within each row, from causal-before,
            # candidate and later-review boxes. Does not affect the algorithm.
            boxes=[item['event']['bbox']]
            for i in [item['before'],item['after']]:
                boxes += [d['bbox'] for d in data[k]['weak']['analysis']['frames'][i]['detections'] if d['track_id']==track]
            b=np.array(boxes)*[1280,720,1280,720]
            x1=max(0,float(b[:,0].min())-55);y1=max(0,float(b[:,1].min())-45)
            x2=min(1280,float(b[:,2].max())+55);y2=min(720,float(b[:,3].max())+45)
            for col,(mode,i) in enumerate(zip(['weak','baseline','weak','weak'],indices)):
                ax=axes[row,col];ax.imshow(Image.open(OUT/'frames'/k/f'{i+1:03}.jpg'))
                for d in data[k][mode]['analysis']['frames'][i]['detections']:
                    if d['class_id']!=0:continue
                    a,c,e,f=np.array(d['bbox'])*[1280,720,1280,720];weak=d['confidence']<.3
                    color='#ff9500' if weak else ('#00cf7d' if mode=='baseline' or d['track_id']==track else '#00a2ff')
                    ax.add_patch(Rectangle((a,c),e-a,f-c,fill=False,edgecolor=color,linestyle='--' if weak else '-',linewidth=1.5))
                    ax.text(a,c-2,f'T{d["track_id"]}',color='white',fontsize=8,bbox={'facecolor':'#09243b','pad':1,'alpha':.9,'edgecolor':'none'},clip_on=True)
                ax.set_xlim(x1,x2);ax.set_ylim(y2,y1);ax.axis('off')
                title=['Prima (ultimo forte)','Baseline al caso','Variante al caso','Dopo (solo revisione)'][col]
                ax.set_title(f'{title} · {data[k][mode]["analysis"]["frames"][i]["t"]:.3f}s',fontsize=9)
            axes[row,0].text(-.04,.5,f'{item["id"]}\nscore {item["event"]["confidence"]:.3f}',transform=axes[row,0].transAxes,rotation=90,ha='right',va='center',fontsize=10)
        fig.suptitle(f'Revisione eventi deboli — pagina {page+1} · arancio = debole, NON confermato',fontsize=13)
        fig.tight_layout(rect=(0,0,1,.975));fig.savefig(folder/f'page-{page+1:02}.jpg',dpi=105,pil_kwargs={'quality':85});plt.close(fig)
    print('Rendered',math.ceil(len(items)/page_size),'review pages')


def video():
    os.environ.setdefault('MPLCONFIGDIR','/tmp/rallylab-cpu-matplotlib')
    import numpy as np
    from PIL import Image
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    summary=read(OUT/'machine-summary.json')
    fig,axes=plt.subplots(1,2,figsize=(12.8,4.8),dpi=100)
    fig.subplots_adjust(left=.005,right=.995,bottom=.1,top=.88,wspace=.015)
    w,h=fig.canvas.get_width_height()
    log=(OUT/'video-render.log').open('w')
    ff=subprocess.Popen(['ffmpeg','-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',f'{w}x{h}',
        '-r','3','-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p',
        '-movflags','+faststart',str(OUT/'confronto.mp4')],stdin=subprocess.PIPE,stderr=log)
    try:
        count=0
        for result in summary['clips']:
            clip=result['clip'];data={m:read(OUT/result['performance'][m]['path']) for m in ('baseline','weak')}
            for i in range(result['frames']):
                image=Image.open(OUT/'frames'/clip['id']/f'{i+1:03}.jpg')
                for ax,mode in zip(axes,data):
                    ax.clear();ax.imshow(image)
                    for d in data[mode]['analysis']['frames'][i]['detections']:
                        if d['class_id']!=0:continue
                        x1,y1,x2,y2=np.array(d['bbox'])*[1280,720,1280,720];low=d['confidence']<.3
                        ax.add_patch(Rectangle((x1,y1),x2-x1,y2-y1,fill=False,edgecolor='#ff9500' if low else '#00e7a5',linestyle='--' if low else '-',linewidth=1))
                        ax.text(x1,y1-3,f'T{d["track_id"]}',fontsize=6,color='white',clip_on=True,bbox={'facecolor':'#09243b','alpha':.85,'pad':.7,'edgecolor':'none'})
                    ax.set_xlim(0,1280);ax.set_ylim(720,0);ax.axis('off');ax.set_title('BASELINE · forte ≥0,30' if mode=='baseline' else 'VARIANTE CONGELATA · debole solo su tracce attive',fontsize=10)
                fig.suptitle(f'Spezzone {clip["id"]} · originale {clip["start"]+i/3:.3f} s · fotogramma {i+1}/75',fontsize=13)
                for t in list(fig.texts)[1:]:t.remove()
                fig.text(.5,.025,'Arancio tratteggiato = associazione debole NON confermata · verde = forte · numeri = tracce provvisorie, non maglie',ha='center',fontsize=9)
                fig.canvas.draw();ff.stdin.write(np.asarray(fig.canvas.buffer_rgba()).tobytes());count+=1
        ff.stdin.close();code=ff.wait()
        if code:raise RuntimeError('FFmpeg comparison render failed')
    finally:
        plt.close(fig);log.close()
    assert count==225
    metadata=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration:stream=codec_type,width,height,nb_frames,r_frame_rate','-of','json',str(OUT/'confronto.mp4')]))
    assert not any(s['codec_type']=='audio' for s in metadata['streams'])
    save(OUT/'video-metadata.json',metadata)
    print('Rendered one silent 75-second side-by-side comparison, 225 frames.')


def report():
    machine=read(OUT/'machine-summary.json');reviews=read(OUT/'review.json');lineages=read(OUT/'lineage-review.json')
    assert len(reviews)==74 and all(e['verdict'] in ('correct','incorrect','uncertain') for e in reviews)
    rows=[]
    for clip in machine['clips']:
        k=clip['clip']['id'];events=[e for e in reviews if e['clip']==k];groups=[g for g in lineages if g['clip']==k]
        rows.append({'clip':k,'start':clip['clip']['start'],'end':clip['clip']['end'],'frames':clip['frames'],
            'reviewed_weak_observations':len(events),'baseline_visible_gaps_on_reviewed_events':sum(e['baseline_visible_loss'] is True for e in events),
            'correct_local_person_reassociations':sum(e['verdict']=='correct' for e in events),
            'correct_local_athlete_reassociations':sum(e['verdict']=='correct' and e['subject_type']=='athlete' for e in events),
            'incorrect_reassociations':sum(e['verdict']=='incorrect' for e in events),
            'uncertain_reassociations':sum(e['verdict']=='uncertain' for e in events),
            'observed_person_to_person_swaps':sum(e['identity_switch'] is True for e in events),
            'uncertain_identity_correspondence':sum(e['identity_switch'] is None for e in events),
            'baseline_local_ID_fragmentations_with_coherent_weak_bridge':sum(g['local_verdict']=='correct' for g in groups),
            'remaining_uncertain_lineage_bridges':sum(g['local_verdict']!='correct' for g in groups),
            'performance':clip['performance'],'shared_inference':clip['shared_inference']})
    total_correct=sum(r['correct_local_person_reassociations'] for r in rows)
    total_athletes=sum(r['correct_local_athlete_reassociations'] for r in rows)
    total_uncertain=sum(r['uncertain_reassociations'] for r in rows)
    coherent_lineages=sum(r['baseline_local_ID_fragmentations_with_coherent_weak_bridge'] for r in rows)
    comparison={'schema':'rallylab-frozen-tracker-validation-report/1','protocol':machine['protocol'],
        'frozen_tracker_source_byte_identical':True,'reference_regression_passed':True,'clips':rows,
        'review_scope':'All 74 newly accepted weak observations inspected on before/current baseline/current variant/after contact sheets. Partial single-reviewer event audit, not complete per-person annotation on 225 frames. Later evidence used only for review, never tracker decisions.',
        'loss_scope':'Visible gaps counted only on reviewed weak-event samples. Not all misses in the excerpts.',
        'identity_scope':'Birth-event lineage comparisons avoid mistaking numeric renumbering for identity switches. Local coherent strong returns after a weak bridge do not prove global identity preservation.',
        'recommendation':f'Do not integrate as automatic identity reassociation in the app yet, even behind an experimental toggle. Keep offline research mode; weak proposals require explicit review. False-positive propagation and {total_uncertain} uncertain events remain unresolved.',
        'accuracy':None,'global_ID_switch_count':None}
    save(OUT/'comparison.json',comparison)
    result_rows=''.join(f'<tr><td>{r["clip"]}: {r["start"]}–{r["end"]} s</td><td>{r["baseline_visible_gaps_on_reviewed_events"]}</td><td>{r["correct_local_person_reassociations"]} ({r["correct_local_athlete_reassociations"]} atlete)</td><td>{r["incorrect_reassociations"]}</td><td>{r["uncertain_reassociations"]}</td><td>{r["baseline_local_ID_fragmentations_with_coherent_weak_bridge"]} / {r["remaining_uncertain_lineage_bridges"]}</td></tr>' for r in rows)
    cpu_rows=''.join(f'<tr><td>{r["clip"]}</td><td>{r["shared_inference"]["cpu_seconds"]:.3f} s</td><td>{r["performance"]["baseline"]["cpu_seconds"]:.3f} s</td><td>{r["performance"]["weak"]["cpu_seconds"]:.3f} s</td><td>{1000*r["performance"]["baseline"]["tracker_and_audit_cpu_seconds"]:.3f} / {1000*r["performance"]["weak"]["tracker_and_audit_cpu_seconds"]:.3f} ms</td></tr>' for r in rows)
    events_html=''.join(f'<tr><td>{html.escape(e["id"])}</td><td>{e["t"]:.3f}s</td><td>{e["event"]["confidence"]:.3f}</td><td>{dict(correct="Coerente locale",incorrect="Errata",uncertain="Incerta")[e["verdict"]]}</td><td>{html.escape(e["note"])}</td><td><a href="review-sheets/page-{i//6+1:02}.jpg">Prova {i//6+1}, riga {i%6+1}</a></td></tr>' for i,e in enumerate(reviews))
    document='''<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RallyLab · verifica tracker congelato su tre spezzoni</title>
<style>body{font:17px/1.5 system-ui;color:#17283d;background:#f4f6fa;max-width:1600px;margin:30px auto;padding:0 20px}section{background:white;padding:20px;margin:26px 0;border-radius:12px}video{width:100%;background:#000}table{border-collapse:collapse;font-size:15px}th,td{padding:9px 12px;border-bottom:1px solid #d5dbe5;text-align:left;vertical-align:top}a{color:#1751a9}.note{max-width:1150px}.warn{border-left:5px solid #e68a00;padding-left:16px}button{padding:9px 16px;margin:6px;border:1px solid #8a9ab2;border-radius:6px;background:white;font:inherit;cursor:pointer}.scroll{overflow:auto}summary{cursor:pointer;font-weight:bold}img{max-width:100%;height:auto}</style>
<h1>Tracker invariato: tre spezzoni ulteriori, un solo confronto</h1>
<p class="note">Algoritmo e parametri identici al riferimento, verificati tramite SHA-256 e replay di regressione. Video originale locale, tre intervalli da 25 secondi scelti prima dei risultati: 600–625, 2398–2423 e 4798–4823 s. 225 campioni a 3 fps. Modello, baseline e app invariate.</p>
<p class="note warn"><strong>Raccomandazione: mantenere offline, senza integrare ancora la riassociazione automatica nell’app.</strong> __CORRECT__ riagganci coerenti localmente (__ATHLETES__ su atlete), 1 prolungamento errato su un palo, __UNCERTAIN__ casi incerti. I contorni fusi e le occlusioni non permettono di garantire l’identità. Non sono accuratezza o richiamo sul video completo.</p>
<section><h2>Confronto affiancato, 75 secondi</h2><video id="comparison" controls preload="metadata" src="confronto.mp4"></video>
<p><button onclick="jump(0)">A · incroci e rete</button><button onclick="jump(25)">B · occlusioni e bordi</button><button onclick="jump(50)">C · azione e raggruppamenti</button><a href="confronto.mp4">Apri il video</a></p>
<p class="note">Sinistra baseline, destra variante congelata. Stesso fotogramma e stessi tensori del rilevatore. Verde: osservazioni forti; arancio tratteggiato: candidati deboli riassociati, NON confermati. Numeri = track ID provvisori, non maglie. Video silenzioso, nessuna posizione interpolata.</p></section>
<section><h2>Riscontri sui casi revisionati</h2><p class="note">Ispezionate tutte le 74 osservazioni deboli con immagini prima/durante/dopo. Le lacune della baseline sono contate solo su questi casi: non rappresentano tutte le perdite nei 225 campioni. Persone fuori gioco e arbitro sono distinti dalle atlete. Revisione locale dell’assistente, da confermare; nessun insieme completo di annotazioni indipendenti.</p>
<div class="scroll"><table><tr><th>Spezzone</th><th>Lacune visibili baseline nei casi revisionati</th><th>Riagganci coerenti variante</th><th>Errati variante</th><th>Incerti variante</th><th>Ritorni forti con continuità coerente / incerta</th></tr>'''+result_rows+'''</table></div>
<p class="note">Zero scambi tra due persone accertati nei casi risolti; __UNCERTAIN__ corrispondenze restano incerte. Non significa zero cambi di identità globali. Le differenze di lineage su osservazioni forti si riducono a 20 collegamenti: __COHERENT__ coerenti localmente e __UNCERTAIN_LINEAGES__ incerti. La semplice rinumerazione degli ID non viene chiamata scambio.</p>
<p><a href="review-sheets/page-04.jpg">Errore sul palo: A, 619,000 s, riga 4</a> · <a href="A-bordo.jpg">Uscita parziale e rientro al bordo destro</a> · <a href="B-uscite.jpg">Passaggi e uscite vicino alla camera</a></p></section>
<section><h2>CPU misurata su questo computer</h2><div class="scroll"><table><tr><th>Spezzone</th><th>Inferenza CPU condivisa, una volta</th><th>Replay baseline CPU</th><th>Replay variante CPU</th><th>Sezione associazione + audit, baseline / variante</th></tr>'''+cpu_rows+'''</table></div>
<p class="note">Replay: mediana di tre processi release dopo un warmup, stesso cache grezzo. Include lettura tensori, parser/NMS diagnostici, controlli, audit e JSON. La sezione interna usa l’orologio CPU del processo e comprende anche l’audit: non è un benchmark del solo matching ottimizzato. Inferenza comprensiva di caricamento, FFmpeg e dump tensori; non ripetuta per confrontare i tracker. Tempi wall e singole prove nel JSON. Non è una promessa di FPS dell’app.</p></section>
<section><h2>Raccomandazione motivata</h2><p class="note">I riagganci brevi possono evitare frammentazioni, ma la stessa geometria prolunga anche un falso positivo sul palo e accetta contorni su gruppi non separabili. L’aumento di proposte non basta a dimostrare identità corrette. Mantenere il banco di prova offline; prima di una modalità in app servono revisione indipendente e criteri per astenersi nei gruppi/strutture. Un’eventuale futura modalità dovrebbe mostrare soltanto proposte deboli da verificare, senza confermare identità automaticamente. Questa prova non autorizza modifiche alla UI.</p>
<p class="note">Le uscite complete visibili e i rientri parziali ai bordi non forniscono un riferimento certo dell’identità dopo una lunga assenza. Il tracker conserva il limite di 0,6 s: non è re-identificazione a lungo termine. I tre spezzoni sono della stessa registrazione/camera, non tre partite indipendenti.</p></section>
<section><details><summary>Tutte le 74 decisioni con prove visive</summary><div class="scroll"><table><tr><th>Caso</th><th>Tempo originale</th><th>Score</th><th>Esito locale</th><th>Nota</th><th>Immagini</th></tr>'''+events_html+'''</table></div></details></section>
<p><a href="README.md">Protocollo, limiti e riproduzione</a> · <a href="comparison.json">Confronto strutturato e tempi</a> · <a href="review.json">Revisione completa</a> · <a href="lineage-review.json">Ritorni forti e identità</a> · <a href="protocol.json">Intervalli e parametri congelati</a></p>
<script>function jump(t){let v=document.getElementById('comparison');v.currentTime=t;v.play();}</script></html>'''
    for token,value in {'__CORRECT__':total_correct,'__ATHLETES__':total_athletes,'__UNCERTAIN__':total_uncertain,'__COHERENT__':coherent_lineages,'__UNCERTAIN_LINEAGES__':len(lineages)-coherent_lineages}.items():document=document.replace(token,str(value))
    (OUT/'confronto.html').write_text(document)
    print('Wrote unified comparison and review summary.')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('action',choices=['run','events','frames','sheets','video','report'])
    globals()[parser.parse_args().action]()
