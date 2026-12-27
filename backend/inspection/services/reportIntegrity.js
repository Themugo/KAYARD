export function calculateRecordedScore(scores) {
  const values = Object.values(scores).filter(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100);
  return values.length ? Math.round(values.reduce((a,b) => a+b,0)/values.length) : null;
}
export function validateRecordedFindings(data, categories) {
  if (!Array.isArray(data.findings) || !data.findings.length) return 'Record inspection findings before submission';
  const seen = new Set();
  for (const f of data.findings) {
    const items = Object.hasOwn(categories, f?.category) ? categories[f.category].items : null;
    if (!items || !Number.isInteger(f.itemNumber) || items[f.itemNumber-1] !== f.itemName) return 'Invalid checklist item';
    const key = `${f.category}:${f.itemNumber}`;
    if (seen.has(key)) return 'Duplicate checklist item';
    seen.add(key);
    if (!['pass','fail','warning','not_applicable','not_inspected'].includes(f.status)) return 'Explicit inspection status required';
    if (['fail','warning','not_inspected','not_applicable'].includes(f.status) && !(typeof f.conditionNotes === 'string' && f.conditionNotes.trim())) return 'Explain incomplete or adverse findings';
    if (f.photos?.length) return 'Private evidence upload is not yet available';
  }
  if (data.photos?.length) return 'Private evidence upload is not yet available';
  return null;
}
