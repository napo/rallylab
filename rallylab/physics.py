"""Fit ballistic 3D flight to image observations, refusing ill-conditioned fits."""
import numpy as np
from scipy.optimize import least_squares
from .geometry import project, transform
G=9.81

def positions(p0,v0,t):
    t=np.asarray(t,float).reshape(-1,1)
    return np.asarray(p0,float)+t*np.asarray(v0,float)+.5*t*t*np.array([0.,-G,0.])

def fit_flight(observations, calibration, max_rmse=8.):
    camera=calibration.get('camera')
    if not camera or len(observations)<6: return None
    times=np.array([p['t'] for p in observations]);uv=np.array([[p['x'],p['y']] for p in observations])
    times=times-times[0]
    if times[-1]<.12 or np.any(np.diff(times)<=0): return None
    # Floor projections are INITIAL GUESSES only; airborne points are never floor homographies.
    floor=transform(calibration['floor_inverse'],uv)
    initial=np.r_[np.clip([floor[0,0],2.,floor[0,1]],[-12,.11,-18],[12,12,18]),
                  np.clip([(floor[-1,0]-floor[0,0])/times[-1],1.,(floor[-1,1]-floor[0,1])/times[-1]],-35,35)]
    weights=np.sqrt(np.clip([p.get('score',1) for p in observations],.1,1))[:,None]
    def residual(q):return ((project(camera,positions(q[:3],q[3:],times))-uv)*weights).ravel()
    fit=least_squares(residual,initial,bounds=([-12,.105,-18,-45,-45,-45],[12,12,18,45,45,45]),loss='soft_l1',f_scale=3,max_nfev=1500)
    path=positions(fit.x[:3],fit.x[3:],np.linspace(0,times[-1],40));error=np.linalg.norm(project(camera,positions(fit.x[:3],fit.x[3:],times))-uv,axis=1)
    sv=np.linalg.svd(fit.jac,compute_uv=False);condition=float(sv[0]/max(sv[-1],1e-15))
    depth=(path@np.asarray(camera['R']).T+camera['t'])[:,2]
    rmse=float(np.sqrt(np.mean(error**2)))
    if not fit.success or rmse>max_rmse or path[:,1].min()<.07 or path[:,1].max()>12 or condition>1e8 or np.any(depth<=0):return None
    return {'t0':float(observations[0]['t']),'t1':float(observations[-1]['t']),
            'p0':fit.x[:3].tolist(),'v0':fit.x[3:].tolist(),'status':'estimated',
            'pixel_rmse':rmse,'condition_number':condition,'samples':len(observations),
            'warning':'Single-camera model fit, not a validated height/speed measurement'}

def split_observations(points,max_gap=.30):
    """Preserve missing intervals instead of inventing ball observations."""
    groups=[]
    for p in sorted(points,key=lambda x:x['t']):
        if not groups or p['t']-groups[-1][-1]['t']>max_gap:groups.append([])
        if groups[-1] and p['t']<=groups[-1][-1]['t']:continue
        groups[-1].append(p)
    return groups

def reconstruct_flights(points,calibration,max_rmse=8.):
    """Recursive model checking. Splits are candidates, never asserted player contacts."""
    flights=[]
    def fit_piece(part,depth=0):
        if len(part)<6:return
        fit=fit_flight(part,calibration,max_rmse)
        if fit:flights.append(fit);return
        if depth>=6 or len(part)<12:return
        mid=len(part)//2;fit_piece(part[:mid+1],depth+1);fit_piece(part[mid:],depth+1)
    for group in split_observations(points):fit_piece(group)
    return sorted(flights,key=lambda f:f['t0'])
