// Explicit project<->video-file clock conversion for in-app model jobs.
// Project time is the wizard clock. File time is the selected video file
// clock. `offset` is the project time of file time 0 (bundled demo clip:
// 132 s; a personal original file: 0 s).
// Invariant: project = file + offset; file = project - offset.
export function makeTimeReference(offset) {
  if (!Number.isFinite(offset) || offset < 0) throw Error('Riferimento temporale non valido.');
  return Object.freeze({
    offset,
    fileTime(projectTime) {
      const t = projectTime - offset;
      if (!Number.isFinite(t) || t < -1e-9)
        throw Error(`Tempo progetto ${projectTime} s precedente all’inizio del file video (offset ${offset} s).`);
      return Math.max(0, t);
    },
    projectTime(fileTime) { return fileTime + offset; },
    resultReference(projectStart, projectEnd) {
      return { clock: 'project', project_offset_seconds: offset,
        project_start: projectStart, project_end: projectEnd,
        file_start: this.fileTime(projectStart), file_end: this.fileTime(projectEnd) };
    },
    // Arguments for Tauri in-app jobs: start/end stay in project time and
    // the offset travels explicitly; the engine converts for decoding and
    // remaps every result time back to project time.
    jobArgs(projectStart, projectEnd) {
      this.fileTime(projectStart); this.fileTime(projectEnd);
      return { start: projectStart, end: projectEnd, projectOffsetSeconds: offset };
    },
    // Guard against a result produced on the wrong clock.
    checkResult(result, projectStart, projectEnd) {
      const ref = result?.time_reference;
      if (!ref || ref.clock !== 'project' || Math.abs(ref.project_offset_seconds - offset) > 1e-9
        || Math.abs(ref.project_start - projectStart) > 1e-9
        || Math.abs(ref.project_end - projectEnd) > 1e-9)
        throw Error('Risultati modello con riferimento temporale incoerente: generazione scartata.');
      return result;
    },
  });
}
