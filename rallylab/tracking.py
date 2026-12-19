"""Conservative slot assignment and ball association. Missing slots stay missing."""
import numpy as np
from scipy.optimize import linear_sum_assignment
from .geometry import transform

def assign_players(frames,calibration,max_gap=.4):
    # Six slots per HALF. Real identities and substitutions require validation.
    slots={f'{team}{i}':{'p':None,'v':np.zeros(2),'last':-1e9,'tracker_id':None,'color':None} for team in ('N','F') for i in range(1,7)}
    tracks={id:[] for id in slots};colors={id:[] for id in slots};frames_out=[]
    for frame in frames:
        t=frame['t'];candidates={'N':[],'F':[]}
        for d in frame['people']:
            try:p=transform(calibration['floor_inverse'],d['foot'])
            except ValueError:continue
            if abs(p[0])>5.3 or abs(p[1])>11:continue
            c=dict(d,world=p);candidates['N' if p[1]>=0 else 'F'].append(c)
        assigned={}
        for team in ('N','F'):
            detections=sorted(candidates[team],key=lambda d:-d['score'])[:10]
            ids=[f'{team}{i}' for i in range(1,7)]
            active=[id for id in ids if t-slots[id]['last']<=max_gap]
            used=set()
            if active and detections:
                costs=np.zeros((len(active),len(detections)))
                for i,id in enumerate(active):
                    s=slots[id];dt=t-s['last'];pred=s['p']+np.clip(s['v'],-8,8)*dt
                    for j,d in enumerate(detections):
                        distance=np.linalg.norm(d['world']-pred);appearance=np.linalg.norm(np.asarray(d['jersey_bgr'])-s['color'])/180
                        bonus=.3 if d['tracker_id'] is not None and d['tracker_id']==s['tracker_id'] else 0
                        costs[i,j]=distance+.25*appearance-bonus
                rows,cols=linear_sum_assignment(costs)
                for i,j in zip(rows,cols):
                    id=active[i];s=slots[id];gate=.55+8*(t-s['last'])
                    if np.linalg.norm(detections[j]['world']-s['p'])<=gate and costs[i,j]<gate+.5:
                        assigned[id]=detections[j];used.add(j)
            empty=[id for id in ids if id not in assigned and t-slots[id]['last']>max_gap]
            # Reacquisition can reassign an identity; explicitly keep status provisional.
            unused=[j for j in range(len(detections)) if j not in used]
            for id,j in zip(empty,unused):assigned[id]=detections[j]
        for id,d in assigned.items():
            s=slots[id];dt=t-s['last'];v=(d['world']-s['p'])/dt if s['p'] is not None and 0<dt<=max_gap else np.zeros(2)
            slots[id]={'p':d['world'],'v':v,'last':t,'tracker_id':d['tracker_id'],'color':np.asarray(d['jersey_bgr'])}
            tracks[id].append([float(t),float(d['world'][0]),float(d['world'][1])]);colors[id].append(d['jersey_bgr'])
        frames_out.append({'t':t,'assigned':{id:{'bbox':d['bbox'],'score':d['score'],'world':d['world'].tolist(),'tracker_id':d['tracker_id']} for id,d in assigned.items()},'counts':{'near':sum(id.startswith('N') for id in assigned),'far':sum(id.startswith('F') for id in assigned)}})
    players=[]
    for id in slots:
        bgr=np.median(colors[id],axis=0).astype(int).tolist() if colors[id] else [90,90,90]
        color='#'+''.join(f'{v:02x}' for v in bgr[::-1])
        players.append({'id':id,'team':'near' if id[0]=='N' else 'far','role':'Associazione automatica provvisoria','number':None,'color':color,'identity_status':'unvalidated_half_slot'})
    return players,tracks,frames_out

def associate_ball(frames,width,height,max_gap=.25):
    points=[];history=[]
    for f in frames:
        t=f['t'];candidates=f.get('ball_candidates',[])
        if not candidates:continue
        recent=[p for p in history if t-p['t']<=max_gap]
        chosen=None
        if recent:
            prev=recent[-1];pred=np.array([prev['x'],prev['y']],float)
            if len(recent)>=2:
                a=recent[-2];dt=prev['t']-a['t']
                if dt>0:pred+=(np.array([prev['x']-a['x'],prev['y']-a['y']])/dt)*(t-prev['t'])
            gate=max(35,width*1.1*(t-prev['t']))
            allowed=[c for c in candidates if np.linalg.norm(np.array([c['x'],c['y']])-pred)<gate]
            if allowed:chosen=min(allowed,key=lambda c:np.linalg.norm(np.array([c['x'],c['y']])-pred)-15*c['score'])
        else:
            # Low-confidence motion detections need temporal confirmation below.
            chosen=max(candidates,key=lambda c:c['score'])
        if chosen:
            p={**chosen,'t':t};history.append(p)
            if len(history)>5:history.pop(0)
            points.append(p)
    # Remove isolated one/two-frame detections. No interpolation across missing intervals.
    groups=[]
    for p in points:
        if not groups or p['t']-groups[-1][-1]['t']>max_gap:groups.append([])
        groups[-1].append(p)
    return [p for group in groups if len(group)>=3 for p in group]

def event_candidates(flights,observations,assignments,audio,net_height=2.24):
    """Only candidate labels. A fit boundary alone does not establish a ball contact."""
    events=[]
    for flight in flights[1:]:
        t=flight['t0'];near=min(observations,key=lambda p:abs(p['t']-t),default=None)
        frame=min(assignments,key=lambda f:abs(f['t']-t),default=None)
        if near is None or frame is None:continue
        distances=[]
        for id,d in frame['assigned'].items():
            x1,y1,x2,y2=d['bbox'];dx=max(x1-near['x'],0,near['x']-x2);dy=max(y1-near['y'],0,near['y']-y2)
            distances.append((np.hypot(dx,dy),id))
        if not distances:continue
        distance,id=min(distances)
        if distance>50:continue
        p=np.asarray(flight['p0']);v=np.asarray(flight['v0']);kind='contact';title='Contatto candidato'
        if p[1]<1.4:kind='dig';title='Bagher / difesa possibile'
        elif abs(p[2])<2 and v[1]>2:kind='set';title='Alzata possibile'
        elif abs(p[2])<1.5 and p[1]>net_height:kind='spike';title='Attacco / muro da distinguere'
        sounds=[s for s in audio['candidates'] if abs(s['t']-t)<.1]
        events.append({'t':t,'type':kind,'title':title,'player':id,'status':'uncertain','window':[max(0,t-.15),t+.15],
                       'audio_candidate':bool(sounds),'detail':'Confine di un fit balistico vicino a una figura; classificazione euristica da verificare. Nessuna assegnazione automatica del punto.'})
    return events
