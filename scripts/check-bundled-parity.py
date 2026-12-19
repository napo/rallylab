"""Optional developer check; requires numpy + onnxruntime, never required by the app.
Creates a fresh temporary model directory and an ONNX Runtime reference tensor.
Then run the printed Rust command. Does not claim PyTorch/export or accuracy validation.
"""
import hashlib
import json
import shutil
import tempfile
from pathlib import Path
import numpy as np
import onnxruntime as ort

root = Path(__file__).resolve().parents[1]
output = Path(tempfile.mkdtemp(prefix='rallylab-parity-'))
shutil.copyfile(root/'models/yolov8n.onnx', output/'yolov8n.onnx')
manifest = json.loads((root/'models/manifest.json').read_text())
model = manifest['models'][0]
shape = model['input']
values = (np.arange(np.prod(shape), dtype=np.int64) % 251).astype(np.float32).reshape(shape) / np.float32(250)
session = ort.InferenceSession(str(output/'yolov8n.onnx'), providers=['CPUExecutionProvider'])
result = session.run(None, {session.get_inputs()[0].name: values})[0]
result.astype('<f4').tofile(output/'parity-output.f32')
model['parity_fixture_sha256'] = hashlib.sha256((output/'parity-output.f32').read_bytes()).hexdigest()
model['parity_source'] = 'ONNX Runtime '+ort.__version__
(output/'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n')
print(output)
print('cargo run --locked --manifest-path engine/Cargo.toml --bin verify-model -- '+str(output/'yolov8n.onnx'))
