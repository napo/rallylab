import unittest,tempfile,json
from pathlib import Path
import numpy as np
from rallylab.geometry import COURT,project,calibrate,homography,transform
from rallylab.physics import positions,fit_flight,split_observations
from rallylab.tracking import assign_players
from rallylab.audio import contact_candidates
from rallylab.cli import parse_time
from rallylab.export import export_replay

class GeometryTests(unittest.TestCase):
    def setUp(self):
        center=np.array([12.,10.,18.]);forward=-center/np.linalg.norm(center);right=np.cross(forward,[0,1,0]);right/=np.linalg.norm(right);down=np.cross(forward,right)
        R=np.stack([right,down,forward]);K=np.array([[1100.,0,640],[0,1100.,360],[0,0,1]])
        self.camera={'K':K.tolist(),'R':R.tolist(),'t':(-R@center).tolist()}
        self.uv=project(self.camera,COURT)
    def test_floor_roundtrip(self):
        H=homography(COURT[:,[0,2]],self.uv)
        np.testing.assert_allclose(transform(np.linalg.inv(H),self.uv),COURT[:,[0,2]],atol=1e-7)
    def test_camera_calibration(self):
        c=calibrate(self.uv,1280,720,intrinsics=self.camera['K'])
        self.assertIsNotNone(c['camera'])
        np.testing.assert_allclose(project(c['camera'],COURT),self.uv,atol=1e-6)
        self.assertGreater(c['camera']['center'][1],0)
    def test_ballistic_recovery(self):
        c=calibrate(self.uv,1280,720,intrinsics=self.camera['K']);t=np.linspace(0,.7,20);p=positions([-1,2,-3],[2,5,8],t);uv=project(self.camera,p)
        obs=[{'t':float(ti),'x':float(u),'y':float(v),'score':1} for ti,(u,v) in zip(t,uv)]
        f=fit_flight(obs,c)
        self.assertIsNotNone(f);np.testing.assert_allclose(f['p0'],[-1,2,-3],atol=1e-3);np.testing.assert_allclose(f['v0'],[2,5,8],atol=1e-3)
    def test_degenerate_calibration_rejected(self):
        with self.assertRaises(ValueError):homography([[i,0] for i in range(4)],[[i,1] for i in range(4)])

class IntegrityTests(unittest.TestCase):
    def test_six_slots_per_half_and_no_invented_missing_detection(self):
        people=[]
        for side in (-1,1):
            for i,(x,z) in enumerate([(-3,1),(0,1),(3,1),(-3,5),(0,5),(3,5)]):
                people.append({'foot':[x,side*z],'bbox':[0,0,1,1],'score':.9,'tracker_id':len(people)+1,'jersey_bgr':[30,50,80]})
        frames=[{'t':0,'people':people},{'t':.1,'people':people},{'t':.2,'people':people[:-1]}]
        players,tracks,assign=assign_players(frames,{'floor_inverse':np.eye(3).tolist()})
        self.assertEqual(len(players),12);self.assertEqual(assign[0]['counts'],{'near':6,'far':6});self.assertEqual(assign[2]['counts']['near'],5)
        self.assertEqual(sum(len(x) for x in tracks.values()),35)
        self.assertTrue(all(p['number'] is None for p in players))
    def test_no_audio_means_no_contacts(self):
        self.assertEqual(contact_candidates('not-needed.mp4',0,10,False),{'status':'no_audio_stream','candidates':[]})
    def test_missing_ball_observations_stay_separate(self):
        groups=split_observations([{'t':t} for t in (0,.1,.2,2,2.1)])
        self.assertEqual(list(map(len,groups)),[3,2])
    def test_time_parser(self):
        self.assertEqual(parse_time('02:12'),132);self.assertEqual(parse_time('28:14'),1694)
    def test_export_never_uses_manual_demo_data(self):
        root=Path(__file__).resolve().parents[1]
        session={'schema':'rallylab/2','metadata':{'hasAudio':False},'events':[],'players':[],'tracks':{},'ballNodes':[],'ballFlights':[],'ballImages':[],'coverage':[],'segments':[]}
        with tempfile.TemporaryDirectory() as d:
            out=export_replay(root,session,'unused',0,2,Path(d)/'replay',False)
            text=(out/'data.mjs').read_text();self.assertIn('"players": []',text);self.assertNotIn('Battuta iniziale probabile',text)
            app=(out/'app.mjs').read_text();self.assertNotIn('if(id===\'N2\')j=jump',app)
            # Keep JS artifact for syntax validation by Node in test runner.
            import subprocess
            subprocess.run(['node','--check',str(out/'app.mjs')],check=True,capture_output=True)

if __name__=='__main__':unittest.main()
