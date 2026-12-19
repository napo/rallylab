"""Remote tooling helpers. No imports from the distributed application."""
import hashlib
import json
import os
import subprocess
from pathlib import Path


def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def read_config(path):
    c = json.loads(Path(path).read_text())
    if c.get('schema') != 'rallylab-training/1' or not c.get('experiment'):
        raise ValueError('Unsupported training configuration')
    for key in ('epochs', 'imgsz', 'batch', 'workers', 'seed', 'patience'):
        if type(c.get(key)) is not int or c[key] < (0 if key in ('workers', 'seed') else 1):
            raise ValueError('Invalid '+key)
    if c['imgsz'] % 32 or c['imgsz'] > 1920 or c.get('device') != '0' or c.get('deterministic') is not True:
        raise ValueError('Expected static size multiple of 32, single remote CUDA GPU, deterministic=True')
    return c


def git_revision():
    # Artifacts identify committed code. Commit intended changes before a remote run.
    if subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=no'], text=True).strip():
        raise ValueError('Commit tracked code changes before training/export')
    subprocess.check_call(['git', 'ls-files', '--error-unmatch', 'training/run.py'], stdout=subprocess.DEVNULL)
    return subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()


def local_settings(directory):
    os.environ['YOLO_CONFIG_DIR'] = str(Path(directory).resolve())
    os.environ['YOLO_AUTOINSTALL'] = 'false'
    os.environ['YOLO_OFFLINE'] = 'true'
    os.environ['WANDB_DISABLED'] = 'true'
    from ultralytics import settings
    settings.update({key: False for key in ('sync', 'hub', 'wandb', 'clearml', 'comet', 'dvc', 'dvclive', 'mlflow', 'neptune', 'raytune', 'tensorboard') if key in settings})


def write_json(path, value):
    Path(path).write_text(json.dumps(value, indent=2, allow_nan=False)+'\n')


def verify_dataset(snapshot_path):
    root = Path(snapshot_path).resolve().parent
    snapshot = json.loads(Path(snapshot_path).read_text())
    if snapshot['manifest']['schema'] != 'rallylab-dataset/1':
        raise ValueError('Dataset snapshot missing')
    for split in ('train', 'validation'):
        records = [r for r in snapshot['records'] if r['split'] == split]
        if not records or any(not r['complete'] for r in records):
            raise ValueError('Separate fully annotated train and validation recordings required')
    if any(r['split'] == 'evaluation' for r in snapshot['records']):
        raise ValueError('Evaluation labels must not enter the training export')
    sessions = {}
    for group in snapshot['manifest']['groups']:
        session = group['capture_session']
        if session in sessions and sessions[session] != group['split']:
            raise ValueError('Capture session crosses dataset splits')
        sessions[session] = group['split']
    if not snapshot.get('exported_files'):
        raise ValueError('Dataset file checksums missing')
    for item in snapshot['exported_files']:
        local = (root / item['path']).resolve()
        if not local.is_relative_to(root) or digest(local) != item['sha256']:
            raise ValueError('Exported dataset content changed: '+item['path'])
    return snapshot
