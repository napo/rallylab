"""Export a trusted local YOLOv8 detect checkpoint; no training/GPU needed here."""
import argparse
import json
import shutil
from pathlib import Path
from common import digest, git_revision, local_settings, write_json


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--checkpoint', required=True)
    p.add_argument('--checkpoint-sha256', required=True)
    p.add_argument('--output', required=True)
    p.add_argument('--id', required=True)
    p.add_argument('--version', required=True)
    p.add_argument('--source', required=True, help='Checkpoint provenance, not an instruction to download')
    p.add_argument('--license', required=True)
    p.add_argument('--run', help='run.json for a fine-tuned model; omit for an upstream checkpoint')
    p.add_argument('--height', type=int, default=480)
    p.add_argument('--width', type=int, default=640)
    p.add_argument('--person-class', type=int, default=0)
    p.add_argument('--ball-class', type=int)
    args = p.parse_args()
    checkpoint = Path(args.checkpoint).resolve()
    if checkpoint.suffix != '.pt' or digest(checkpoint) != args.checkpoint_sha256:
        raise ValueError('Checkpoint missing/untrusted/checksum mismatch')
    if any(v < 32 or v > 1920 or v % 32 for v in (args.height, args.width)):
        raise ValueError('Static dimensions must be multiples of 32 in [32,1920]')
    revision = git_revision()
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=False)
    local_settings(output / 'ultralytics-settings')
    import numpy as np
    import onnx
    import onnxruntime as ort
    import torch
    import ultralytics
    from ultralytics import YOLO
    # Export operates on a copy: original checkpoint and adjacent exports stay untouched.
    local_checkpoint = output / 'checkpoint.pt'
    shutil.copyfile(checkpoint, local_checkpoint)
    model = YOLO(str(local_checkpoint), task='detect')
    classes = len(model.names)
    if not 1 <= classes <= 80 or not 0 <= args.person_class < classes or args.ball_class is not None and (not 0 <= args.ball_class < classes or args.person_class == args.ball_class):
        raise ValueError('Class mapping unsupported by the Rust adapter')
    model.model.eval().float().cpu()
    shape = (1, 3, args.height, args.width)
    values = (np.arange(np.prod(shape), dtype=np.int64) % 251).astype(np.float32).reshape(shape) / np.float32(250)
    with torch.inference_mode():
        prediction = model.model(torch.from_numpy(values))
        expected = (prediction[0] if isinstance(prediction, tuple) else prediction).detach().cpu().numpy()
    exported = Path(model.export(format='onnx', imgsz=[args.height, args.width], batch=1,
                                 opset=12, dynamic=False, simplify=False, half=False, device='cpu'))
    onnx.checker.check_model(onnx.load(exported))
    session = ort.InferenceSession(str(exported), providers=['CPUExecutionProvider'])
    if len(session.get_inputs()) != 1 or session.get_inputs()[0].shape != list(shape) or len(session.get_outputs()) != 1:
        raise ValueError('Unsupported exported input/output contract')
    actual = session.run(None, {session.get_inputs()[0].name: values})[0]
    if actual.ndim != 3 or actual.shape[:2] != (1, 4+classes) or actual.shape != expected.shape:
        raise ValueError('Expected YOLO detect [1,4+classes,N], no embedded NMS')
    np.testing.assert_allclose(actual, expected, rtol=.001, atol=.001)
    target = output / 'model.onnx'
    exported.rename(target)
    expected.astype('<f4').tofile(output / 'parity-output.f32')
    entry = {'file': target.name, 'id': args.id, 'version': args.version, 'sha256': digest(target),
             'source': args.source, 'license': args.license, 'opset': 12, 'input': list(shape),
             'output': list(actual.shape), 'class_count': classes, 'person_class': args.person_class,
             'ball_class': args.ball_class, 'checkpoint_sha256': digest(checkpoint),
             'code_revision': revision, 'parity_fixture_sha256': digest(output / 'parity-output.f32'),
             'parity_source': 'PyTorch '+torch.__version__, 'export_environment': {'torch': torch.__version__, 'ultralytics': ultralytics.__version__},
             'preprocess': 'RGB float32 NCHW /255; centered letterbox padding 114; integer rounding',
             'postprocess': 'mapped person/ball classes; confidence >=0.3; classwise NMS IoU 0.45',
             'validation': {'onnx_checker': True, 'pytorch_onnx_parity': True, 'rust_parity': 'not_run',
                            'maximum_absolute_error': float(np.max(np.abs(actual-expected))),
                            'parity_fixture_sha256': digest(output / 'parity-output.f32'),
                            'accuracy': 'not_measured_by_export'}}
    if args.run:
        run = json.loads(Path(args.run).read_text())
        if run.get('schema') != 'rallylab-training-run/1':
            raise ValueError('Unsupported training provenance')
        hashes = json.loads((Path(args.run).parent / 'checkpoint-hashes.json').read_text())
        if digest(checkpoint) not in hashes.values():
            raise ValueError('Checkpoint does not belong to the declared training run')
        entry['training'] = run
        entry['training_run_sha256'] = digest(args.run)
    write_json(output / 'manifest.json', {'schema': 'rallylab-model-manifest/1', 'models': [entry]})
    print('ONNX checked and matched against PyTorch. Rust parity and video evaluation still required:')
    print('cargo run --locked --manifest-path engine/Cargo.toml --bin verify-model -- '+str(target))


if __name__ == '__main__':
    main()
