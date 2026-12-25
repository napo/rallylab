//! Real-model regression, ignored in CI: needs local RF-DETR/VballNet
//! weights and FFmpeg. Run with RALLYLAB_TEST_RF_MODEL,
//! RALLYLAB_TEST_BALL_MODEL and --ignored.
#![cfg(feature = "ort-ball")]
use rallylab_engine::ort_models::{run_ball, run_person, TimeReference};
use std::{path::PathBuf, sync::atomic::AtomicBool};

fn env_path(name: &str) -> PathBuf { PathBuf::from(std::env::var(name).expect(name)) }
fn demo_clip() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../web/examples/clip-132-134.mp4")
}

#[test]
#[ignore]
fn offset_132_results_land_on_requested_project_frame_and_eof_tail() {
    let cancel = AtomicBool::new(false);
    let person = run_person(&demo_clip(), &env_path("RALLYLAB_TEST_RF_MODEL"),
        133., 133., 1., 0.3, TimeReference::new(132.).unwrap(), &cancel, |_| {}).unwrap();
    assert_eq!(person["frames"][0]["t"], 133.);
    assert_eq!(person["time_reference"]["file_start"], 1.);
    assert!(person["frames"][0]["people"].as_array().unwrap().len() >= 6);

    // 2 s clip = 60 frames at 30 fps: exercises the short tail window
    // (60 = 6*9 + 6) and end-of-video before requested end (140).
    let ball = run_ball(&demo_clip(), &env_path("RALLYLAB_TEST_BALL_MODEL"),
        132., 140., None, TimeReference::new(132.).unwrap(), &cancel, |_| {}).unwrap();
    let frames = ball["frames"].as_u64().unwrap();
    assert!((55..=62).contains(&frames), "frames={frames}");
    assert_eq!(ball["detections"][0]["t"], 132.);
    let last = ball["detections"].as_array().unwrap().last().unwrap()["t"].as_f64().unwrap();
    assert!((133.8..134.1).contains(&last), "last={last}");
    assert_eq!(ball["time_reference"]["file_start"], 0.);
}

#[test]
#[ignore]
fn cancellation_stops_ball_stream() {
    let cancel = AtomicBool::new(true);
    let err = run_ball(&demo_clip(), &env_path("RALLYLAB_TEST_BALL_MODEL"),
        132., 134., None, TimeReference::new(132.).unwrap(), &cancel, |_| {})
        .unwrap_err().to_string();
    assert!(err.contains("Cancelled"), "{err}");
}
