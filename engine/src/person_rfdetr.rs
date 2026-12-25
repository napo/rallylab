//! RF-DETR nano person-proposal decoding (pure, testable).
//! Model contract measured 2026-12-25 on onnx-community/rfdetr_nano-ONNX
//! quantized: input RGB 384x384 stretched, /255, NCHW; outputs boxes
//! [1,N,4] as normalized cx,cy,w,h and logits [1,N,C]; person is class
//! index 1 in this export (COCO with background offset), sigmoid score.

pub const SIZE: usize = 384;
pub const PERSON_CLASS: usize = 1;

#[derive(Debug, Clone, PartialEq)]
pub struct PersonProposal {
    pub bbox: [f32; 4], // normalized x1,y1,x2,y2, clamped to 0..1
    pub score: f32,
}

fn iou(a: &[f32; 4], b: &[f32; 4]) -> f32 {
    let x1 = a[0].max(b[0]);
    let y1 = a[1].max(b[1]);
    let x2 = a[2].min(b[2]);
    let y2 = a[3].min(b[3]);
    let inter = (x2 - x1).max(0.0) * (y2 - y1).max(0.0);
    let area = |r: &[f32; 4]| (r[2] - r[0]).max(0.0) * (r[3] - r[1]).max(0.0);
    let union = area(a) + area(b) - inter;
    if union <= 0.0 { 0.0 } else { inter / union }
}

/// Decode raw outputs into person proposals above `threshold`, NMS IoU 0.5.
/// Returns None on shape mismatch instead of guessing.
pub fn decode_people(boxes: &[f32], logits: &[f32], classes: usize, threshold: f32) -> Option<Vec<PersonProposal>> {
    if classes <= PERSON_CLASS || boxes.len() % 4 != 0 {
        return None;
    }
    let n = boxes.len() / 4;
    if logits.len() != n * classes {
        return None;
    }
    let mut out: Vec<PersonProposal> = Vec::new();
    for i in 0..n {
        let logit = logits[i * classes + PERSON_CLASS];
        if !logit.is_finite() {
            continue;
        }
        let score = 1.0 / (1.0 + (-logit).exp());
        if score <= threshold {
            continue;
        }
        let (cx, cy, w, h) = (boxes[i * 4], boxes[i * 4 + 1], boxes[i * 4 + 2], boxes[i * 4 + 3]);
        if ![cx, cy, w, h].iter().all(|v| v.is_finite()) || w <= 0.0 || h <= 0.0 {
            continue;
        }
        let bbox = [
            (cx - w / 2.0).clamp(0.0, 1.0),
            (cy - h / 2.0).clamp(0.0, 1.0),
            (cx + w / 2.0).clamp(0.0, 1.0),
            (cy + h / 2.0).clamp(0.0, 1.0),
        ];
        if bbox[2] - bbox[0] < 0.005 || bbox[3] - bbox[1] < 0.01 {
            continue;
        }
        out.push(PersonProposal { bbox, score });
    }
    out.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    let mut kept: Vec<PersonProposal> = Vec::new();
    for p in out {
        if kept.iter().all(|k| iou(&k.bbox, &p.bbox) <= 0.5) {
            kept.push(p);
        }
    }
    Some(kept)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_person_class_and_clamps() {
        // 2 queries, 3 classes; person logit high for first only.
        let boxes = vec![0.5, 0.5, 0.2, 0.6, 0.98, 0.5, 0.2, 0.6];
        let logits = vec![-5.0, 4.0, -5.0, -5.0, -4.0, 5.0];
        let people = decode_people(&boxes, &logits, 3, 0.3).unwrap();
        assert_eq!(people.len(), 1);
        assert!((people[0].bbox[0] - 0.4).abs() < 1e-6);
        assert!(people[0].score > 0.98);
    }

    #[test]
    fn nms_removes_duplicates_and_bad_shapes_fail() {
        let boxes = vec![0.5, 0.5, 0.2, 0.6, 0.51, 0.5, 0.2, 0.6];
        let logits = vec![0.0, 4.0, 0.0, 3.0];
        assert_eq!(decode_people(&boxes, &logits, 2, 0.3).unwrap().len(), 1);
        assert!(decode_people(&boxes, &logits, 3, 0.3).is_none());
        assert!(decode_people(&[0.5], &[0.0, 1.0], 2, 0.3).is_none());
    }
}
