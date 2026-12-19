use anyhow::{bail,Result};
fn main()->Result<()> {
 let args:Vec<String>=std::env::args().skip(1).collect();
 if args.len()!=1 {bail!("Usage: verify-model DIRECTORY/model.onnx (manifest.json and parity-output.f32 alongside)");}
 println!("{}",serde_json::to_string_pretty(&rallylab_engine::verify_model(std::path::Path::new(&args[0]))?)?);Ok(())
}
