export function downloadableExport(job, project) {
  if (job?.status !== 'done') return null
  return JSON.stringify(job.project) === JSON.stringify(project) ? job : null
}
