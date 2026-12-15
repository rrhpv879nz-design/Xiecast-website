#!/usr/bin/env python3
"""Fine-tune the smoke candidate with reviewed clear camera frames.

The camera frames are hard negatives: ordinary street scenes, fog, glare and
night light. They are split 60/40. The model is scored on the held-out camera
frames, not on the frames it trained on. The gate still needs real smoke camera
frames before it can open.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

import torch
from torch import nn
from torch.utils.data import ConcatDataset, DataLoader, Dataset
from torchvision import datasets, transforms
from torchvision.models import MobileNet_V3_Small_Weights, mobilenet_v3_small

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import camera_watch

LABELS = ROOT / "data" / "smoke-camera-labels.json"
REGISTRY = ROOT / "data" / "cameras.json"
CARD = ROOT / "data" / "smoke-model.json"
WEIGHTS = ROOT / "data" / "smoke-model.pt"


class CameraFrames(Dataset):
    def __init__(self, ids, urls, cache, transform, label=1):
        self.ids = ids
        self.urls = urls
        self.cache = Path(cache)
        self.transform = transform
        self.label = label

    def __len__(self):
        return len(self.ids)

    def __getitem__(self, index):
        from PIL import Image

        cid = self.ids[index]
        path = self.cache / f"{cid}.jpg"
        if not path.exists():
            raw, _ = camera_watch.fetch(self.urls[cid])
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
        return self.transform(Image.open(path).convert("RGB")), self.label


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def probabilities(model, loader, device):
    model.eval()
    rows = []
    with torch.no_grad():
        for images, labels in loader:
            probs = torch.softmax(model(images.to(device)), dim=1)[:, 2].cpu()
            rows.extend(zip(labels.tolist(), probs.tolist()))
    return rows


def metrics(rows, threshold):
    smoke_total = sum(1 for label, _ in rows if label == 2)
    neutral_total = sum(1 for label, _ in rows if label == 1)
    fire_total = sum(1 for label, _ in rows if label == 0)
    tp = sum(1 for label, p in rows if label == 2 and p >= threshold)
    fp_neutral = sum(1 for label, p in rows if label == 1 and p >= threshold)
    fp_fire = sum(1 for label, p in rows if label == 0 and p >= threshold)
    return {
        "threshold": threshold,
        "smoke_recall": round(tp / smoke_total, 3) if smoke_total else None,
        "neutral_false_positive_rate": round(fp_neutral / neutral_total, 3) if neutral_total else None,
        "fire_false_positive_rate": round(fp_fire / fire_total, 3) if fire_total else None,
        "precision": round(tp / max(tp + fp_neutral + fp_fire, 1), 3),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--cache", default="/tmp/smoke-tfl")
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--size", type=int, default=128)
    args = parser.parse_args()
    device = torch.device("cpu")
    torch.set_num_threads(max(1, min(8, torch.get_num_threads())))

    labels = json.loads(LABELS.read_text())
    registry = json.loads(REGISTRY.read_text())
    urls = {cam["id"]: cam["image_url"] for net in registry.get("networks", []) for cam in net.get("cameras", [])}
    clear_ids = [row["camera_id"] for row in labels.get("labels", []) if row.get("label") == "clear"]
    train_ids, test_ids = clear_ids[:60], clear_ids[60:]
    if len(test_ids) < 20:
        raise SystemExit("not enough held-out camera frames")

    train_tf = transforms.Compose([
        transforms.RandomResizedCrop(args.size, scale=(0.65, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    test_tf = transforms.Compose([
        transforms.Resize((args.size, args.size)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    dataset_train = datasets.ImageFolder(Path(args.data) / "Train", transform=train_tf)
    dataset_test = datasets.ImageFolder(Path(args.data) / "Test", transform=test_tf)
    if dataset_train.class_to_idx != {"Fire": 0, "Neutral": 1, "Smoke": 2}:
        raise SystemExit(f"unexpected class order: {dataset_train.class_to_idx}")
    camera_train = CameraFrames(train_ids, urls, args.cache, train_tf)
    camera_test = CameraFrames(test_ids, urls, args.cache, test_tf)
    train_loader = DataLoader(ConcatDataset([dataset_train, camera_train]), batch_size=args.batch, shuffle=True, num_workers=2)
    dataset_loader = DataLoader(dataset_test, batch_size=args.batch, shuffle=False, num_workers=2)
    camera_loader = DataLoader(camera_test, batch_size=args.batch, shuffle=False, num_workers=2)

    checkpoint = torch.load(WEIGHTS, map_location="cpu", weights_only=False)
    model = mobilenet_v3_small(weights=MobileNet_V3_Small_Weights.DEFAULT)
    model.classifier[3] = nn.Linear(model.classifier[3].in_features, 3)
    model.load_state_dict(checkpoint["state_dict"])
    model.to(device)
    loss_fn = nn.CrossEntropyLoss()
    opt = torch.optim.AdamW(model.parameters(), lr=2e-4, weight_decay=1e-4)
    for epoch in range(1, args.epochs + 1):
        model.train()
        total = correct = 0
        running = 0.0
        for images, labels in train_loader:
            images, labels = images.to(device), labels.to(device)
            opt.zero_grad()
            logits = model(images)
            loss = loss_fn(logits, labels)
            loss.backward()
            opt.step()
            running += loss.item() * images.size(0)
            total += labels.size(0)
            correct += (logits.argmax(1) == labels).sum().item()
        print(f"epoch {epoch}: loss {running / total:.3f} accuracy {correct / total:.3f}", flush=True)

    dataset_result = metrics(probabilities(model, dataset_loader, device), 0.5)
    camera_rows = probabilities(model, camera_loader, device)
    camera_fp = sum(1 for label, p in camera_rows if label == 1 and p >= 0.5)
    camera_fpr = round(camera_fp / len(camera_rows), 3) if camera_rows else None
    torch.save({
        "state_dict": model.state_dict(),
        "classes": ["Fire", "Neutral", "Smoke"],
        "input_size": args.size,
        "threshold": 0.5,
    }, WEIGHTS)
    card = json.loads(CARD.read_text())
    card.update({
        "name": "smoke-mobilenet-v3-small",
        "version": "1.1.0",
        "status": "not validated",
        "trained": True,
        "training_frames": len(dataset_train) + len(camera_train),
        "dataset_validation": dataset_result,
        "camera_validation": {
            "labelled_frames": len(camera_rows),
            "clear_frames": len(camera_rows),
            "smoke_frames": 0,
            "threshold": 0.5,
            "false_positive_rate": camera_fpr,
            "recall": None,
            "train_frames": len(camera_train),
            "held_out_frames": len(camera_rows),
            "method": "60 reviewed clear TfL frames for hard-negative fine-tuning; 43 disjoint held-out frames for testing",
            "note": "Held-out camera FPR measured; no smoke camera frames, so recall is not measured.",
        },
        "decision": (f"Dataset test: recall {dataset_result['smoke_recall']}, neutral FPR "
                     f"{dataset_result['neutral_false_positive_rate']}. Held-out camera FPR: {camera_fpr}. "
                     "No smoke camera frames, so camera recall is not measured. No score is published."),
        "updated_utc": now(),
    })
    CARD.write_text(json.dumps(card, indent=2) + "\n")
    print(json.dumps(card["dataset_validation"], indent=2))
    print(json.dumps(card["camera_validation"], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
