#!/usr/bin/env python3
"""Train the smoke candidate on labelled images and write a model card.

A model is published only if its held-out neutral false-positive rate is at or
below 5% and its smoke recall is at or above 70%. Otherwise the card says
"rejected" and no score is used.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
from pathlib import Path

import torch
from torch import nn
from torch.utils.data import DataLoader
from torchvision import datasets, transforms
from torchvision.models import MobileNet_V3_Small_Weights, mobilenet_v3_small

ROOT = Path(__file__).resolve().parent.parent


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def evaluate(model, loader, device):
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
    parser.add_argument("--out", default=str(ROOT / "data" / "smoke-model.pt"))
    parser.add_argument("--card", default=str(ROOT / "data" / "smoke-model.json"))
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--size", type=int, default=128)
    args = parser.parse_args()
    data = Path(args.data)
    device = torch.device("cpu")
    torch.set_num_threads(max(1, min(8, torch.get_num_threads())))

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
    train = datasets.ImageFolder(data / "Train", transform=train_tf)
    test = datasets.ImageFolder(data / "Test", transform=test_tf)
    if train.class_to_idx != {"Fire": 0, "Neutral": 1, "Smoke": 2}:
        raise SystemExit(f"unexpected class order: {train.class_to_idx}")
    train_loader = DataLoader(train, batch_size=args.batch, shuffle=True, num_workers=2)
    test_loader = DataLoader(test, batch_size=args.batch, shuffle=False, num_workers=2)

    model = mobilenet_v3_small(weights=MobileNet_V3_Small_Weights.DEFAULT)
    model.classifier[3] = nn.Linear(model.classifier[3].in_features, 3)
    model.to(device)
    loss_fn = nn.CrossEntropyLoss()
    opt = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-4)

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

    rows = evaluate(model, test_loader, device)
    result = metrics(rows, 0.5)
    validated = (result["neutral_false_positive_rate"] is not None
                 and result["neutral_false_positive_rate"] <= 0.05
                 and result["smoke_recall"] is not None
                 and result["smoke_recall"] >= 0.70)
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    torch.save({
        "state_dict": model.state_dict(),
        "classes": ["Fire", "Neutral", "Smoke"],
        "input_size": args.size,
        "threshold": result["threshold"],
    }, args.out)
    card = {
        "name": "smoke-mobilenet-v3-small",
        "version": "1.0.0",
        "status": "validated" if validated else "rejected",
        "trained": True,
        "training_frames": len(train),
        "validation": {
            "labelled_frames": len(test),
            **result,
        },
        "dataset": "DeepQuestAI Fire-Smoke-Dataset (fire, smoke, neutral)",
        "decision": ("Held-out neutral false-positive rate <= 5% and smoke recall >= 70%. "
                     "A score is a screening cue, never a fire confirmation.") if validated else
                    ("Rejected: the held-out neutral false-positive rate is above 5% or smoke recall is below 70%. "
                     "No score is published."),
        "updated_utc": now(),
    }
    Path(args.card).write_text(json.dumps(card, indent=2) + "\n")
    print(json.dumps(card, indent=2), flush=True)
    return 0 if validated else 2


if __name__ == "__main__":
    raise SystemExit(main())
