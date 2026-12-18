'use client';
import { useRef, useState } from 'react';
import { ACCEPT_ATTR, MAX_FILES, MAX_TOTAL_BYTES } from '@/lib/accept';

export function useFiles() {
  const [files, setFiles] = useState<File[]>([]);
  const [err, setErr] = useState('');

  function add(list: File[]) {
    const next = [...files, ...list];
    const total = next.reduce((a, f) => a + f.size, 0);
    if (next.length > MAX_FILES) return setErr(`Maksimal ${MAX_FILES} file.`);
    if (total > MAX_TOTAL_BYTES) return setErr(`Total ukuran ${(total / 1048576).toFixed(1)} MB melebihi batas ${MAX_TOTAL_BYTES / 1048576} MB.`);
    setErr('');
    setFiles(next);
  }
  return { files, err, setErr, add, remove: (i: number) => { setFiles(files.filter((_, k) => k !== i)); setErr(''); }, clear: () => { setFiles([]); setErr(''); } };
}

export function Chips({ files, remove }: { files: File[]; remove: (i: number) => void }) {
  if (!files.length) return null;
  return (
    <div className="chips">
      {files.map((f, i) => (
        <span className="chip" key={i}>📎 {f.name} <span className="muted">({Math.max(1, Math.round(f.size / 1024))} KB)</span>
          <button onClick={() => remove(i)} aria-label="Hapus">✕</button>
        </span>
      ))}
    </div>
  );
}

export function AttachButton({ onAdd, label = '📎 Lampirkan', disabled }: { onAdd: (f: File[]) => void; label?: string; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" multiple hidden accept={ACCEPT_ATTR} onChange={(e) => { onAdd(Array.from(e.target.files || [])); e.target.value = ''; }} />
      <button type="button" className="btn sm" disabled={disabled} onClick={() => ref.current?.click()}>{label}</button>
    </>
  );
}
