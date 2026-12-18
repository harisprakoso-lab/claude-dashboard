'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { href: '/chat', label: 'Asisten' },
  { href: '/dashboard', label: 'Dashboard' },
];

export default function Nav() {
  const path = usePathname();
  async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/login';
  }
  return (
    <header className="topbar">
      <span className="brand">✦ Asisten AI</span>
      <nav className="nav">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={path.startsWith(i.href) ? 'active' : ''}>{i.label}</Link>
        ))}
      </nav>
      <span className="spacer" />
      <button className="btn sm" onClick={logout}>Keluar</button>
    </header>
  );
}
