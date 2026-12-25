"""Check the archived D/E/F results locally, without running inference."""
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys

out = Path(__file__).resolve().parent
root = out.parents[1]
previous = out.with_name('2026-12-24-tracker-validation')


def read(path):
    return json.loads((out / path).read_text())


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def check(condition, label):
    if not condition:
        raise ValueError(label)


def command(*args):
    return subprocess.check_output(args, text=True)


old = read('before-sha256.json')
changed = [name for name, digest in old.items() if sha(root / name) != digest]
check(not changed, changed)
env = read(previous / 'environment.json')
check(sha(root / 'engine/target/release/rallylab-tracker-validation') == env['binary_sha256'], 'binary')
check(sha(out / 'native/src/reassociate.rs') == env['frozen_tracker_sha256'], 'tracker')
env.update(platform=platform.platform(), affinity=sorted(os.sched_getaffinity(0)),
           python=sys.version, rustc=command('rustc', '-V').strip(),
           ffmpeg=command('ffmpeg', '-version').splitlines()[0],
           cpu_model=next(line.split(':', 1)[1].strip() for line in Path('/proc/cpuinfo').read_text().splitlines() if line.startswith('model name')),
           threading_environment={k: os.getenv(k) for k in env['threading_environment']},
           scope='Environment observed during verification. Original inference inputs are recorded in each raw-cache-manifest.json.')
reviews = read('review.json')
clips = []
for clip in 'DEF':
    manifest = read(f'{clip}/raw-cache-manifest.json')
    for name, digest in manifest['files'].items():
        check(sha(out / clip / 'raw-cache' / name) == digest, name)
    audit = read(f'{clip}/run-1-weak.json')['audit']
    seen = set()
    decisions = {(r['frame'], r['event']['track_id']): r for r in reviews if r['clip'] == clip}
    counts = Counter()
    for i, frame in enumerate(audit):
        for event in frame['accepted_weak']:
            tid = event['track_id']
            check(tid in seen and not event['identity_confirmed'], (clip, i, tid))
            decision = decisions.pop((i, tid))
            check(decision['event'] == event, decision['id'])
            counts[decision['verdict']] += 1
        seen.update(b['track_id'] for b in frame['strong_births'])
        check(frame['next_id'] == len(seen), (clip, i))
    check(not decisions and len(audit) == 75, clip)
    clips.append(dict(clip=clip, raw_frames=len(audit), raw_cache_integrity=True,
                      weak_created_new_ids=0, weak_observations=counts.total(), verdicts=counts))
groups = read('lineage-review.json')
check(sum(g['observations'] for g in groups) == len(read('lineage-differences.json')), 'lineages')
metadata = json.loads(command('ffprobe', '-v', 'error', '-show_entries',
                      'stream=codec_type,width,height,r_frame_rate,nb_frames:format=duration',
                      '-of', 'json', out / 'confronto.mp4'))
check(metadata == read('video-metadata.json'), 'video')
check('18 passed; 0 failed' in (out / 'tests.log').read_text(), 'tests')
result = dict(existing_files_verified=len(old), changed_existing_files=changed,
              frozen_tracker_source_identical=True, rust_tests_passed=18, clips=clips,
              lineage_verdicts=Counter(g['reviewed_continuity_verdict'] for g in groups),
              video_sha256=sha(out / 'confronto.mp4'))
reports = {'environment.json': env, 'preservation-verification.json': result}
for doc, pattern in [('README.md', r'\]\((.*?)\)'), ('confronto.html', r'(?:src|href)="(.*?)"')]:
    links = re.findall(pattern, (out / doc).read_text())
    for link in links:
        check(link in reports or (out / link.split('#')[0]).exists(), link)
    print(doc, len(links), 'links checked')
for name, data in reports.items():
    (out / name).write_text(json.dumps(data, indent=2) + '\n')
print(result)
