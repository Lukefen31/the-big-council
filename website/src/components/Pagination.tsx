export const PAGE_SIZE = 50;

export function Pagination({ offset, total, onChange }: { offset: number; total: number; onChange: (offset: number) => void }) {
  if (!offset && total <= PAGE_SIZE) return null;
  return (
    <nav aria-label="Results pages" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '16px 0' }}>
      <button className="btn btn-secondary btn-sm" disabled={!offset} onClick={() => onChange(Math.max(0, offset - PAGE_SIZE))}>Previous</button>
      <span>{Math.min(offset + 1, total)}–{Math.min(offset + PAGE_SIZE, total)} of {total}</span>
      <button className="btn btn-secondary btn-sm" disabled={offset + PAGE_SIZE >= total} onClick={() => onChange(offset + PAGE_SIZE)}>Next</button>
    </nav>
  );
}
