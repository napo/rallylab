use anyhow::{bail,Result};use rallylab_libero_probe::{run,Request,replay};use std::{path::PathBuf,sync::atomic::AtomicBool};
fn main()->Result<()>{let a:Vec<String>=std::env::args().skip(1).collect();if a.len()!=4{bail!("infer VIDEO MODEL NEW_RAW_DIRECTORY | replay RAW_DIRECTORY baseline|weak NEW_OUTPUT");}
 match a[0].as_str(){
 "infer"=>{let dir=PathBuf::from(&a[3]);std::fs::create_dir(&dir)?;std::env::set_var("RALLYLAB_RAW_DIR",&dir);let req=Request{video:PathBuf::from(&a[1]),model:PathBuf::from(&a[2]),start:0.,end:2.,fps:3.,confidence:0.3};let result=run(&req,&AtomicBool::new(false),|p|eprintln!("{} frames {:.3}s",p.frames,p.t))?;serde_json::to_writer_pretty(std::fs::File::create(dir.join("analysis.json"))?,&result)?;},
 "replay"=>{let weak=match a[2].as_str(){"baseline"=>false,"weak"=>true,_=>bail!("Invalid replay mode")};let out=std::fs::OpenOptions::new().write(true).create_new(true).open(&a[3])?;let result=replay(&PathBuf::from(&a[1]),weak)?;serde_json::to_writer_pretty(out,&result)?;},
 _=>bail!("Invalid mode")};Ok(())}
