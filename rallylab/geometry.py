"""Camera and floor-plane geometry; x across court, y up, z to near half."""
import numpy as np
from scipy.spatial.transform import Rotation
from scipy.optimize import least_squares

COURT = np.array([[-4.5,0,-9],[4.5,0,-9],[4.5,0,9],[-4.5,0,9],[-4.5,0,0],[4.5,0,0]], dtype=float)

def _normalize(points):
    p = np.asarray(points, float)
    center = p.mean(0)
    scale = np.sqrt(2) / max(np.linalg.norm(p-center, axis=1).mean(), 1e-12)
    T = np.array([[scale,0,-scale*center[0]],[0,scale,-scale*center[1]],[0,0,1]])
    return (np.c_[p,np.ones(len(p))] @ T.T)[:,:2], T

def homography(world_xz, pixels):
    src, dst = np.asarray(world_xz,float), np.asarray(pixels,float)
    if src.shape != dst.shape or src.ndim != 2 or src.shape[1] != 2 or len(src)<4:
        raise ValueError('At least four matching world/pixel points are required')
    if not np.isfinite(src).all() or not np.isfinite(dst).all():
        raise ValueError('Non-finite calibration point')
    a, Ta = _normalize(src); b, Tb = _normalize(dst)
    A=[]
    for (x,z),(u,v) in zip(a,b):
        A.extend([[-x,-z,-1,0,0,0,u*x,u*z,u],[0,0,0,-x,-z,-1,v*x,v*z,v]])
    A=np.asarray(A); _,sing,V=np.linalg.svd(A,full_matrices=True)
    if np.linalg.matrix_rank(A)<8: raise ValueError('Degenerate/collinear calibration')
    H=np.linalg.inv(Tb) @ V[-1].reshape(3,3) @ Ta
    if abs(H[2,2])<1e-10: raise ValueError('Unstable homography')
    return H/H[2,2]

def transform(H, xy):
    p=np.asarray(xy,float); one=p.ndim==1; p=np.atleast_2d(p)
    q=np.c_[p,np.ones(len(p))] @ np.asarray(H).T
    den=q[:,2:3]
    if np.any(np.abs(den)<1e-10): raise ValueError('Point on plane horizon')
    out=q[:,:2]/den
    return out[0] if one else out

def project(camera, xyz):
    p=np.atleast_2d(np.asarray(xyz,float))
    q=p @ np.asarray(camera['R']).T + np.asarray(camera['t'])
    den=q[:,2:3]
    # Keep residuals finite during optimization; physical validation rejects behind-camera solutions.
    den=np.where(np.abs(den)<1e-7,1e-7,den)
    h=q @ np.asarray(camera['K']).T
    return h[:,:2]/den

def calibrate(pixels, width, height, net_height=2.24, intrinsics=None):
    """Six ordered floor points, optionally two net-top points. No guessed corners."""
    uv=np.asarray(pixels,float)
    if uv.shape not in [(6,2),(8,2)]: raise ValueError('Expected six court keypoints or eight with net top')
    H=homography(COURT[:,[0,2]],uv[:6])
    plane_error=float(np.sqrt(np.mean((transform(H,COURT[:,[0,2]])-uv[:6])**2)))
    result={'floor_H':H.tolist(),'floor_inverse':np.linalg.inv(H).tolist(),
            'pixel_rmse':plane_error,'status':'estimated_unvalidated','camera':None}
    if plane_error>max(5,width*.01):
        result['warning']='Court correspondences inconsistent with one plane'; return result
    cx,cy=width/2,height/2
    if intrinsics is None:
        a,b=H[:,0],H[:,1]
        den=a[2]*b[2]
        numerator=(a[0]-cx*a[2])*(b[0]-cx*b[2])+(a[1]-cy*a[2])*(b[1]-cy*b[2])
        f2=-numerator/den if abs(den)>1e-12 else -1
        if f2<=0 or not (.2*width < np.sqrt(f2) < 6*width):
            result['warning']='Intrinsics not identifiable: exporting floor positions only'; return result
        K=np.array([[np.sqrt(f2),0,cx],[0,np.sqrt(f2),cy],[0,0,1.]])
        intrinsic_status='estimated_square_pixels_zero_distortion'
    else:
        K=np.asarray(intrinsics,float)
        if K.shape!=(3,3): raise ValueError('K must be 3 by 3')
        intrinsic_status='supplied_intrinsics'
    kh=np.linalg.inv(K) @ H
    scale=2/(np.linalg.norm(kh[:,0])+np.linalg.norm(kh[:,1]))
    camera=None
    for sign in [1,-1]:
        rx=sign*scale*kh[:,0]; rz=sign*scale*kh[:,1]; ry=np.cross(rz,rx)
        R0=np.column_stack([rx,ry,rz]); U,_,V=np.linalg.svd(R0); R=U@V
        if np.linalg.det(R)<0: continue
        t=sign*scale*kh[:,2]; C=-R.T@t
        depths=(COURT@R.T+t)[:,2]
        if C[1]>0 and np.all(depths>0):
            camera={'K':K.tolist(),'R':R.tolist(),'t':t.tolist(),'center':C.tolist(),
                    'intrinsics_status':intrinsic_status,'distortion_status':'not_estimated'};break
    if camera is None:
        result['warning']='No physically valid above-floor camera solution'; return result
    if len(uv)==8:
        xyz=np.vstack([COURT,[[-4.5,net_height,0],[4.5,net_height,0]]])
        x0=np.r_[Rotation.from_matrix(camera['R']).as_rotvec(),camera['t'],np.log(K[0,0])]
        def residual(q):
            kk=K.copy();kk[0,0]=kk[1,1]=np.exp(q[6])
            cc={'K':kk,'R':Rotation.from_rotvec(q[:3]).as_matrix(),'t':q[3:6]}
            return (project(cc,xyz)-uv).ravel()
        fit=least_squares(residual,x0,loss='soft_l1',f_scale=3,max_nfev=1000)
        kk=K.copy();kk[0,0]=kk[1,1]=np.exp(fit.x[6]); rr=Rotation.from_rotvec(fit.x[:3]).as_matrix();tt=fit.x[3:6]
        center=-rr.T@tt;depths=(xyz@rr.T+tt)[:,2];rmse=float(np.sqrt(np.mean(residual(fit.x)**2)))
        if fit.success and center[1]>0 and np.all(depths>0) and rmse<max(5,width*.01):
            camera.update(K=kk.tolist(),R=rr.tolist(),t=tt.tolist(),center=center.tolist(),net_reprojection_rmse=rmse)
    result['camera']=camera
    return result
