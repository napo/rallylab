//! VballNetGridV3 ball decoding (spike): 9 grayscale frames in, one ball
//! point per frame out. Pure functions, unit-tested without a runtime.

pub const SEQ: usize = 9;
pub const WIDTH: usize = 1024;
pub const HEIGHT: usize = 576;
pub const ROWS: usize = 36;
pub const COLS: usize = 64;
pub const PLANES: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BallPoint {
    pub x: f32,
    pub y: f32,
    pub score: f32,
}

/// Decode one frame's grid planes `[conf, x_offset, y_offset, ...]`.
/// Returns the best cell even below threshold; the caller decides.
pub fn decode_frame(planes: &[f32]) -> Option<BallPoint> {
    let cells = ROWS * COLS;
    if planes.len() < PLANES * cells {
        return None;
    }
    let (at, &score) = planes[..cells]
        .iter()
        .enumerate()
        .filter(|(_, v)| v.is_finite())
        .max_by(|a, b| a.1.total_cmp(b.1))?;
    let (row, col) = (at / COLS, at % COLS);
    Some(BallPoint {
        x: ((col as f32 + planes[cells + at]) / COLS as f32).clamp(0.0, 1.0),
        y: ((row as f32 + planes[2 * cells + at]) / ROWS as f32).clamp(0.0, 1.0),
        score,
    })
}

/// Decode a full `[1, SEQ*PLANES, ROWS, COLS]` output.
pub fn decode_output(data: &[f32]) -> Option<Vec<BallPoint>> {
    let per_frame = PLANES * ROWS * COLS;
    if data.len() != SEQ * per_frame {
        return None;
    }
    data.chunks_exact(per_frame).map(decode_frame).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_best_cell_with_offsets() {
        let cells = ROWS * COLS;
        let mut planes = vec![0.0f32; PLANES * cells];
        let at = 10 * COLS + 20;
        planes[at] = 0.8;
        planes[cells + at] = 0.5;
        planes[2 * cells + at] = 0.25;
        let p = decode_frame(&planes).unwrap();
        assert!((p.x - 20.5 / 64.0).abs() < 1e-6);
        assert!((p.y - 10.25 / 36.0).abs() < 1e-6);
        assert_eq!(p.score, 0.8);
    }

    #[test]
    fn rejects_wrong_output_size() {
        assert!(decode_output(&[0.0; 10]).is_none());
        assert!(decode_output(&vec![0.0; SEQ * PLANES * ROWS * COLS]).is_some());
    }
}

/// A point after trajectory filtering. `estimated` marks gap filling by
/// linear interpolation; estimated points are never presented as observed.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FilteredPoint {
    pub x: f32,
    pub y: f32,
    pub score: f32,
    pub estimated: bool,
    /// True only for bridged points of a flight that likely touched
    /// the net cord: the arc is split at the net top.
    pub net_touch: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct FilterParams {
    pub min_score: f32,
    pub max_gap_frames: usize,
    pub max_speed: f32, // normalized frame widths per second
    pub min_segment_frames: usize,
}

impl Default for FilterParams {
    fn default() -> Self {
        Self { min_score: 0.35, max_gap_frames: 5, max_speed: 1.0, min_segment_frames: 8 }
    }
}

/// Keep only points that belong to a physically continuous segment.
///
/// Seeds a segment at the highest-scoring unused candidate and grows it in
/// both directions: the next point must lie near the velocity prediction
/// (or near the last point when velocity is unknown) within a gate that
/// widens with the gap. Segments shorter than `min_segment_frames` are
/// discarded as false positives. Gaps inside a kept segment are filled by
/// interpolation and marked `estimated`.
pub fn filter_trajectory(points: &[BallPoint], fps: f64, params: FilterParams) -> Vec<Option<FilteredPoint>> {
    let n = points.len();
    let mut out: Vec<Option<FilteredPoint>> = vec![None; n];
    let candidate: Vec<bool> = points.iter().map(|p| p.score >= params.min_score).collect();
    let mut used = vec![false; n];
    loop {
        // Seed: best unused candidate.
        let seed = (0..n)
            .filter(|&i| candidate[i] && !used[i])
            .max_by(|&a, &b| points[a].score.total_cmp(&points[b].score));
        let Some(seed) = seed else { break };
        let mut segment = vec![seed];
        used[seed] = true;
        for forward in [true, false] {
            loop {
                let edge = if forward { *segment.last().unwrap() } else { segment[0] };
                let prev = if segment.len() >= 2 {
                    Some(if forward { segment[segment.len() - 2] } else { segment[1] })
                } else { None };
                let mut best: Option<(usize, f32)> = None;
                for gap in 1..=params.max_gap_frames + 1 {
                    let idx = if forward { edge.checked_add(gap) } else { edge.checked_sub(gap) };
                    let Some(idx) = idx.filter(|&i| i < n) else { break };
                    if !candidate[idx] || used[idx] { continue; }
                    let dt = gap as f64 / fps;
                    let (px, py) = match prev {
                        Some(p) => {
                            let step = (edge as f64 - p as f64).abs().max(1.0);
                            let vx = (points[edge].x - points[p].x) as f64 / step;
                            let vy = (points[edge].y - points[p].y) as f64 / step;
                            let dir = if forward { 1.0 } else { -1.0 };
                            (points[edge].x as f64 + dir * vx * gap as f64,
                             points[edge].y as f64 + dir * vy * gap as f64)
                        }
                        None => (points[edge].x as f64, points[edge].y as f64),
                    };
                    let dist = ((points[idx].x as f64 - px).powi(2) + (points[idx].y as f64 - py).powi(2)).sqrt() as f32;
                    let gate = 0.012 + params.max_speed * dt as f32;
                    if dist <= gate {
                        let cost = dist - 0.02 * points[idx].score;
                        if best.is_none_or(|(_, c)| cost < c) { best = Some((idx, cost)); }
                    }
                }
                let Some((idx, _)) = best else { break };
                used[idx] = true;
                if forward { segment.push(idx) } else { segment.insert(0, idx) }
            }
        }
        if segment.len() < params.min_segment_frames {
            continue; // isolated false positives: dropped, already marked used
        }
        for (k, &i) in segment.iter().enumerate() {
            out[i] = Some(FilteredPoint { x: points[i].x, y: points[i].y, score: points[i].score, estimated: false, net_touch: false });
            if let Some(&next) = segment.get(k + 1) {
                for j in i + 1..next {
                    let f = (j - i) as f32 / (next - i) as f32;
                    out[j] = Some(FilteredPoint {
                        x: points[i].x + f * (points[next].x - points[i].x),
                        y: points[i].y + f * (points[next].y - points[i].y),
                        score: points[i].score.min(points[next].score),
                        estimated: true,
                        net_touch: false,
                    });
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod filter_tests {
    use super::*;

    fn pt(x: f32, y: f32, score: f32) -> BallPoint { BallPoint { x, y, score } }

    #[test]
    fn keeps_continuous_flight_drops_isolated_false_positives() {
        let mut points: Vec<BallPoint> = (0..30)
            .map(|i| pt(0.2 + 0.01 * i as f32, 0.5 - 0.005 * i as f32, 0.8))
            .collect();
        points[5] = pt(0.9, 0.1, 0.9); // false positive inside the flight
        points[20] = pt(0.05, 0.95, 0.85);
        let out = filter_trajectory(&points, 30.0, FilterParams::default());
        let kept = out.iter().filter(|p| p.is_some()).count();
        assert!(kept >= 28, "kept {kept}");
        assert!(out[5].is_none_or(|p| p.estimated));
        assert!(out[20].is_none_or(|p| p.estimated));
    }

    #[test]
    fn fills_short_gaps_as_estimated() {
        let mut points: Vec<BallPoint> = (0..20)
            .map(|i| pt(0.3 + 0.01 * i as f32, 0.4, 0.8))
            .collect();
        for i in 9..12 { points[i].score = 0.1; }
        let out = filter_trajectory(&points, 30.0, FilterParams::default());
        assert!(out[10].is_some_and(|p| p.estimated));
        assert!(out[0].is_some_and(|p| !p.estimated));
    }

    #[test]
    fn drops_dead_time_noise() {
        let points: Vec<BallPoint> = (0..60)
            .map(|i| pt((i * 37 % 100) as f32 / 100.0, (i * 53 % 100) as f32 / 100.0, 0.4))
            .collect();
        let out = filter_trajectory(&points, 30.0, FilterParams::default());
        assert!(out.iter().filter(|p| p.is_some()).count() < 20);
    }
}

/// Net in image coordinates: the ball crosses the net plane near
/// image x `x`, and the top of the net is at image y `top_y`
/// (y grows downward, so clearing the net means y < top_y).
#[derive(Clone, Copy, Debug)]
pub struct NetLine {
    pub x: f32,
    pub top_y: f32,
}

/// Bridge a short blind gap between two observed segments with an
/// estimated ballistic arc. Fast high flights (serves, spikes) can be
/// invisible to the model for about a second.
///
/// Physics, in image coordinates: x moves at constant velocity, y is
/// a parabola under gravity (y grows downward, so the arc rises, then
/// falls, and never falls then rises again). Gravity in image units
/// is estimated from the curvature of the observed segments around
/// the gap. When the flight crosses the net, the arc must clear the
/// net top: gravity is increased (higher arc) until it does. If no
/// plausible gravity clears it, the flight likely touched the cord,
/// so the arc is split into two parabolas meeting at the net top and
/// marked `net_touch`. Every bridged point is `estimated`.
pub fn bridge_segments(
    points: &mut [Option<FilteredPoint>],
    fps: f64,
    net: Option<NetLine>,
) -> usize {
    let n = points.len();
    let mut segments: Vec<(usize, usize)> = Vec::new();
    let mut i = 0;
    while i < n {
        if points[i].is_some() {
            let start = i;
            while i < n && points[i].is_some() { i += 1; }
            segments.push((start, i - 1));
        } else { i += 1; }
    }
    // Image gravity from observed curvature: median positive second
    // difference of y over all observed runs, in frame heights / s^2.
    let mut accels: Vec<f64> = Vec::new();
    for &(start, end) in &segments {
        for j in start + 1..end {
            let (a, b, c) = (points[j - 1].unwrap(), points[j].unwrap(), points[j + 1].unwrap());
            if !a.estimated && !b.estimated && !c.estimated {
                let acc = (a.y - 2.0 * b.y + c.y) as f64 * fps * fps;
                if acc > 0.02 && acc < 2.0 { accels.push(acc); }
            }
        }
    }
    accels.sort_by(|a, b| a.total_cmp(b));
    let gravity = if accels.is_empty() { 0.35 } else { accels[accels.len() / 2] }.clamp(0.1, 0.8);

    let parabola = |ya: f64, yb: f64, g: f64, t: f64, span: f64| -> f64 {
        let vy = (yb - ya - 0.5 * g * span * span) / span;
        ya + vy * t + 0.5 * g * t * t
    };

    let mut bridged = 0;
    for pair in segments.windows(2) {
        let (a_start, a_end) = pair[0];
        let (b_start, b_end) = pair[1];
        let gap = b_start - a_end - 1;
        let gap_seconds = gap as f64 / fps;
        if !(0.3..=1.5).contains(&gap_seconds) { continue; }
        if a_end - a_start + 1 < 8 || b_end - b_start + 1 < 8 { continue; }
        let a = points[a_end].unwrap();
        let b = points[b_start].unwrap();
        let dist = ((b.x - a.x).powi(2) + (b.y - a.y).powi(2)).sqrt() as f64;
        if dist / gap_seconds > 1.2 { continue; }
        let span = gap_seconds;
        // Net crossing, if the flight passes the net plane in the gap.
        let crossing = net.and_then(|net| {
            let (xa, xb) = (a.x as f64, b.x as f64);
            if (xa - net.x as f64) * (xb - net.x as f64) >= 0.0 { return None; }
            let f = (net.x as f64 - xa) / (xb - xa);
            Some((net, f * span))
        });
        let mut g = gravity;
        let mut net_touch = false;
        if let Some((net, t_cross)) = crossing {
            // Raise the arc (more gravity, higher apex) until it
            // clears the net top with a small margin.
            while parabola(a.y as f64, b.y as f64, g, t_cross, span) > net.top_y as f64 - 0.01
                && g < 1.2 {
                g += 0.05;
            }
            net_touch = parabola(a.y as f64, b.y as f64, g, t_cross, span) > net.top_y as f64 - 0.01;
        }
        for j in a_end + 1..b_start {
            let t = (j - a_end) as f64 / fps;
            let f = t / span;
            let x = a.x as f64 + f * (b.x - a.x) as f64;
            let y = if net_touch {
                let (net, t_cross) = crossing.unwrap();
                if t <= t_cross {
                    parabola(a.y as f64, net.top_y as f64, g, t, t_cross)
                } else {
                    parabola(net.top_y as f64, b.y as f64, g, t - t_cross, span - t_cross)
                }
            } else {
                parabola(a.y as f64, b.y as f64, g, t, span)
            };
            points[j] = Some(FilteredPoint {
                x: x.clamp(0.0, 1.0) as f32,
                y: y.clamp(0.0, 1.0) as f32,
                score: a.score.min(b.score) * 0.5,
                estimated: true,
                net_touch,
            });
            bridged += 1;
        }
    }
    bridged
}

#[cfg(test)]
mod bridge_tests {
    use super::*;

    fn obs(x: f32, y: f32) -> Option<FilteredPoint> {
        Some(FilteredPoint { x, y, score: 0.9, estimated: false, net_touch: false })
    }

    fn serve() -> Vec<Option<FilteredPoint>> {
        let mut points: Vec<Option<FilteredPoint>> = vec![None; 90];
        for i in 0..12 { points[i] = obs(0.95 - 0.002 * i as f32, 0.40 - 0.005 * i as f32); }
        for i in 48..62 { points[i] = obs(0.42, 0.31 + 0.004 * (i - 48) as f32); }
        points
    }

    #[test]
    fn bridges_serve_like_gap_rising_then_falling() {
        let mut points = serve();
        let bridged = bridge_segments(&mut points, 30.0, Some(NetLine { x: 0.60, top_y: 0.39 }));
        assert_eq!(bridged, 36);
        let ys: Vec<f32> = (12..48).map(|j| points[j].unwrap().y).collect();
        let apex = ys.iter().enumerate().min_by(|a, b| a.1.total_cmp(b.1)).unwrap().0;
        assert!(ys[..apex].windows(2).all(|w| w[1] <= w[0] + 1e-4), "rises to apex");
        assert!(ys[apex..].windows(2).all(|w| w[1] >= w[0] - 1e-4), "then only falls");
        assert!(points[30].is_some_and(|p| p.estimated && !p.net_touch));
    }

    #[test]
    fn arc_clears_the_net_top() {
        let mut points = serve();
        bridge_segments(&mut points, 30.0, Some(NetLine { x: 0.60, top_y: 0.39 }));
        // Frame where x crosses 0.60 must be above the net top.
        let cross = (12..48).min_by_key(|&j| ((points[j].unwrap().x - 0.60).abs() * 1e6) as i64).unwrap();
        assert!(points[cross].unwrap().y < 0.39, "y at net {}", points[cross].unwrap().y);
    }

    #[test]
    fn impossible_clearance_means_net_touch() {
        let mut points = serve();
        // Net top implausibly high: no arc clears it, cord touch.
        bridge_segments(&mut points, 30.0, Some(NetLine { x: 0.60, top_y: 0.05 }));
        assert!(points[30].is_some_and(|p| p.estimated && p.net_touch));
    }

    #[test]
    fn refuses_long_or_implausible_gaps() {
        let mut points: Vec<Option<FilteredPoint>> = vec![None; 200];
        for i in 0..12 { points[i] = obs(0.9, 0.4); }
        for i in 100..114 { points[i] = obs(0.4, 0.3); }
        assert_eq!(bridge_segments(&mut points, 30.0, None), 0);
        let mut points: Vec<Option<FilteredPoint>> = vec![None; 60];
        for i in 0..12 { points[i] = obs(0.05, 0.9); }
        for i in 24..38 { points[i] = obs(0.95, 0.1); }
        assert_eq!(bridge_segments(&mut points, 30.0, None), 0);
    }
}
