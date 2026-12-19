"""Sound transients are candidate contacts, never automatic contact labels."""
import subprocess, numpy as np
from scipy.signal import find_peaks

def contact_candidates(video,start,end,has_audio,rate=16000):
    if not has_audio:return {'status':'no_audio_stream','candidates':[]}
    proc=subprocess.run(['ffmpeg','-v','error','-ss',str(start),'-i',str(video),'-t',str(end-start),'-vn','-ac','1','-ar',str(rate),'-f','f32le','pipe:1'],check=True,capture_output=True)
    data=np.frombuffer(proc.stdout,dtype='<f4');hop=160;window=320
    if len(data)<window:return {'status':'empty','candidates':[]}
    count=(len(data)-window)//hop+1
    frames=np.lib.stride_tricks.as_strided(data,shape=(count,window),strides=(data.strides[0]*hop,data.strides[0]),writeable=False)
    rms=np.sqrt(np.mean(frames**2,axis=1)+1e-12)
    flux=np.maximum(0,np.diff(np.log(rms+1e-6),prepend=np.log(rms[0]+1e-6)))
    med=np.median(flux);mad=np.median(np.abs(flux-med));threshold=max(.35,med+6*mad)
    idx,_=find_peaks(flux,height=threshold,distance=int(.1*rate/hop))
    return {'status':'candidate_transients_only','candidates':[{'t':float((i*hop+window/2)/rate),'score':float(min(1,flux[i]/(2*threshold))),'status':'uncertain','note':'Could be ball, whistle, speech, shoes, clap or background noise'} for i in idx]}
