import json
import tempfile
import unittest
from pathlib import Path
from common import read_config, digest, verify_dataset


class ToolingTests(unittest.TestCase):
    def test_configuration_rejects_bad_size_and_cpu_training(self):
        original = json.loads((Path(__file__).parent / 'config.json').read_text())
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'config.json'
            path.write_text(json.dumps(original))
            self.assertEqual(read_config(path)['seed'], 42)
            for key, value in [('imgsz', 641), ('batch', 0), ('device', 'cpu'), ('deterministic', False)]:
                broken = {**original, key: value}
                path.write_text(json.dumps(broken))
                with self.assertRaises(ValueError):
                    read_config(path)

    def test_dataset_checksums_and_heldout_separation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = root / 'data.yaml'
            data.write_text('fixture')
            snapshot = {'manifest': {'schema': 'rallylab-dataset/1', 'groups': [
                {'capture_session': 'one', 'split': 'train'},
                {'capture_session': 'two', 'split': 'validation'},
                {'capture_session': 'three', 'split': 'evaluation'}]},
                'records': [{'split': 'train', 'complete': True}, {'split': 'validation', 'complete': True}],
                'exported_files': [{'path': 'data.yaml', 'sha256': digest(data)}]}
            path = root / 'snapshot.json'
            path.write_text(json.dumps(snapshot))
            self.assertEqual(len(verify_dataset(path)['records']), 2)
            data.write_text('changed')
            with self.assertRaisesRegex(ValueError, 'content changed'):
                verify_dataset(path)
            data.write_text('fixture')
            snapshot['records'].append({'split': 'evaluation', 'complete': True})
            path.write_text(json.dumps(snapshot))
            with self.assertRaisesRegex(ValueError, 'Evaluation labels'):
                verify_dataset(path)

    def test_nearby_recordings_cannot_cross_splits(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'snapshot.json'
            path.write_text(json.dumps({'manifest': {'schema': 'rallylab-dataset/1', 'groups': [
                {'capture_session': 'same-match', 'split': 'train'},
                {'capture_session': 'same-match', 'split': 'validation'}]},
                'records': [{'split': 'train', 'complete': True}, {'split': 'validation', 'complete': True}],
                'exported_files': []}))
            with self.assertRaisesRegex(ValueError, 'session crosses'):
                verify_dataset(path)


if __name__ == '__main__':
    unittest.main()
