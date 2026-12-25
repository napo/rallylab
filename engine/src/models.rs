//! First-use model manager: download non-bundled models from the manifest,
//! verify SHA-256, cache in app data. Valid cache = no download on later
//! starts. Offline failure is reported, never blocks opening the app; a
//! local file can be installed instead (same SHA check).
use anyhow::{bail, Context, Result};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{fs, io::{Read, Write}, path::{Path, PathBuf}, sync::atomic::{AtomicBool, Ordering}};

#[derive(Clone, Debug, Serialize)]
pub struct ModelSpec { pub id: String, pub file: String, pub sha256: String, pub download_url: String, pub size_bytes: u64, pub license: String }
#[derive(Clone, Debug, Serialize)]
pub struct ModelStatus { pub id: String, pub file: String, pub state: String, pub path: Option<String>, pub error: Option<String> }
#[derive(Clone, Debug, Serialize)]
pub struct ModelProgress { pub id: String, pub downloaded: u64, pub total: u64, pub fraction: f64, pub state: String }

pub fn downloadable_models(manifest_json: &str) -> Result<Vec<ModelSpec>> {
    let v: serde_json::Value = serde_json::from_str(manifest_json).context("Invalid model manifest")?;
    if v["schema"] != "rallylab-model-manifest/1" { bail!("Unsupported model manifest schema"); }
    let mut out = vec![];
    for m in v["models"].as_array().context("Manifest models missing")? {
        if m["bundled"].as_bool().unwrap_or(false) { continue; }
        let spec = ModelSpec {
            id: m["id"].as_str().unwrap_or_default().into(),
            file: m["file"].as_str().unwrap_or_default().into(),
            sha256: m["sha256"].as_str().unwrap_or_default().into(),
            download_url: m["download_url"].as_str().unwrap_or_default().into(),
            size_bytes: m["size_bytes"].as_u64().unwrap_or(0),
            license: m["license"].as_str().unwrap_or_default().into(),
        };
        if spec.id.is_empty() || spec.file.is_empty() || !spec.download_url.starts_with("https://")
            || spec.sha256.len() != 64 || !spec.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
            bail!("Downloadable model {} lacks https URL or SHA-256 in manifest", spec.id);
        }
        out.push(spec);
    }
    Ok(out)
}

pub fn sha256_file(path: &Path) -> Result<String> {
    let mut f = fs::File::open(path)?; let mut h = Sha256::new(); let mut buf = [0u8; 65536];
    loop { let n = f.read(&mut buf)?; if n == 0 { break; } h.update(&buf[..n]); }
    Ok(format!("{:x}", h.finalize()))
}
pub fn is_valid(path: &Path, spec: &ModelSpec) -> bool {
    path.is_file() && sha256_file(path).map(|h| h == spec.sha256).unwrap_or(false)
}
pub fn status(cache: &Path, specs: &[ModelSpec]) -> Vec<ModelStatus> {
    specs.iter().map(|s| {
        let p = cache.join(&s.file);
        ModelStatus { id: s.id.clone(), file: s.file.clone(),
            state: if is_valid(&p, s) { "ready" } else if p.exists() { "invalid" } else { "missing" }.into(),
            path: p.is_file().then(|| p.display().to_string()), error: None }
    }).collect()
}

/// Download (or reuse valid cache) every spec. Fetcher is injected for tests;
/// production fetcher is `fetch_https`.
pub fn ensure_models(cache: &Path, specs: &[ModelSpec], cancel: &AtomicBool,
    mut progress: impl FnMut(ModelProgress),
    mut fetch: impl FnMut(&ModelSpec, &mut dyn FnMut(u64, u64), &AtomicBool) -> Result<Vec<u8>>)
    -> Vec<ModelStatus> {
    let _ = fs::create_dir_all(cache);
    specs.iter().map(|s| {
        progress(ModelProgress{id:s.id.clone(),downloaded:0,total:s.size_bytes,fraction:0.,state:"preparing".into()});
        let dest = cache.join(&s.file);
        if is_valid(&dest, s) {
            progress(ModelProgress{id:s.id.clone(),downloaded:s.size_bytes,total:s.size_bytes,fraction:1.,state:"cached".into()});
            return ModelStatus{id:s.id.clone(),file:s.file.clone(),state:"ready".into(),path:Some(dest.display().to_string()),error:None};
        }
        let result = (|| -> Result<()> {
            let bytes = fetch(s, &mut |done, total| progress(ModelProgress{
                id:s.id.clone(),downloaded:done,total,fraction:if total>0{done as f64/total as f64}else{0.},state:"downloading".into()}), cancel)?;
            if cancel.load(Ordering::Relaxed) { bail!("Download cancelled"); }
            progress(ModelProgress{id:s.id.clone(),downloaded:s.size_bytes,total:s.size_bytes,fraction:0.98,state:"verifying".into()});
            let hash = format!("{:x}", Sha256::digest(&bytes));
            if hash != s.sha256 { bail!("SHA-256 mismatch for {}: downloaded file rejected", s.id); }
            let tmp = cache.join(format!("{}.part", s.file));
            { let mut f = fs::File::create(&tmp)?; f.write_all(&bytes)?; }
            fs::rename(&tmp, &dest)?;
            Ok(())
        })();
        match result {
            Ok(()) => { progress(ModelProgress{id:s.id.clone(),downloaded:s.size_bytes,total:s.size_bytes,fraction:1.,state:"ready".into()});
                ModelStatus{id:s.id.clone(),file:s.file.clone(),state:"ready".into(),path:Some(dest.display().to_string()),error:None} }
            Err(e) => { let cancelled = format!("{e:#}").contains("cancelled");
                progress(ModelProgress{id:s.id.clone(),downloaded:0,total:s.size_bytes,fraction:0.,state:if cancelled {"cancelled".into()} else {"error".into()}});
                ModelStatus{id:s.id.clone(),file:s.file.clone(),state:"error".into(),path:None,
                error:Some(format!("{e:#}. Check connection and retry, or install the model from a local file."))} },
        }
    }).collect()
}

fn url_host(url: &str) -> Option<String> {
    let rest = url.split("://").nth(1)?;
    let authority = rest.split('/').next()?;
    let hostport = authority.rsplit('@').next()?;
    if let Some(rest) = hostport.strip_prefix('[') {
        return rest.split(']').next().map(|h| h.to_ascii_lowercase());
    }
    Some(hostport.split(':').next()?.to_ascii_lowercase())
}
fn no_proxy_matches(host: &str, no_proxy: &str) -> bool {
    no_proxy.split(',').map(str::trim).filter(|e| !e.is_empty()).any(|entry| {
        if entry == "*" { return true; }
        let entry = entry.to_ascii_lowercase();
        let entry_host = if let Some(rest) = entry.strip_prefix('[') {
            rest.split(']').next().unwrap_or_default()
        } else { entry.split(':').next().unwrap_or_default() };
        let suffix = entry_host.strip_prefix('.').unwrap_or(entry_host);
        host == suffix || host.ends_with(&format!(".{suffix}"))
    })
}
/// System proxy for an https URL: HTTPS_PROXY/https_proxy, then
/// HTTP_PROXY/http_proxy, then ALL_PROXY/all_proxy; NO_PROXY/no_proxy
/// bypasses matching hosts. Returns the variable used, never credentials.
fn proxy_from_env(url: &str, get: impl Fn(&str) -> Option<String>) -> Result<Option<(String, ureq::Proxy)>> {
    let host = url_host(url).context("Invalid model download URL")?;
    if let Some(np) = get("NO_PROXY").or_else(|| get("no_proxy")) {
        if no_proxy_matches(&host, &np) { return Ok(None); }
    }
    for name in ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"] {
        if let Some(value) = get(name).filter(|v| !v.trim().is_empty()) {
            let proxy = ureq::Proxy::new(value.trim())
                .map_err(|e| anyhow::anyhow!("Invalid proxy in {name}: {e}"))?;
            return Ok(Some((name.into(), proxy)));
        }
    }
    Ok(None)
}

pub fn fetch_https(spec: &ModelSpec, progress: &mut dyn FnMut(u64, u64), cancel: &AtomicBool) -> Result<Vec<u8>> {
    let proxy = proxy_from_env(&spec.download_url, |k| std::env::var(k).ok())?;
    let route = proxy.as_ref().map(|(name, _)| format!("via system proxy ({name})"))
        .unwrap_or_else(|| "direct connection (no system proxy)".into());
    let agent = ureq::Agent::config_builder()
        .input_buffer_size(1024 * 1024)
        .proxy(proxy.map(|(_, p)| p))
        .tls_config(ureq::tls::TlsConfig::builder()
            .root_certs(ureq::tls::RootCerts::PlatformVerifier).build())
        .build().new_agent();
    let mut resp = agent.get(&spec.download_url).call()
        .map_err(|e| anyhow::anyhow!("Cannot download {} {route}: {e}", spec.id))?;
    let total = resp.headers().get("content-length")
        .and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok()).unwrap_or(spec.size_bytes);
    let mut reader = resp.body_mut().as_reader();
    let mut bytes = Vec::with_capacity(total as usize); let mut buf = [0u8; 65536];
    loop {
        if cancel.load(Ordering::Relaxed) { bail!("Download cancelled"); }
        let n = reader.read(&mut buf).context("Download interrupted")?;
        if n == 0 { break; }
        bytes.extend_from_slice(&buf[..n]); progress(bytes.len() as u64, total);
        if bytes.len() as u64 > spec.size_bytes.max(total) + 1_000_000 { bail!("Download larger than manifest size"); }
    }
    Ok(bytes)
}

/// Local-file fallback: copy only if SHA matches the manifest.
pub fn install_local(cache: &Path, spec: &ModelSpec, source: &Path) -> Result<PathBuf> {
    if !is_valid(source, spec) { bail!("Local file SHA-256 does not match manifest for {}", spec.id); }
    fs::create_dir_all(cache)?;
    let dest = cache.join(&spec.file);
    fs::copy(source, &dest)?;
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn spec(bytes: &[u8]) -> ModelSpec { ModelSpec{id:"m".into(),file:"m.onnx".into(),
        sha256:format!("{:x}",Sha256::digest(bytes)),download_url:"https://example.invalid/m.onnx".into(),
        size_bytes:bytes.len() as u64,license:"MIT".into()} }
    #[test] fn first_use_downloads_then_cache_skips_and_invalid_redownloads() {
        let dir = std::env::temp_dir().join(format!("rallylab-models-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let s = spec(b"model-bytes"); let cancel = AtomicBool::new(false); let mut calls = 0;
        let st = ensure_models(&dir, &[s.clone()], &cancel, |_| {}, |_, p, _| { calls += 1; p(11, 11); Ok(b"model-bytes".to_vec()) });
        assert_eq!(st[0].state, "ready"); assert_eq!(calls, 1);
        let st = ensure_models(&dir, &[s.clone()], &cancel, |_| {}, |_, _, _| { calls += 1; bail!("offline") });
        assert_eq!(st[0].state, "ready"); assert_eq!(calls, 1, "valid cache must not download");
        fs::write(dir.join("m.onnx"), b"corrupt").unwrap();
        let st = ensure_models(&dir, &[s.clone()], &cancel, |_| {}, |_, _, _| { calls += 1; Ok(b"model-bytes".to_vec()) });
        assert_eq!(st[0].state, "ready"); assert_eq!(calls, 2, "invalid cache redownloads");
        let _ = fs::remove_dir_all(&dir);
    }
    #[test] fn offline_and_bad_sha_are_errors_not_panics() {
        let dir = std::env::temp_dir().join(format!("rallylab-models-off-{}", std::process::id()));
        let s = spec(b"x"); let cancel = AtomicBool::new(false);
        let st = ensure_models(&dir, &[s.clone()], &cancel, |_| {}, |_, _, _| bail!("offline"));
        assert_eq!(st[0].state, "error"); assert!(st[0].error.as_deref().unwrap().contains("local file"));
        let st = ensure_models(&dir, &[s], &cancel, |_| {}, |_, _, _| Ok(b"wrong".to_vec()));
        assert_eq!(st[0].state, "error"); assert!(!dir.join("m.onnx").exists());
        let _ = fs::remove_dir_all(&dir);
    }
    #[test] fn proxy_env_precedence_and_no_proxy_bypass() {
        let env = |pairs: &[(&str, &str)]| {
            let pairs: Vec<(String, String)> = pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
            move |k: &str| pairs.iter().find(|(n, _)| n == k).map(|(_, v)| v.clone())
        };
        let url = "https://huggingface.co/model.onnx";
        let (name, _) = proxy_from_env(url, env(&[("http_proxy", "http://proxy:3128"),
            ("HTTPS_PROXY", "http://proxy:3128")])).unwrap().unwrap();
        assert_eq!(name, "HTTPS_PROXY");
        let (name, _) = proxy_from_env(url, env(&[("all_proxy", "http://proxy:3128")])).unwrap().unwrap();
        assert_eq!(name, "all_proxy");
        assert!(proxy_from_env(url, env(&[("HTTPS_PROXY", "http://proxy:3128"),
            ("NO_PROXY", "localhost,.huggingface.co")])).unwrap().is_none());
        assert!(proxy_from_env("https://example.com/m", env(&[("HTTPS_PROXY", "http://proxy:3128"),
            ("no_proxy", "*")])).unwrap().is_none());
        assert!(proxy_from_env(url, env(&[])).unwrap().is_none());
        assert!(proxy_from_env(url, env(&[("HTTPS_PROXY", "fakeproto://proxy")])).is_err());
    }
    #[test] fn distributed_manifest_has_two_downloadable_models() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
        let specs = downloadable_models(&fs::read_to_string(root.join("models/manifest.json")).unwrap()).unwrap();
        assert_eq!(specs.len(), 2);
        assert!(specs.iter().all(|s| s.download_url.starts_with("https://") && s.size_bytes > 0));
    }
}
