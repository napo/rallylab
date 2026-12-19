"""Explicit remote GPU training; --check-config uses the Python standard library only."""
import argparse
import json
import subprocess
from pathlib import Path
from common import digest, read_config, git_revision, local_settings, write_json, verify_dataset


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check-config', metavar='CONFIG')
    parser.add_argument('--config', default='training/config.json')
    parser.add_argument('--data', help='data.yaml produced by scripts/dataset.mjs export')
    parser.add_argument('--checkpoint', help='Trusted local YOLOv8 .pt checkpoint, never auto-downloaded')
    parser.add_argument('--checkpoint-sha256')
    parser.add_argument('--output')
    parser.add_argument('--resume', action='store_true', help='Resume the supplied last.pt checkpoint in its existing run')
    args = parser.parse_args()
    cfg = read_config(args.check_config or args.config)
    if args.check_config:
        print(json.dumps({'configuration_valid': True, 'gpu_checked': False, 'training_executed': False, 'config': cfg}, indent=2))
        return
    if not all((args.data, args.checkpoint, args.checkpoint_sha256, args.output)):
        parser.error('--data --checkpoint --checkpoint-sha256 --output required')
    data = Path(args.data).resolve()
    checkpoint = Path(args.checkpoint).resolve()
    if checkpoint.suffix != '.pt' or digest(checkpoint) != args.checkpoint_sha256:
        raise ValueError('Checkpoint missing/untrusted/checksum mismatch')
    snapshot_path = data.parent / 'snapshot.json'
    snapshot = verify_dataset(snapshot_path)
    revision = git_revision()
    output = Path(args.output).resolve()
    if output.exists() and not args.resume:
        raise ValueError('Use a new output directory, or --resume with its last.pt')
    output.mkdir(parents=True, exist_ok=True)
    local_settings(output / 'ultralytics-settings')
    import torch
    import ultralytics
    from ultralytics import YOLO
    import yaml
    spec = yaml.safe_load(data.read_text())
    if set(spec) != {'path', 'train', 'val', 'names'} or spec['names'] != {0: 'athlete'} or spec['train'] != 'images/train' or spec['val'] != 'images/val':
        raise ValueError('Expected local exported single-class dataset; no download or test keys')
    # Regenerate paths after copying the dataset directory onto the remote machine.
    spec['path'] = str(data.parent)
    runtime_yaml = output / 'data-local.yaml'
    runtime_yaml.write_text(yaml.safe_dump(spec))
    if not torch.cuda.is_available():
        raise RuntimeError('No CUDA GPU found. No CPU training fallback.')
    torch.set_num_threads(2)
    metadata = {'schema': 'rallylab-training-run/1', 'git_revision': revision, 'config': cfg,
                'config_sha256': digest(args.config), 'dataset_manifest_sha256': snapshot['manifest_sha256'],
                'dataset_snapshot_sha256': digest(snapshot_path), 'data_yaml_sha256': digest(data),
                'initial_checkpoint_sha256': digest(checkpoint), 'torch': torch.__version__,
                'ultralytics': ultralytics.__version__, 'cuda': torch.version.cuda,
                'gpu': torch.cuda.get_device_name(0), 'resume': args.resume}
    metadata_name = 'resume-'+digest(checkpoint)[:12]+'.json' if args.resume else 'run.json'
    write_json(output / metadata_name, metadata)
    (output / 'environment.freeze.txt').write_text(subprocess.check_output(['python', '-m', 'pip', 'freeze'], text=True))
    model = YOLO(str(checkpoint), task='detect')
    if args.resume:
        # Ultralytics resumes its saved optimizer/epoch/config; do not silently change the dataset.
        original = json.loads((output / 'run.json').read_text())
        if original['dataset_snapshot_sha256'] != metadata['dataset_snapshot_sha256'] or original['config_sha256'] != metadata['config_sha256']:
            raise ValueError('Resume requires the same dataset snapshot and configuration')
        if checkpoint != output / 'fit' / 'weights' / 'last.pt':
            raise ValueError('Resume must use OUTPUT/fit/weights/last.pt')
        model.train(resume=True)
    else:
        model.train(data=str(runtime_yaml), project=str(output), name='fit', exist_ok=False,
                    pretrained=False, **{k: cfg[k] for k in ('epochs', 'imgsz', 'batch', 'seed', 'workers', 'device', 'deterministic', 'patience')})
    # Ultralytics writes best.pt, last.pt, args.yaml, results.csv, PR/confusion plots in fit/.
    write_json(output / 'checkpoint-hashes.json', {p.name: digest(p) for p in (output / 'fit' / 'weights').glob('*.pt')})


if __name__ == '__main__':
    main()
