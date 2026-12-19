FROM python:3.11.11-slim-bookworm
ENV PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1 YOLO_AUTOINSTALL=false YOLO_OFFLINE=true WANDB_DISABLED=true
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
COPY training/requirements.lock /opt/rallylab/requirements.lock
RUN pip install --no-cache-dir --require-hashes --only-binary=:all: -r /opt/rallylab/requirements.lock
# Mount repository and separately approved data/checkpoints. No download or upload entrypoint.
CMD ["python", "training/run.py", "--check-config", "training/config.json"]
