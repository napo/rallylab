"""Build a local replay from computed data; never fall back to the authored demo."""
from pathlib import Path
import json,shutil,re

def export_replay(root,session,video,start,end,output,include_video=True):
    root=Path(root);output=Path(output).resolve()
    if output==root/'web':raise ValueError('Refusing to overwrite source web directory')
    output.mkdir(parents=True,exist_ok=True)
    for source in (root/'web').iterdir():
        if source.name in ('media','data.mjs'):continue
        target=output/source.name
        if source.is_dir():shutil.copytree(source,target,dirs_exist_ok=True)
        else:shutil.copy2(source,target)
    (output/'session.json').write_text(json.dumps(session,indent=2,allow_nan=False),encoding='utf-8')
    runtime=Path(__file__).with_name('runtime.mjs').read_text(encoding='utf-8')
    (output/'data.mjs').write_text('const DATA='+json.dumps(session,allow_nan=False)+';\n'+runtime,encoding='utf-8')
    html=(output/'index.html').read_text()
    html=html.replace('Primo scambio','Intervallo analizzato').replace('primo scambio','intervallo analizzato')
    html=html.replace('02:12–28:14',f'{start/60:.2f}–{end/60:.2f} min').replace('02:12–02:20.5','solo dove vi sono dati').replace('8 eventi',f'{len(session["events"])} candidati')
    html=html.replace('Lato lontano dalla telecamera','Da verificare').replace('Palla a terra nel campo vicino prima dell’ultimo tuffo. Muro e copertura precedenti hanno contatti parzialmente nascosti.','Nessun punto assegnato automaticamente. Controllare il video e il referto.').replace('DEDOTTO','NON VERIFICATO')
    html=re.sub(r'<dialog id="help">.*?</dialog>','''<dialog id="help"><button class="close" id="closeHelp" aria-label="Chiudi">×</button><h2>Ricostruzione automatica sperimentale</h2><p>Le posizioni sul piano derivano da punti-piede e calibrazione. Gli ID sono associazioni provvisorie, non numeri di maglia. Le pose del corpo sono procedurali, non pose 3D recuperate dal video.</p><p>Il tracking può perdere atlete e palla. I vuoti sono lasciati vuoti. Le traiettorie sono fit balistici, non misure esatte; non vengono estese arbitrariamente fuori campo.</p><p>I contatti sono candidati euristici. Fischi, scarpe e applausi possono produrre falsi contatti audio. Nessun punto è assegnato in automatico.</p><p>Una calibrazione errata produce misure errate: controllare report.json, le corrispondenze del campo e gli errori di riproiezione.</p><label>Altezza rete di riferimento <select id="netHeight"><option value="2.24">2.24 m</option><option value="2.43">2.43 m</option></select></label></dialog>''',html,flags=re.S)
    if not session['metadata']['hasAudio']:html=html.replace('Audio assente nel file','Audio assente nel file')
    else:html=html.replace('Audio assente nel file','Audio: transienti candidati, da verificare')
    html=html.replace('compresso.mp4 · 12 dicembre 2026 · ripresa fissa','Analisi automatica · identità e metrica da validare')
    (output/'index.html').write_text(html,encoding='utf-8')
    app=(output/'app.mjs').read_text()
    app=app.replace("scope==='pilot'?8.5:META.duration","scope==='pilot'?META.duration:META.duration")
    app=app.replace('t-SEGMENTS[segmentIndex].start+(segmentIndex===0?.066016:0)','t-SEGMENTS[segmentIndex].start')
    app=app.replace('video.currentTime+SEGMENTS[segmentIndex].start-(segmentIndex===0?.066016:0)','video.currentTime+SEGMENTS[segmentIndex].start')
    app=app.replace("'8.5 s di ricostruzione preliminare'","'Ricostruzione automatica sperimentale'").replace("'Ricostruzione disponibile solo nei primi 8.5 s'","'Posizioni mancanti non ricostruite'")
    # Export computed data rather than the demo and retain fitted flight parameters.
    app=app.replace("localOriginal?60:30", "localOriginal?META.sourceFPS:30")
    app=app.replace("ctx.strokeStyle='#4bffcb'", "ctx.strokeStyle='#ffce78'").replace("ctx.fillStyle='#89ffdc'", "ctx.fillStyle='#ffce78'").replace('Palla · fotogramma','Palla · candidata')
    app=app.replace("'Only first 8.5 s reconstructed'","'Automatic, unvalidated reconstruction; gaps are retained'")
    # Remove all sample-specific action timestamps. Procedural motion uses inferred candidates.
    a=app.index('let j=0;if(id===');b=app.index('const crouch=',a)
    app=app[:a]+"""let j=0;const ev=EVENTS.filter(e=>e.player===id).reduce((a,e)=>!a||Math.abs(e.t-t)<Math.abs(a.t-t)?e:a,null);if(ev&&['set','spike','block'].includes(ev.type))j=jump(t,ev.t-.35,ev.t+.35,ev.type==='set'?.45:.75);const dive=0,sit=0;"""+app[b:]
    app=re.sub(r"const crouch=.*?;r\.body\.position\.y=",'const crouch=.11;r.body.position.y=',app,count=1)
    app=re.sub(r"if\(id==='N4'&&t<3\).*?r\.body\.rotation\.set",'r.body.rotation.set',app,count=1,flags=re.S)
    app=app.replace("if((id==='F1'||id==='F2')&&Math.abs(t-5.98)<.22)handTarget=worldToLocal([r.root.position.x,2.88,0]);",'')
    app=app.replace('Math.max(BALL_NODES[0].t,t-2.7)','Math.max(0,t-2.7)')
    app=app.replace("app.mjs'","app.mjs'")
    app=app.replace("ballModel:{status:'estimated',nodes:BALL_NODES}","ballModel:{status:'estimated',nodes:BALL_NODES,flights:META.ballFlights||[]}")
    app=app.replace("Vicine ${count('near')} · Lontane ${count('far')}", "Rilevate ${count('near')}/6 · ${count('far')}/6")
    app=app.replace("const w=wrap.clientWidth", "const w=wrap.clientWidth")
    if session['metadata']['hasAudio']:
        html=(output/'index.html').read_text().replace('<button id="helpBtn"', '<button id="audioToggle">Attiva audio</button><button id="helpBtn"')
        (output/'index.html').write_text(html,encoding='utf-8')
        app+="\n$('#audioToggle').onclick=()=>{video.muted=!video.muted;$('#audioToggle').textContent=video.muted?'Attiva audio':'Silenzia audio'};\n"
    (output/'app.mjs').write_text(app,encoding='utf-8')
    if include_video:
        import subprocess
        subprocess.run(['ffmpeg','-v','error','-ss',str(start),'-i',str(video),'-t',str(end-start),'-vf','scale=960:-2','-r','30','-c:v','libx264','-preset','veryfast','-crf','25','-map','0:v:0','-map','0:a?','-c:a','aac','-b:a','128k','-movflags','+faststart','-y',str(output/'input.mp4')],check=True)
    return output
