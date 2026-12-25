"""Local detector experiment, isolated from the application and human annotations.

prepare: fix public dynamic export shapes and verify tensors/unchanged weights.
measure: alternate fresh Rust release processes, or reuse a verified measurement cache.
render: plot raw person detections on exactly the six resampled clip frames.
See saved-work/2026-12-24-cpu-detector/README.md for provenance and reproduction.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import statistics
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'saved-work/2026-12-24-cpu-detector'
VIDEO = ROOT / 'web/examples/clip-132-134.mp4'
DYNAMIC = OUT / 'models/dynamic-960/yolov8n.onnx'
BASELINE = ROOT / 'models/yolov8n.onnx'
SOURCE = 'https://huggingface.co/unileon-robotics/YOLO8-ONNX/resolve/66e5888954d3454da709847e77b36df31f756aa9/dynamic/yolov8n.onnx'
DYNAMIC_SHA = '01d7aa04e4f6a21784ec5dee4b8377d4bd83bec2b85078c99815ec3d3093d49e'
CONFIGS = {'baseline': BASELINE, '960': OUT / 'models/static-960/yolov8n.onnx'}


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n')


def read(path):
    return json.loads(path.read_text())


def command(args):
    return subprocess.check_output(args, text=True, cwd=ROOT).strip()


def prepare():
    import numpy as np
    import onnx
    import onnxruntime as ort
    from onnxruntime.tools.onnx_model_utils import make_input_shape_fixed, fix_output_shapes
    assert sha(DYNAMIC) == DYNAMIC_SHA, 'Unexpected downloaded model'
    original = onnx.load(DYNAMIC)
    baseline = onnx.load(BASELINE)
    def weights(model):
        # Compare actual tensors, independent of graph names and serialization.
        return sorted((str(onnx.numpy_helper.to_array(t).dtype),
                       tuple(t.dims),
                       hashlib.sha256(onnx.numpy_helper.to_array(t).tobytes()).hexdigest())
                      for t in model.graph.initializer)
    learned = lambda model: {t.name: sha_tensor(onnx.numpy_helper.to_array(t))
                            for t in model.graph.initializer if '.weight' in t.name or '.bias' in t.name}
    baseline_weights, dynamic_weights = learned(baseline), learned(original)
    assert baseline_weights == dynamic_weights, 'Baseline and dynamic learned tensors differ'
    report = {'download_sha256': sha(DYNAMIC), 'baseline_sha256': sha(BASELINE),
              'onnx': onnx.__version__, 'onnxruntime': ort.__version__,
              'learned_tensor_count': len(baseline_weights),
              'baseline_dynamic_learned_tensors_identical': True, 'variants': {}}
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    dynamic_session = ort.InferenceSession(str(DYNAMIC), sess_options=options,
                                         providers=['CPUExecutionProvider'])
    for label, h, w in [('640', 480, 640), ('960', 544, 960)]:
        model = onnx.load(DYNAMIC)
        make_input_shape_fixed(model.graph, 'images', [1, 3, h, w])
        fix_output_shapes(model)
        onnx.checker.check_model(model)
        dest = OUT / f'models/static-{label}/yolov8n.onnx'
        dest.parent.mkdir(parents=True, exist_ok=True)
        onnx.save(model, dest)
        assert weights(original) == weights(model), 'Shape fixing changed an initializer'
        manifest = read(ROOT / 'models/manifest.json')
        manifest['models'][0].update(
            id=f'yolov8n-coco-unileon-static-{w}x{h}', version='66e5888954d3454da709847e77b36df31f756aa9-fixed',
            file='yolov8n.onnx', source=SOURCE, sha256=sha(dest), input=[1, 3, h, w],
            output=f'[1,84,{sum((h//s)*(w//s) for s in (8,16,32))}]',
            validation='Shape fixing checked against dynamic ONNX Runtime CPU. Not an accuracy validation.')
        save(dest.parent / 'manifest.json', manifest)
        session = ort.InferenceSession(str(dest), sess_options=options, providers=['CPUExecutionProvider'])
        values = (np.arange(3*h*w, dtype=np.int64) % 251).astype(np.float32).reshape(1,3,h,w)/np.float32(250)
        expected = dynamic_session.run(None, {'images': values})[0]
        actual = session.run(None, {'images': values})[0]
        np.testing.assert_allclose(actual, expected, rtol=.001, atol=.001)
        # Fixture is consumable by the existing actual Rust parity verifier.
        actual.astype('<f4').tofile(dest.parent / 'parity-output.f32')
        entry = manifest['models'][0]
        entry['parity_fixture_sha256'] = sha(dest.parent / 'parity-output.f32')
        entry['parity_source'] = 'ONNX Runtime ' + ort.__version__ + ', CPUExecutionProvider, deterministic input i%251 /250'
        save(dest.parent / 'manifest.json', manifest)
        result = {'model_sha256': sha(dest), 'input': [1,3,h,w], 'output': list(actual.shape),
                  'initializers_unchanged': True,
                  'dynamic_static_max_absolute_error': float(np.max(np.abs(actual-expected)))}
        if label == '640':
            bundled = ort.InferenceSession(str(BASELINE), sess_options=options, providers=['CPUExecutionProvider'])
            old = bundled.run(None, {'images': values})[0]
            np.testing.assert_allclose(actual, old, rtol=.001, atol=.001)
            result['bundled_static640_max_absolute_error'] = float(np.max(np.abs(actual-old)))
        report['variants'][label] = result
    save(OUT / 'model-verification.json', report)
    print(json.dumps(report, indent=2))


def sha_tensor(array):
    return [str(array.dtype), list(array.shape), hashlib.sha256(array.tobytes()).hexdigest()]


def validate_analysis(data):
    assert data['width'] == 960 and data['height'] == 540
    assert len(data['frames']) == 6
    for i, frame in enumerate(data['frames']):
        assert abs(frame['t'] - i/3) < 1e-8
        for det in frame['detections']:
            a,b,c,d = det['bbox']
            assert 0 <= a < c <= 1 and 0 <= b < d <= 1
    return [sum(d['class_id'] == 0 for d in f['detections']) for f in data['frames']]


def measure():
    started = time.perf_counter()
    binary = ROOT / 'engine/target/release/rallylab-engine'
    cpu = next(x.split(':',1)[1].strip() for x in Path('/proc/cpuinfo').read_text().splitlines() if x.startswith('model name'))
    inputs = {'protocol': 'cpu-detector-release/1', 'binary_sha256': sha(binary),
              'video_sha256': sha(VIDEO), 'models': {k: {'sha256': sha(v), 'manifest_sha256': sha(v.parent/'manifest.json')} for k,v in CONFIGS.items()},
              'cpu': cpu, 'platform': platform.platform(), 'affinity': sorted(os.sched_getaffinity(0)),
              'ffmpeg': command(['ffmpeg','-version']).splitlines()[0], 'rustc': command(['rustc','--version']),
              'parameters': {'start': 0, 'end': 2, 'fps': 3, 'confidence': .3, 'nms_iou': .45},
              'environment': {k:os.environ.get(k) for k in ('OMP_NUM_THREADS','RAYON_NUM_THREADS','TRACT_NUM_THREADS')},
              'order': ['baseline','960','960','baseline','baseline','960'], 'warmups_per_configuration': 1}
    key = hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()
    cache = OUT / 'cache-release' / (key + '.json')
    hit = cache.exists()
    if hit:
        entry = read(cache)
        payload = entry['payload']
        assert entry['sha256'] == hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest(), 'Cache integrity failure'
        assert payload['inputs'] == inputs
    else:
        runs = []
        def execute(label, phase, ordinal):
            dest = OUT / 'release-runs' / f'{phase}-{ordinal}-{label}.json'
            if dest.exists():
                raise RuntimeError(f'Existing uncached run {dest}; choose a fresh experiment directory')
            dest.parent.mkdir(parents=True, exist_ok=True)
            args = [str(binary), str(VIDEO), str(CONFIGS[label]), '0','2','3',str(dest)]
            begin = time.perf_counter()
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True)
            elapsed = time.perf_counter() - begin
            dest.with_suffix('.log').write_text(result.stderr)
            result.check_returncode()
            analysis = read(dest)
            counts = validate_analysis(analysis)
            assert analysis['provenance']['engine_source_sha256'] == sha(ROOT/'engine/src/lib.rs')
            return {'configuration': label, 'phase': phase, 'seconds': elapsed,
                    'path': str(dest.relative_to(OUT)), 'sha256': sha(dest), 'person_counts': counts}
        for i,k in enumerate(CONFIGS):
            runs.append(execute(k, 'warmup', i))
        for i,k in enumerate(inputs['order']):
            runs.append(execute(k, 'timed', i))
        payload = {'inputs': inputs, 'runs': runs}
        save(cache, {'payload': payload, 'sha256': hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest()})
    for run in payload['runs']:
        assert sha(OUT/run['path']) == run['sha256'], 'Raw run altered or missing'
    summary = {}
    for label in CONFIGS:
        selected = [r for r in payload['runs'] if r['configuration']==label and r['phase']=='timed']
        analyses = [read(OUT/r['path']) for r in selected]
        assert all(a['frames'] == analyses[0]['frames'] for a in analyses), 'Repeated detections changed'
        seconds = [r['seconds'] for r in selected]
        summary[label] = {'seconds': seconds, 'median_seconds': statistics.median(seconds),
                          'median_seconds_per_sampled_frame': statistics.median(seconds)/6,
                          'person_counts': selected[0]['person_counts'], 'detections': selected[0]['path']}
    save(OUT/'comparison.json', {'schema':'rallylab-cpu-detector-comparison/1',
         'scope':'Fresh Rust release process wall time; includes model load/graph optimization, ffprobe, FFmpeg resampling/scaling, inference, NMS, IoU tracking and JSON serialization; excludes Cargo/build, download, conversion, parity and visualization. OS page cache warmed. Not isolated network inference time or real-time video FPS.',
         'cache': {'hit':hit, 'key':key}, 'inputs':inputs, 'runs':payload['runs'], 'summary':summary,
         'request_seconds':time.perf_counter()-started, 'accuracy':None, 'quality_winner':None,
         'limitation':'Only six frames from one two-second compressed clip; no complete independent person annotations.'})
    print(json.dumps({'cache_hit':hit,'summary':summary},indent=2))


def render():
    os.environ.setdefault('MPLCONFIGDIR', '/tmp/rallylab-cpu-matplotlib')
    import numpy as np
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    report = read(OUT/'comparison.json')
    frame_dir = OUT/'frames'
    frame_dir.mkdir(exist_ok=True)
    # Same fps filter as the engine, before scale. Sampled timestamps are i/3.
    decoded = subprocess.check_output(['ffmpeg','-nostdin','-v','error','-noautorotate','-ss','0','-i',str(VIDEO),
        '-t','2','-map','0:v:0','-an','-sn','-vf','fps=3:start_time=0','-pix_fmt','rgb24','-f','rawvideo','pipe:1'])
    frames = np.frombuffer(decoded,dtype=np.uint8).reshape(-1,540,960,3)
    assert len(frames)==6
    data = {k:read(OUT/v['detections']) for k,v in report['summary'].items()}
    figures = OUT/'figures'
    figures.mkdir(exist_ok=True)
    def panel(ax, image, detections, label, zoom=False):
        ax.imshow(image, interpolation='nearest')
        for n,d in enumerate(x for x in detections if x['class_id']==0):
            x1,y1,x2,y2 = np.array(d['bbox'])*[960,540,960,540]
            ax.add_patch(Rectangle((x1,y1),x2-x1,y2-y1,fill=False,edgecolor='#00ffb7',linewidth=1.5))
            ax.text(x1,y1-2,str(n+1),color='white',fontsize=8,
                    bbox={'facecolor':'#09243b','alpha':.85,'pad':1,'edgecolor':'none'},clip_on=True)
        if zoom:
            ax.set_xlim(190,760); ax.set_ylim(345,170)
        else:
            ax.set_xlim(0,960); ax.set_ylim(540,0)
            ax.add_patch(Rectangle((190,170),570,175,fill=False,edgecolor='#ffcb55',linestyle='--',linewidth=1))
        ax.set_title(label, fontsize=11,loc='left')
        ax.set_axis_off()
    selection=[]
    # Fixed beginning/middle/end selection, not selected by favorable result.
    for index in (0,3,5):
        plt.imsave(frame_dir/f'frame-{index:02}.png',frames[index])
        fig,axes = plt.subplots(2,2,figsize=(19.2,9.7),gridspec_kw={'height_ratios':[540,220]})
        for col,(label,description) in enumerate([('baseline','Baseline 640 x 480'),('960','Variante 960 x 544')]):
            ds=data[label]['frames'][index]['detections']
            count=sum(d['class_id']==0 for d in ds)
            panel(axes[0,col],frames[index],ds,f'{description} — {count} riquadri persona')
            panel(axes[1,col],frames[index],ds,'Dettaglio identico della zona lontana',True)
        fig.suptitle(f'Clip {index/3:.3f} s | originale {132+index/3:.3f} s — stesso frame, soglia 0.30, NMS 0.45',fontsize=14)
        fig.text(.5,.015,'Numeri = riquadri locali alla figura, non identità. Verde: rilevamenti grezzi. Giallo: zona ingrandita. Qualità da verificare.',ha='center',fontsize=10)
        fig.subplots_adjust(left=.01,right=.99,top=.93,bottom=.055,wspace=.015,hspace=.13)
        dest=figures/f'confronto-{index:02}.png'
        fig.savefig(dest,dpi=130)
        plt.close(fig)
        selection.append({'frame':index,'clip_seconds':index/3,'source_seconds':132+index/3,
                          'source_frame_sha256':hashlib.sha256(frames[index].tobytes()).hexdigest(),
                          'figure':str(dest.relative_to(OUT))})
    save(OUT/'selected-frames.json',{'selection':'Fixed beginning, middle, end: indices 0,3,5 of six; no quality-based cherry picking', 'frames':selection})
    # All six timestamps remain accessible, including the variant's lower count.
    fig,axes=plt.subplots(6,2,figsize=(16,28))
    for i in range(6):
        for col,label in enumerate(CONFIGS):
            panel(axes[i,col],frames[i],data[label]['frames'][i]['detections'],f'{label} | clip {i/3:.3f} s | persone {report["summary"][label]["person_counts"][i]}')
    fig.tight_layout()
    fig.savefig(figures/'tutti-i-sei-istanti.jpg',dpi=115)
    plt.close(fig)
    rows=''.join(f'<tr><td>{name}</td><td>{v["median_seconds"]:.3f} s</td><td>{v["median_seconds_per_sampled_frame"]:.3f} s</td><td>{", ".join(map(str,v["person_counts"]))}</td></tr>' for name,v in report['summary'].items())
    sections=''.join(f'<section><h2>Clip {x["clip_seconds"]:.3f} s · originale {x["source_seconds"]:.3f} s</h2><a href="{x["figure"]}"><img src="{x["figure"]}" alt="Riquadri baseline e variante, foto completa e dettaglio lontano"></a><p>Controlla: persone visibili senza riquadro, riquadri su oggetti senza persone, persone esterne al gioco, riquadri duplicati o tagliati. Puoi riferirti ai numeri locali della figura; non servono maglie o formazioni.</p></section>' for x in selection)
    (OUT/'confronto.html').write_text('''<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RallyLab · prova rilevatore CPU</title>
<style>body{font:17px/1.5 system-ui;background:#f4f6fa;color:#17283d;max-width:1600px;margin:32px auto;padding:0 20px}h1,h2{line-height:1.2}section{margin:40px 0;background:white;padding:18px;border-radius:12px}img{width:100%;height:auto}table{border-collapse:collapse;background:white}td,th{padding:10px 18px;text-align:left;border-bottom:1px solid #d5dbe5}a{color:#1751a9}.note{max-width:1000px}code{font-size:.9em}</style>
<h1>Prova concreta del rilevatore su CPU</h1><p class="note">Stesso YOLOv8n COCO e stessi pesi: baseline 640×480, variante statica 960×544. Stessa clip 960×540, sei istanti tra 0 e 1,667 s, soglia 0,30 e NMS 0,45. Solo riquadri persona grezzi. Nessuna formazione, calibrazione o annotazione precedente applicata.</p>
<p class="note"><strong>Qualità da verificare:</strong> più riquadri non significa maggiore accuratezza. Nessun riferimento completo e nessun vincitore dichiarato. I tempi riguardano il processo Rust release completo, incluso caricamento modello, FFmpeg e salvataggio; non la sola rete.</p>
<table><tr><th>Configurazione</th><th>Mediana su 6 frame</th><th>Mediana / frame</th><th>Persone ai sei istanti</th></tr>'''+rows+'''</table><p>Tre esecuzioni misurate per configurazione, dopo un avvio di riscaldamento ciascuna. Ordine alternato. <a href="comparison.json">Misure grezze e hardware</a> · <a href="README.md">Protocollo e riproduzione</a> · <a href="figures/tutti-i-sei-istanti.jpg">Tutti i sei istanti</a></p>
<p class="note">Tre immagini scelte prima del confronto qualitativo: inizio, centro e fine. Clic sull'immagine per la dimensione completa. I numeri accanto ai riquadri sono solo riferimenti locali e non identificano atlete.</p>'''+sections+'</html>')
    print('Rendered three comparison figures and six-frame contact sheet.')


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['prepare','measure','render'])
    action=parser.parse_args().action
    {'prepare':prepare,'measure':measure,'render':render}[action]()
